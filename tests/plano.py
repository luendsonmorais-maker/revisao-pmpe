"""Uma disciplina por vez: teto diário, cotas, pausa e troca de disciplina. Sem rede. Execute python tests/plano.py."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
deck = json.loads((root/'data.json').read_text(encoding='utf8'))
html = (root/'index.html').read_text(encoding='utf8')
html = html.replace('migrar(); prepararBaralho();', 'window.t = {st, agenda, posicao, planoDia, lista, editalRender, plano, localDia, idCard, runs};migrar(); prepararBaralho();', 1)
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

    vez = lambda dia, seq: pg.evaluate("""([d, seq]) => { t.st.prog = {seq, itens:{}}; const p = t.planoDia(d); return p && p.vez; }""", [dia, seq])
    por = "(() => { const r = {}; for (const y of t.agenda().filas.flat()) r[y.b.disc] = (r[y.b.disc]||0)+1; return r; })()"

    # Antes de 04/01 nada muda.
    abrir('2027-01-02')
    assert pg.evaluate('t.agenda().dia === null') and not pg.locator('#vez-dia').count()

    # A vez segue a planilha.
    assert vez('2027-01-04', []) == 'DP'
    assert vez('2027-01-05', [['2027-01-04', 'DP']]) == 'DP'
    dois = [['2027-01-04', 'DP'], ['2027-01-05', 'DP']]
    assert vez('2027-01-05', dois) == 'DP' and vez('2027-01-06', dois) == 'DPP'
    assert vez('2027-01-09', [['2027-01-04', 'DP']]) == 'DP'                       # atrasou: não anda sozinho
    assert vez('2027-01-06', [['2027-01-04', 'DP'], ['2027-01-05', 'PT']]) == 'DP'  # registro avulso
    assert vez('2027-01-07', [['2027-01-04', 'DP'], ['2027-01-05', 'PT'], ['2027-01-06', 'PT']]) == 'PT'
    assert vez('2027-02-12', dois) is None                                         # revisão geral

    # Sem conta, segue o calendário.
    abrir('2027-01-04')
    assert pg.evaluate("[['2027-01-04','DP'],['2027-01-11','CONS'],['2027-01-12','DGF'],['2027-01-17','DGF'],['2027-01-18','RL'],['2027-02-11','LE']].every(([d,c]) => t.planoDia(d).vez === c)")
    c = pg.evaluate(por)
    assert set(c) == {'DP'} and c['DP'] <= 30, c
    assert 'Disciplina da vez: Penal' in pg.inner_text('#vez-dia')

    # Lote mistura assuntos até completar dez; o que foi respondido conta no teto.
    pg.click('#m-start')
    n = pg.evaluate("t.runs['rv-body'].itens.length")
    assert n == min(10, pg.evaluate("(() => { const a = t.agenda(); return a.filas[a.prox].length; })()"))
    pg.click('[data-a=sair]')

    # Em Direitos e Garantias: no máximo 30, com 15 ou mais da vez e manutenção só das fechadas.
    abrir('2027-01-12')
    assert pg.evaluate("(() => { const a = t.agenda(); return a.filas[a.prox][0].b.disc; })()") == 'DGF'
    c = pg.evaluate(por)
    assert sum(c.values()) == 30 and c['DGF'] >= 15 and set(c) <= {'DP', 'DPP', 'ADM', 'CONS', 'DGF'}, c
    assert sum(v for k, v in c.items() if k != 'DGF') >= 10 and len(c) == 5, c
    pg.evaluate("""() => { const p = t.localDia('2027-01-12'); t.agenda().filas.forEach((f, i) => f.slice(0, 5).forEach(y => p.vistos[t.idCard(y)] = i)); }""")
    feitos = pg.evaluate('t.agenda().dia.feitos')
    assert feitos and pg.evaluate('t.agenda().dia.total') == 30 and sum(pg.evaluate(por).values()) == 30 - feitos

    # Erro recente de disciplina pausada entra, no máximo cinco.
    pg.evaluate("""d => { for (const b of d.blocos.filter(b => b.disc === 'DPM')) for (const c of b.cards.slice(0, 3)) {
      t.st.c[b.id+'|'+c.k] = {b:'2027-01-10', x:0, u:'2027-01-10', ok:0, er:1}; t.st.e[b.id+'|'+c.k] = {ok:0, er:1, u:'2027-01-10'}; } }""", deck)
    c = pg.evaluate(por)
    assert 1 <= c.get('DPM', 0) <= 5, c

    # Troca manual e painel do edital.
    pg.evaluate('t.lista()')
    pg.click('#m-vez')
    pg.click('[data-vez=RL]')
    assert 'Raciocínio Lógico' in pg.inner_text('#vez-dia')
    pg.evaluate('localStorage.clear()')
    abrir('2027-01-02')
    pg.evaluate("() => { t.st.prog = {seq:[], itens:{}}; t.editalRender(); }")
    txt = pg.evaluate("document.getElementById('edital').textContent")
    assert '26 de 57 sessões' in txt and 'Penal' in txt, txt
    for trecho in ('fecha 05/01', 'fecha 07/01', 'fecha 09/01', 'fecha 11/01', 'fecha 15/01', 'fecha 21/01', 'fecha 26/01', 'fecha 29/01', 'fecha 03/02', 'fecha 08/02', 'fecha 10/02', 'fecha 11/02'):
        assert trecho in txt, (trecho, txt)
    # Revisão geral: tudo entra, ainda no teto.
    abrir('2027-02-12')
    c = pg.evaluate(por)
    assert sum(c.values()) == 30 and len(c) >= 8, c
    assert not erros, erros
    nav.close()
    print('OK — disciplina da vez, teto de 30, cotas, pausa, troca manual e painel do edital.')
