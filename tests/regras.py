"""Foco por questões e reta final diluída. Sem rede. Execute python tests/regras.py com Playwright e Chromium."""
import collections
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
deck = json.loads((root/'data.json').read_text(encoding='utf8'))
html = (root/'index.html').read_text(encoding='utf8')
html = html.replace('migrar(); prepararBaralho();', 'window.t = {st, B, D, est, vence, lembrei, errei, temas, critico, porQuestoes, focoRender, agenda, idCard, temaChave, reforcoRegistrar};migrar(); prepararBaralho();', 1)
erros = []


def rota(route):
    u = route.request.url
    if u == 'http://localhost/':
        return route.fulfill(content_type='text/html', body=html)
    if u.endswith('data.json'):
        return route.fulfill(json=deck)
    route.fulfill(status=200, body='')


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=['--no-sandbox'])
    pg = nav.new_page(viewport={'width': 390, 'height': 844}, service_workers='block')
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.route('**/*', rota)

    def abrir(dia):
        pg.clock.set_fixed_time(dia+'T12:00:00Z')
        pg.goto('http://localhost/')
        pg.wait_for_function('window.t && t.st.dia', timeout=8000)

    # ---------- Foco: dois assuntos fracos em questões e um fraco só nos cartões ----------
    abrir('2026-12-22')
    q = {'DP|2': (18, 12), 'DPP|2': (40, 25), 'CONS|7': (49, 40)}
    pg.evaluate("""q => { const {st, temas} = t;
      st.diag = {t: Object.fromEntries(Object.entries(q).map(([k,[n,ac]]) => [k, {n, ac, nome:k, sigla:k.split('|')[0], disciplina:k}]))};
      const x = temas()['CONS|7']; x.cards.slice(0,6).forEach((y,i) => st.e[y.b.id+'|'+y.c.k] = {ok:i<2?1:0, er:i<2?0:1, u:'2026-12-20'});
      st.foco = []; st.focoFeito = {}; st.focoBase = {}; t.focoRender(); }""", q)
    foco = lambda: pg.evaluate('t.st.foco.map(f => [f.k, !!f.pq])')
    assert foco() == [['DPP|2', True], ['DP|2', True], ['CONS|7', False]], foco()
    # Cartões perfeitos não tiram; questões novas insuficientes ou abaixo de 80% também não.
    novo = lambda k, n, ac: pg.evaluate("([k,n,ac]) => { Object.assign(t.st.diag.t[k], {n, ac}); t.focoRender(); }", [k, n, ac])
    novo('DP|2', 27, 21)
    assert ['DP|2', True] in foco()                      # 9 de 9
    novo('DP|2', 28, 19)
    assert ['DP|2', True] in foco()                      # 7 de 10
    pg.click('.aba[data-aba=foco]')
    assert '7 de 10 (70%)' in pg.inner_text('#fc-body')
    novo('DP|2', 38, 28)                                 # mais 10 questões, 9 certas: o trecho recente recupera
    assert 'DP|2' not in [k for k, _ in foco()]
    assert '9 de 10 questões novas certas' in pg.inner_text('#fc-body')
    assert pg.evaluate("!t.critico(t.temas()['DP|2'])")  # não volta por causa do histórico antigo
    novo('DP|2', 50, 30)                                 # piorou de novo: 11 de 22 desde a recuperação
    assert ['DP|2', True] in foco()
    # Fraco em questões passa à frente de foco de cartões ainda não iniciado.
    pg.evaluate("""() => { t.st.diag.t['DPM|5'] = {n:33, ac:22, nome:'x', sigla:'DPM', disciplina:'x'}; t.focoRender(); }""")
    assert [k for k, p in foco() if p] == [k for k, _ in foco()] and 'DPM|5' in [k for k, _ in foco()], foco()
    # Backup leva a base da recuperação.
    assert pg.evaluate("'DP|2' in t.st.focoBase")

    # ---------- Reta final: tudo aposentado antes de 12/02 ----------
    pg.evaluate("""() => { const {st, D} = t; st.c = {}; st.dia = null;
      for (const b of D.blocos) for (const c of b.cards) st.c[b.id+'|'+c.k] = {b:b.data, x:9, u:'2027-01-20', ok:3, er:0};
      localStorage.setItem('revisao-pmpe-v2', JSON.stringify(st)); }""")
    total = pg.evaluate("Object.keys(t.st.c).length")
    abrir('2027-02-11')
    venc = "(() => { const r = {}; for (const b of t.D.blocos) for (const c of b.cards) { const v = t.vence(t.est(b, c)); r[v] = (r[v]||0)+1; } return r; })()"
    assert set(pg.evaluate(venc)) == {'9999-12-31'}
    abrir('2027-02-12')
    r = pg.evaluate(venc)
    # Teto de 30 por dia, de 12 a 18/02; o menos urgente fica de fora.
    fora = r.pop('9999-12-31')
    assert sum(r.values()) == 210 and fora == total - 210, r
    assert min(r) == '2027-02-12' and max(r) == '2027-02-18' and max(r.values()) == 30, r
    # Primeiro dia: só assuntos fracos em questões.
    assert pg.evaluate("""t.D.blocos.every(b => b.cards.every(c => t.vence(t.est(b,c)) !== '2027-02-12' || t.porQuestoes(t.temas()[t.temaChave(b)])))""")
    # Faz os de hoje; pula dois dias; o restante é repartido de novo e nada feito volta.
    feitos = pg.evaluate("""() => { const f = []; for (const b of t.D.blocos) for (const c of b.cards)
      if (t.vence(t.est(b,c)) <= '2027-02-12') { t.lembrei(b, c, '2027-02-12'); f.push(b.id+'|'+c.k); }
      localStorage.setItem('revisao-pmpe-v2', JSON.stringify(t.st)); return f; }""")
    abrir('2027-02-15')
    r2 = pg.evaluate(venc)
    assert len(feitos) == 30 and r2['9999-12-31'] == total - 120, r2
    assert max(v for k, v in r2.items() if k < '9999') <= 30
    # Erro na reta final volta no dia seguinte.
    assert pg.evaluate("""() => { const b = t.D.blocos[0], c = b.cards[0]; t.errei(b, c, '2027-02-15'); return t.vence(t.est(b, c)); }""") == '2027-02-16'
    abrir('2027-02-19')
    assert not [k for k in pg.evaluate(venc) if '2027-02-16' < k < '9999']
    assert not erros, erros
    nav.close()
    print('OK — Foco por questões, recuperação, prioridade e reta final repartida.')
