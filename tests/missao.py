"""Regressão da missão e do cronômetro sem acesso à conta do aluno."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (root/'index.html').read_text(encoding='utf8')
hook = 'window.m={agenda,st,sessaoAtual,HOJE,tempos,localDia,plano,marcarFraco,iniciarMissao,runs,acao,pausa,tick,temaChave,idCard,est,vence,lembrei,errei,lista};'
html = html.replace('migrar(); prepararBaralho();', hook+'migrar(); prepararBaralho();')
deck = json.loads((root/'data.json').read_text(encoding='utf8'))
# O relógio do teste é fixo em 18/12: a zeragem de atrasos precisa ser anterior a ele.
deck['zerado']='2026-12-05'
assert deck['intervalos'][:2]==[1,7]
def intercept(route):
    path = route.request.url
    if path == 'http://localhost/':
        return route.fulfill(content_type='text/html', body=html)
    if path == 'http://localhost/data.json':
        return route.fulfill(json=deck)
    route.fulfill(status=200,body='')

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},service_workers='block')
    errors=[]
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*',intercept)
    page.clock.install(time='2026-12-18T12:00:00Z')
    page.goto('http://localhost/')
    page.wait_for_selector('#m-start',timeout=5000)
    for width in (360,390,1280):
        page.set_viewport_size({'width':width,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert page.locator('[data-etapa]').count()==4
    assert page.evaluate("""()=>{
      const a=m.agenda(), ids=a.filas.flat().map(m.idCard);
      return a.prox===0 && a.filas[0].every(y=>y.b.data==='2026-12-17') &&
        new Set(ids).size===ids.length && !('alvo' in a) && !('metas' in a);
    }""")
    page.click('#m-start')
    page.clock.run_for(2500)
    page.keyboard.press('p')
    before=page.evaluate('m.tempos(m.HOJE()).total')
    assert before>=2000
    page.clock.run_for(5000)
    assert page.evaluate('m.tempos(m.HOJE()).total')==before
    page.click('#m-pause')
    page.keyboard.press('f')
    if page.locator('[data-a=escolha]').count():
        page.keyboard.press('a')
        assert page.locator('[data-a=escolha]').first.get_attribute('aria-pressed')=='true'
        page.check('#op-incerto')
        page.keyboard.press('Enter')
        assert 'Gabarito' in page.inner_text('#rv-body')
        page.click('[data-a=seg]')
    else:
        page.click('button[data-a=ver]')
        page.click('[data-a=ok]')
    assert page.evaluate('m.tempos(m.HOJE()).ms[1]===0 && m.sessaoAtual().respostas.length===1')
    page.click('[data-a=sair]')
    page.click('#m-end')
    assert 'Relatório da sessão' in page.inner_text('#teste')
    page.click('#fechar-resumo')
    page.reload()
    page.wait_for_selector('#m-start')
    assert page.evaluate('m.tempos(m.HOJE()).total>=2000 && Object.keys(m.plano().flags).length===1')
    page.click('#m-map')
    page.fill('#m-search','ortografia')
    assert page.locator('[data-priorizar]').count()>0
    page.click('#fechar-teste')
    page.click('#m-history')
    assert page.locator('#m-evol').is_visible()
    page.click('.aba[data-aba=hoje]')
    page.click('#m-start')
    page.clock.run_for(92000)
    assert 'Inatividade' in page.inner_text('#m-status')
    page.click('#m-pause')
    page.click('[data-a=sair]')
    assert not errors, errors
    browser.close()
    print('OK — missão diária, cronômetro, pausa, progresso, relatório, prioridades e evolução.')
