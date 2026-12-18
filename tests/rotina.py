"""Verifica a montagem com dados fictícios e sem acesso ao banco."""
import json
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory

import docx
import openpyxl

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory() as tmp:
    base = Path(tmp)
    fonte = base/'fonte'
    out = base/'saida'
    shutil.copytree(root/'fonte', fonte, ignore=shutil.ignore_patterns('cartoes','*.json'))
    cards = fonte/'cartoes'
    cards.mkdir()
    (fonte/'config.json').write_text(json.dumps({'cobertura':{},'cobertos_pelo_caderno':[]}))
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'BD'
    ws.append(['campo']*20)
    ws.append([None]*5+[1,datetime(2026,12,1),None,None,'PT','ESTUDO','5','Aula 01',1,3,None,None,None,None,'teste'])
    wb.save(base/'teste.xlsx')
    doc = docx.Document()
    doc.add_heading('5 - Ortografia',1)
    doc.add_paragraph('01/12 – exemplo de anotação')
    doc.save(base/'Caderno de erros - Português.docx')
    bloco = {'disc':'PT','t':'5 - Ortografia','id':1,'d':'2026-12-01','c':[
        {'q':'Questão de teste','a':'A','s':'Teste','w':'Exemplo','opcoes':list('ABCDE'),'correta':0}]}
    (cards/'material_teste.json').write_text(json.dumps([bloco]))
    command = [sys.executable,'-I',str(fonte/'build.py'),'--planilha',str(base/'teste.xlsx'),
               '--cadernos',str(base),'--saida',str(out),'--marcar-conhecidas','PT']
    subprocess.run(command,check=True)
    assert (out/'index.html').read_bytes()==(root/'index.html').read_bytes()
    assert json.loads((out/'data.json').read_text())['blocos'][0]['cards'][0]['correta']==0
    assert not json.loads((fonte/'pendentes.json').read_text())
    for asset in ['recife.svg','icons.svg','font.woff2']:
        assert (out/'icons'/asset).read_bytes()==(root/'icons'/asset).read_bytes()
    bloco['c'][0]['correta']=5
    (cards/'material_teste.json').write_text(json.dumps([bloco]))
    r=subprocess.run(command,capture_output=True)
    assert r.returncode and b'gabarito' in r.stderr
    print('OK — montagem, cobertura, recursos visuais e validação das alternativas.')
