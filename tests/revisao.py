"""Regressão local, sem rede externa. Execute python tests/revisao.py com Playwright e Chromium."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'fonte/app.html').read_text(encoding='utf8').replace('__ESTUDO_JS__', (root/'fonte/estudo.js').read_text(encoding='utf8')).replace('__APP_JS__', (root/'fonte/app.js').read_text(encoding='utf8'))
assert html == (root/'index.html').read_text(encoding='utf8')
deck = json.loads((root/'data.json').read_text(encoding='utf8'))
# O relógio do teste é fixo em 18/12: a zeragem de atrasos precisa ser anterior a ele.
deck['zerado'] = '2026-12-05'
# Expõe funções apenas na cópia em memória usada pelo teste.
hooks = 'window.t = {st, B, D, est, vence, lembrei, errei, temas, critico, notaTema, reforcoRegistrar, aliases, focoRender, semearNuvem, runs, temaChave, comecar};'
html = html.replace('migrar(); prepararBaralho();', hooks + 'migrar(); prepararBaralho();')
errors = []
remote = []
topics = []
posts = []

def intercept(route):
    url = route.request.url
    if url == 'http://localhost/':
        return route.fulfill(content_type='text/html', body=html)
    if url == 'http://localhost/data.json':
        return route.fulfill(json=deck)
    if '.supabase.co/rest/v1/' in url:
        if route.request.method=='POST':
            posts.append((url,route.request.post_data_json))
        data = remote if '/estado_cartao?' in url else topics if '/diagnostico_topico?' in url else []
        return route.fulfill(json=data, headers={'Access-Control-Allow-Origin':'*',
            'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'})
    route.fulfill(status=200,body='')

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':390, 'height':844}, service_workers='block')
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    page.set_default_timeout(4000)
    page.route('**/*',intercept)
    page.clock.set_fixed_time('2026-12-18T12:00:00Z')
    page.goto('http://localhost/')
    page.click('#blocos summary')
    page.wait_for_selector('#rv-go',timeout=4000)
    assert 'blocos de hoje' in page.inner_text('body').lower()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.click('#rv-go')
    page.click('[data-a=ver]')
    page.click('[data-a=ok]')
    assert page.evaluate('Object.keys(t.st.c).length') == 1
    # Mesmo assunto durante cada lote, pausa e envio por treino sem chamar a rede real.
    page.click('[data-a=sair]')
    page.click('[data-etapa="1"]')
    assert page.evaluate("new Set(t.runs['rv-body'].itens.map(y=>t.temaChave(y.b))).size===1")
    page.click('[data-a=sair]')
    page.evaluate("""() => { localStorage.clear();localStorage.setItem('revisao-pmpe-auth',
      JSON.stringify({uid:'teste',access:'mock',exp:Date.now()+500000}));}""")
    page.reload()
    page.wait_for_function('window.t && t.st.diag')
    page.evaluate("t.comecar('PT|5')")
    page.locator('.opcao').first.click()
    page.click('#confirmar')
    page.reload()
    page.click('#rv-body [data-teste]')
    assert '2 de 5' in page.inner_text('#teste')
    for _ in range(4):
        page.locator('.opcao').first.click()
        page.click('#confirmar')
    assert 'Correção' in page.inner_text('#teste')
    assert page.evaluate('t.st.memoria.resultados[0].auto===5')
    page.wait_for_function("!t.st.fila.length",timeout=6000)
    eventos=[row for path, rows in posts if '/respostas' in path for row in rows]
    assert len(eventos)==5 and all(r['contexto']=='treino' for r in eventos)
    # Casos pequenos e independentes da atualização diária do baralho.
    b = dict(id='m900', data='2026-12-01', disc='DPM', topico='5 - Tema teste',
             discNome='Militar', origem='material', pontos=[], feitas=[], bloco='b3',
             cards=[dict(k='abc',q='Exemplo?',a='Sim',o='c',e=1),dict(k='def',q='Teste?',a='Sim')])
    dup = dict(b,id='m901',cards=[dict(k='outro',q='Teste?',a='Sim')])
    deck = dict(blocos=[b,dup],intervalos=[1,7],intervalosErro=[1,3,7])
    old = 'c-DPM-5-2026-12-01|abc'
    remote.append(dict(chave=old, base=b['data'], etapa=1, ultima='2026-12-17',ok=1,er=0))
    topics.extend([dict(sigla='DPM',numero='5',disciplina='Militar',topico='Tema',q_acertos=23,q_erros=10),
                   dict(sigla='PT',numero='2',disciplina='Português',topico='Outro',q_acertos=2,q_erros=0),
                   dict(sigla='PT',numero='3',disciplina='Português',topico='Sem cartões',q_acertos=6,q_erros=4)])
    page.evaluate("""() => {localStorage.clear(); localStorage.setItem('revisao-pmpe-auth',
       JSON.stringify({uid:'teste',access:'mock',exp:Date.now()+500000}));}""")
    page.reload()
    page.wait_for_function("t.st.diag && t.st.c['m900|abc']",timeout=4000)
    page.click('.aba[data-aba=foco]')
    body = page.inner_text('#fc-body')
    assert '69,7%' in body and 'Dados insuficientes (1)' in body and 'Sem cartões' in body, body
    assert page.evaluate("t.st.foco.length === 1 && t.B.m901.cards.length === 0")
    page.evaluate("""() => {
      const {B,est,vence,lembrei,errei,st,reforcoRegistrar} = t;
      const b=B.m900, [e,c]=b.cards;
      function check(ok,msg){if(!ok) throw Error(msg)}
      check(vence(est(b,e))==='2026-12-19','intervalo do caderno');
      lembrei(b,c,'2026-12-18');
      check(est(b,c).x===1 && vence(est(b,c))==='2026-12-24','material atrasado');
      lembrei(b,c,'2026-12-18');
      check(est(b,c).ok===1,'repetição');
      errei(b,c,'2026-12-18');
      check(vence(est(b,c))==='2026-12-19' && est(b,c).x===0,'erro');
      const sessao=()=>reforcoRegistrar({tema:{k:'DPM|5'},ok:4,er:1,du:0});
      sessao(); sessao(); check(st.foco[0].s.length===1,'mesmo dia');
      st.foco[0].s[0].d='2026-12-17'; sessao(); check(st.foco.length===1,'dia seguinte');
      st.foco[0].s=[{d:'2026-12-16',pct:80}]; sessao();
      check(st.foco.length===1 && st.foco[0].pq,'fraco em questões não sai só com cartões');
      st.foco[0].pq=false; st.foco[0].s=[{d:'2026-12-16',pct:80}]; sessao();
      check(st.foco.length===0,'dois dias');
    }""")
    page.evaluate("""k => {localStorage.clear();localStorage.setItem('revisao-pmpe-v2',
      JSON.stringify({c:{[k]:{b:'2026-12-01',x:1,u:'2026-12-17',ok:1,er:0}}}))}""",old)
    for _ in range(2):
        page.reload()
        page.wait_for_function("window.t && t.st.c['m900|abc']",timeout=4000)
        assert page.evaluate("Object.keys(t.st.c).length===1 && t.st.e['m900|abc'].ok===1")
    assert not errors,errors
    browser.close()
    print('OK — Hoje, cartão, duplicata, vínculo local e remoto, calendário, diagnóstico e Foco.')
