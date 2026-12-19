// Teste determinístico do HTML já montado. Não depende do Chromium ou de uma conta.
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'),crypto=require('node:crypto');
const root=__dirname+'/../';
const html=fs.readFileSync(root+'index.html','utf8');
const markup=html.split('<script>')[0];
for(const id of ['caderno','cli-erros','cd-body','cd-sum','op-home','m-evol','historico','configuracoes','mapa-diagnostico','marca','teste','rv-body']){
  assert(markup.includes('id="'+id+'"'), 'Controle ausente no HTML: '+id);
}
const src=html.split('<script>')[1].split('</script>')[0]
 .replace('migrar(); prepararBaralho();','window.t={Estudo,opcoes,agenda,st,D,HOJE,plano,localDia,tempos,iniciarMissao,runs,acao,pausa,tick,marcarFraco,temaChave,idCard,est,vence,lembrei,errei,lista,temas,mapaDominio,sessaoAtual,sessoes,encerrar,sincronizarTempo,login:()=>{auth={uid:"aluno",access:"teste",exp:Date.now()+600000}}};migrar(); prepararBaralho();')
 .replace('const HOJE = () => isoD(new Date());','const HOJE = () => "2026-12-18";')
 .replace('  }).catch(() => {\n    $("rv-body")','  }).catch(e => {throw e;\n    $("rv-body")');
let now=0;
const nodes={},make=()=>({dataset:{},style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},
 addEventListener(){},removeAttribute(){},setAttribute(){},querySelectorAll(){return []},querySelector(){return make()},
 insertAdjacentHTML(){},showModal(){this.open=true},close(){this.open=false},scrollTo(){},value:'',innerHTML:''});
const deck={intervalos:[1,7,15,30,60],intervalosErro:[1,3,7],blocos:[1,8,12,40].map((idade,i)=>({
 id:'m'+i,disc:'PT',discNome:'Português',topico:(i+1)+' - Tema',data:['2026-12-17','2026-12-10','2026-12-06','2026-11-08'][i],
 feitas:[],pontos:[],bloco:'b1',origem:'material',cards:[
 {k:'a',q:'Questão '+i,a:'Certo. Exemplo',w:'Teste'},
 {k:'b',q:'Aberta '+i,a:'Modelo',w:'Teste'},
 {k:'c',q:'Alternativas '+i,a:'E',opcoes:['A','B','C','D','E'],correta:4}
 ]}))};
const ctx={location:{},console,crypto,Date,performance:{now:()=>now},window:{addEventListener(){},scrollTo(){}},
 document:{...make(),documentElement:make(),body:make(),getElementById:id=>nodes[id]??=make()},
 navigator:{onLine:false},matchMedia:()=>make(),localStorage:{getItem(){},setItem(){}},
 setInterval(){},setTimeout(){},clearTimeout(){},fetch:async()=>({json:()=>deck})};
vm.runInNewContext(src,ctx);
setImmediate(async()=>{
 const t=ctx.window.t,key='rv-body',d=t.HOJE();
 assert(nodes[key].innerHTML.includes('m-start'));
 assert(!nodes[key].innerHTML.includes('Ajustar metas'));
 t.st.missao.metas=[1,1,1]; // Uma meta de versão anterior não limita a revisão.
 t.marcarFraco('PT|3');
 for(const c of t.D.blocos[3].cards)t.st.c['m3|'+c.k]={b:'2026-11-08',u:'2026-12-08',x:4,ok:4,er:0};
 const a=t.agenda();
 assert.deepEqual(Array.from(a.filas,f=>f.length),[3,3,3,3]);
 assert.equal(new Set(a.filas.flat().map(t.idCard)).size,12);
 function step(n=1){while(n--){now+=500;t.tick()}}
 const act=(a,j)=>t.acao(key,a,{dataset:{i:j}});
 t.iniciarMissao(0);step(4);t.pausa('Em pausa');step(8);t.pausa(null);
 assert.equal(t.tempos(d).total,2000);
 nodes['op-incerto']=make();nodes['op-incerto'].checked=true;
 act('escolha',0);assert.equal(t.sessaoAtual().respostas.length,0);
 act('confirmar');assert.equal(t.sessaoAtual().respostas[0].ms,2000);
 assert.equal(t.sessaoAtual().respostas[0].resultado,'ok');
 assert(t.sessaoAtual().respostas[0].duvida);
 assert.equal(t.st.c['m0|a'],undefined);
 assert(t.agenda('2026-12-19').filas[2].some(y=>t.idCard(y)==='m0|a'));
 step(5);act('seg');step(6);act('ver');step(10);act('ok');
 assert.equal(t.sessaoAtual().respostas[1].ms,3000);
 nodes['op-incerto'].checked=false;step();act('escolha',4);act('confirmar');act('seg');
 assert(t.runs[key].fim);act('sair');
 t.iniciarMissao(1);step(130);act('ignorar');act('seg');
 assert(!t.runs[key].fim);assert.equal(t.runs[key].missao,1);
 assert.deepEqual(Array.from(t.est(t.D.blocos[1],t.D.blocos[1].cards[0]).L),[1,3,7]);
 step(182);assert.equal(nodes['m-status'].textContent,'Inatividade');
 t.pausa(null);act('sair');
 t.iniciarMissao(2);step();act('escolha',1);act('confirmar');act('seg');act('sair');
 t.iniciarMissao(3);step(2);
 const sess=t.sessaoAtual();t.encerrar();
 assert.equal(t.sessaoAtual(),null);assert(sess.fim);
 const r=t.Estudo.consolidar([sess]);
 assert.deepEqual([r.acertos,r.incertos,r.erros,r.semResposta],[3,1,1,1]);
 assert.equal(r.formatos.size,3);assert(nodes.teste.innerHTML.includes('Tempo por questão'));
 assert.equal(sess.ms.reduce((x,y)=>x+y),t.tempos(d).total);
 assert.equal(t.Estudo.duracao(3661000),'01:01:01');
 t.login();ctx.navigator.onLine=true;
 let rows=[];
 ctx.fetch=async(url,opt)=>{
   assert(url.includes('/missao_diaria?'));
   if(opt.method==='POST') rows=JSON.parse(opt.body);
   return {ok:true,json:async()=>rows};
 };
 const total=t.tempos(d).total;
 await t.sincronizarTempo(true);assert.equal(rows[0].dados.sessoes.length,1);
 assert(!JSON.stringify(rows).includes('Questão 0'));
 rows.push({dia:d,aparelho:'outro',dados:{ms:[1000,0,0,0,0],temas:{},vistos:{},rev:5}});
 await t.sincronizarTempo(true);await t.sincronizarTempo(true);
 assert.equal(t.tempos(d).total,total+1000);assert.equal(t.sessoes().length,1);
 console.log('OK — filas, tempo sem metas, pausa, três formatos, dúvida, relatório e sincronização simulada.');
});
