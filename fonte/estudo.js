// Núcleo de estudo. Não depende do DOM, da planilha ou do provedor de armazenamento.
const Estudo = (() => {
  const versao = 1;
  function nova(concurso, dia, agora, id, modalidades) {
    return {versao, concurso, dia, id, inicio:agora, fim:null, ms:Array(modalidades).fill(0), respostas:[]};
  }
  function duracao(ms) {
    const s=Math.floor(Math.max(0,ms)/1000);
    return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(v=>String(v).padStart(2,"0")).join(":");
  }
  function consolidar(sessoes) {
    const respostas=sessoes.flatMap(s=>s.respostas).filter(x=>!x.rep);
    const acertos=respostas.filter(x=>x.resultado==="ok").length;
    const incertos=respostas.filter(x=>x.resultado==="ok"&&x.duvida).length;
    const erros=respostas.filter(x=>x.resultado==="no").length;
    const semResposta=respostas.length-acertos-erros;
    const temas=new Map(), formatos=new Map();
    for(const r of respostas){
      const f=formatos.get(r.tipo)||{ms:0,n:0};
      f.ms+=r.ms;f.n++;formatos.set(r.tipo,f);
      const t=temas.get(r.tema)||{erros:0,duvidas:0,n:0};
      t.n++;
      if(r.resultado==="no")t.erros++;
      else if(r.duvida||r.resultado==="du")t.duvidas++;
      temas.set(r.tema,t);
    }
    const atencao=[...temas].filter(([,v])=>v.erros+v.duvidas)
      .sort(([,a],[,b])=>b.erros-a.erros||b.duvidas-a.duvidas);
    return {respostas,acertos,incertos,erros,semResposta,atencao,formatos};
  }
  // A resposta inicial decide o reforço. Repetições pedagógicas não alteram a nota.
  function pendencias(sessoes, normalizar){
    const recentes=new Map();
    for(const s of sessoes)for(const r of s.respostas){
      if(r.rep)continue;
      const id=normalizar(r.cartao);
      if((recentes.get(id)?.em||0)<r.em)recentes.set(id,{...r,dia:s.dia});
    }
    return new Map([...recentes].filter(([,r])=>r.duvida&&r.resultado==="ok"));
  }
  function nivel(nota){
    return nota==null?"Em diagnóstico":nota<50?"Crítico":nota<70?"Fraco":nota<85?"Regular":"Bom";
  }
  return Object.freeze({nova,duracao,consolidar,pendencias,nivel});
})();
