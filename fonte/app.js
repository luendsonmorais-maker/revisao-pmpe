(() => {
  "use strict";
  const perfil = Object.freeze({id:"pmpe-oficial", chave:"revisao-pmpe", prova:"2027-02-21", reta:"2027-02-12", lote:10});
  const CHAVE = perfil.chave+"-v2", ANTIGA = perfil.chave+"-v1";
  const LOTE=perfil.lote, PROVA=perfil.prova, RETA=perfil.reta;
  const APOS = "9999-12-31";    // cartão aposentado: só volta por diagnóstico (erro, foco) ou na reta final
  const RETA_MAX = 30;          // teto diário de cartões que voltam na reta final
  const FOCO_Q = { n: 10, pct: 80 }; // questões novas para sair do foco quando a fraqueza veio das questões
  const FOCO_MAX = 3;           // assuntos em foco ao mesmo tempo
  const MOTIVOS = ["Pede decoreba de artigo ou lei", "Resposta errada", "Pergunta confusa", "Não cai na prova", "Outro problema"];
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const HOJE = () => isoD(new Date());
  const mais = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return isoD(new Date(a, m - 1, d + n)); };
  const dias = (de, ate) => { const p = s => { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d); }; return Math.round((p(ate) - p(de)) / 864e5); };
  const br = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const sem = iso => { const [a, m, d] = iso.split("-").map(Number); return SEM[new Date(a, m - 1, d).getDay()]; };
  const curto = t => t.replace(/^\d+(\.\d+)?\s*-\s*/, "").replace(/\s*\((junto|itens)[^)]*\)\s*$/, "");
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  let D = null, B = {}, INT = [1, 7, 15, 30, 60], IE = [1, 3, 7];
  const escada = c => (c.e ? IE : INT); // cartões de erro revisam mais vezes
  let st = carregar();
  const runs = {};
  // Preferências de aparência ficam só neste aparelho.
  const CHAVE_PREF = perfil.chave+"-pref", FS = [0.92, 1, 1.12, 1.25];
  let pref = { tema: "escuro", fs: 1, gestos: true };
  try { pref = { ...pref, ...JSON.parse(localStorage.getItem(CHAVE_PREF) || "{}") }; } catch (_) {}
  function aplicarPref() {
    const r = document.documentElement;
    r.dataset.tema = pref.tema === "escuro" ? "" : pref.tema;
    if (pref.tema === "escuro") delete r.dataset.tema;
    r.style.setProperty("--fs", FS[pref.fs] || 1);
    const claro = pref.tema === "claro" || (pref.tema === "auto" && matchMedia("(prefers-color-scheme: light)").matches);
    if(claro)r.dataset.claro="1";else delete r.dataset.claro;
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = claro ? "#F4F1EA" : "#0B1220";
  }
  function salvarPref() { try { localStorage.setItem(CHAVE_PREF, JSON.stringify(pref)); } catch (_) {} aplicarPref(); aparenciaRender(); }
  aplicarPref();
  function aparenciaRender() {
    const el = $("ap-body"); if (!el) return;
    const t = [["auto", "Automático"], ["claro", "Claro"], ["escuro", "Escuro"]];
    el.innerHTML = `<div class="ajuste"><span>Tema</span><div class="seg" role="group" aria-label="Tema">${t.map(([k, n]) => `<button type="button" data-tema="${k}" aria-pressed="${pref.tema === k}">${n}</button>`).join("")}</div></div>` +
      `<div class="ajuste" style="margin-top:16px"><span>Tamanho do texto nos cartões</span><div class="fonte"><button type="button" id="fs-menos" aria-label="Diminuir texto">A−</button><div class="nivel">${FS.slice(1).map((_, i) => `<i class="${pref.fs >= i + 1 ? "on" : ""}"></i>`).join("")}</div><button type="button" id="fs-mais" aria-label="Aumentar texto">A+</button></div><div class="previa">Prova que vem, aprovação que fica.</div></div>` +
      `<div class="chave" style="margin-top:16px"><span>Deslizar o cartão para responder</span><button type="button" id="ap-gestos" aria-pressed="${!!pref.gestos}" aria-label="Deslizar o cartão para responder"></button></div>`;
    el.querySelectorAll("[data-tema]").forEach(b => b.onclick = () => { pref.tema = b.dataset.tema; salvarPref(); });
    $("fs-menos").onclick = () => { pref.fs = Math.max(0, pref.fs - 1); salvarPref(); };
    $("fs-mais").onclick = () => { pref.fs = Math.min(FS.length - 1, pref.fs + 1); salvarPref(); };
    $("ap-gestos").onclick = () => { pref.gestos = !pref.gestos; salvarPref(); };
  }

  function carregar() {
    try { const s = JSON.parse(localStorage.getItem(CHAVE)); if (s && s.c) return semear({ h: {}, dia: null, bk: null, e: {}, cad: {}, rec: {}, foco: [], focoFeito: {}, rep: {}, ...s }); } catch (_) {}
    return { c: {}, h: {}, dia: null, bk: null, e: {}, cad: {}, rec: {}, foco: [], focoFeito: {}, rep: {}, migrar: true };
  }
  // Placar por cartão (st.e) nasce do que já havia no calendário
  function semear(s) {
    if (!Object.keys(s.e).length) for (const [k, v] of Object.entries(s.c)) if (v.ok || v.er) s.e[k] = { ok: v.ok || 0, er: v.er || 0, u: v.u };
    return s;
  }
  function salvar() {
    try { localStorage.setItem(CHAVE, JSON.stringify(st)); }
    catch (_) {
      try { localStorage.removeItem(CHAVE+"-antes-v2"); localStorage.setItem(CHAVE, JSON.stringify(st)); }
      catch (_) { $("sem-espaco").hidden=false; }
    }
  }

  // Progresso da versão anterior (por bloco) vira progresso por cartão
  function migrar() {
    if (!st.migrar) return;
    delete st.migrar;
    let v1 = null;
    try { v1 = JSON.parse(localStorage.getItem(ANTIGA)); } catch (_) {}
    if (v1 && v1.rev) {
      for (const [bid, etapas] of Object.entries(v1.rev)) {
        const b = B[bid]; if (!b) continue;
        const feitas = new Set(Object.keys(etapas).map(Number));
        let x = 0; while (x < INT.length && feitas.has(INT[x])) x++;
        const u = Object.values(etapas).sort().pop();
        b.cards.forEach(c => { st.c[`${bid}|${c.k}`] = { b: b.data, x, u, ok: 0, er: 0 }; });
      }
      for (const r of Object.values(v1.rep || {})) {
        const b = B[r.b]; const c = b && b.cards[r.i]; if (!c) continue;
        st.c[`${r.b}|${c.k}`] = { ...(st.c[`${r.b}|${c.k}`] || {}), b: mais(r.due, -1), x: 0, u: mais(r.due, -1), er: 1, ok: 0 };
      }
    }
    salvar();
  }

  // O build pode incorporar o caderno ao material do mesmo item e dia.
  // Resolve chaves antigas tanto no aparelho quanto na leitura da nuvem.
  const aliases = new Map();
  const chaveAtual = k => aliases.get(k) || k;
  function prepararBaralho() {
    aliases.clear();
    const grupos = new Map();
    for (const b of D.blocos) for (const c of b.cards) {
      const id = JSON.stringify([temaChave(b), c.q.trim().replace(/\s+/g, " ")]);
      if (!grupos.has(id)) grupos.set(id, []);
      grupos.get(id).push({ b, c, k: b.id + "|" + c.k });
    }
    const ocultos = new Set();
    for (const grupo of grupos.values()) {
      // Preserva o cartão do caderno e a escada de erro. A fonte permanece intacta.
      const principal = grupo.find(y => y.c.o === "c") || grupo.find(y => y.c.e) || grupo[0];
      for (const y of grupo) {
        if (y !== principal) { aliases.set(y.k, principal.k); ocultos.add(y.c); }
        if (y.c.o === "c" && y.b.origem === "material") {
          const item = temaChave(y.b).split("|")[1];
          const antigo = `c-${y.b.disc}-${item}-${y.b.data}|${y.c.k}`;
          if (!achar(antigo)) aliases.set(antigo, principal.k);
        }
      }
    }
    for (const b of D.blocos) b.cards = b.cards.filter(c => !ocultos.has(c));
  }
  function vincularHistorico() {
    for (const [antes, atual] of aliases) {
      for (const nome of ["c", "e", "cad", "rec", "rep"]) {
        const mapa = st[nome], antigo = mapa[antes], novo = mapa[atual];
        if (!antigo) continue;
        const data = r => r.u || r.d || "";
        // Guarda os dois originais em caso de conflito, sem somar contagens duplicadas.
        if (novo) {
          st.legado ||= {};
          st.legado[nome + ":" + antes] ||= { antigo, novo };
        }
        if (!novo || data(antigo) > data(novo)) mapa[atual] = antigo;
        delete mapa[antes];
      }
    }
    for (const it of st.fila || []) if (it.l.chave) it.l.chave = chaveAtual(it.l.chave);
  }

  // Estado de um cartão: base (data de partida), x (etapa atual em INT)
  // Atrasos zerados em D.zerado: etapas que venciam antes dessa data e não foram feitas são puladas
  function pular(s, L) {
    const Z = D && D.zerado;
    if (!Z || (s.u && s.u >= Z)) return s;
    let x = s.x;
    while (x < L.length && mais(s.b, L[x]) < Z) x++;
    return x === s.x ? s : { ...s, x };
  }
  function est(b, c) {
    const s = st.c[`${b.id}|${c.k}`];
    const L = s?.er && s.b!==b.data ? IE : escada(c);
    if (s) return pular({ ...s, L, k: `${b.id}|${c.k}` }, L);
    const f = new Set(b.feitas || []); let x = 0;
    while (x < L.length && f.has(L[x])) x++;
    return pular({ b: b.data, x, u: null, ok: 0, er: 0, novo: 1, L, k: `${b.id}|${c.k}` }, L);
  }
  // Revisão por diagnóstico: passada a escada, o cartão se aposenta. Erro nunca acertado no app ainda precisa de uma checagem.
  function vence(s) {
    const L = s.L || INT;
    if (s.x < L.length) {
      const previsto = mais(s.b, L[s.x]);
      if (!s.x || !s.u) return previsto;
      // Uma resposta tardia não vale por várias recuperações espaçadas.
      const minimo = mais(s.u, L[s.x] - L[s.x - 1]);
      return minimo > previsto ? minimo : previsto;
    }
    if (L === IE && !(s.ok > 0)) return mais(s.b, L[L.length - 1]);
    if (HOJE() >= RETA && !(s.u && s.u >= RETA)) return retaFinal()[s.k] || APOS;
    return APOS;
  }
  // Reta final: em vez de voltar tudo no mesmo dia, os aposentados são repartidos até três dias antes da prova.
  // Ordem: assunto fraco em questões, cartão que você erra, outros críticos, em atenção e, por fim, o resto.
  // O plano é refeito a cada dia só com o que falta; se atrasar, a cota sobe até RETA_MAX e o menos urgente fica de fora.
  function retaFinal() {
    const t = HOJE();
    if (st.reta && st.reta.d === t) return st.reta.t;
    const plano = { d: t, t: {} }, ultimo = mais(PROVA, -3);
    st.reta = plano; // evita recalcular dentro do próprio cálculo
    if (t > ultimo) return plano.t;
    const lista_ = [];
    for (const x of Object.values(temas())) {
      const nota = notaTema(x) ?? 85, base = porQuestoes(x) ? 0 : critico(x) ? 2 : nota < 85 ? 3 : 4;
      for (const { b, c } of x.cards) {
        const s = est(b, c), e = st.e[s.k];
        if (suspenso(b, c) || s.x < s.L.length || (s.L === IE && !(s.ok > 0))) continue; // ainda na escada
        if ((s.u && s.u >= RETA) || (e && e.u >= RETA)) continue; // já visto na reta final
        lista_.push({ k: s.k, p: e && e.er > e.ok ? Math.min(base, 1) : base, nota });
      }
    }
    lista_.sort((a, b) => a.p - b.p || a.nota - b.nota || (a.k < b.k ? -1 : 1));
    const faltam = dias(t, ultimo) + 1, cota = Math.min(RETA_MAX, Math.ceil(lista_.length / faltam));
    lista_.forEach((y, i) => { const n = Math.floor(i / cota); if (n < faltam) plano.t[y.k] = mais(t, n); });
    return plano.t;
  }
  function etapaHoje(s) {
    const L = s.L || INT;
    return L[Math.min(s.x, L.length - 1)];
  }
  function lembrei(b, c, t) {
    const s = est(b, c), L = s.L;
    if (vence(s) > t) return;
    const x = Math.min(s.x + 1, L.length);
    st.c[`${b.id}|${c.k}`] = { b: s.b, x, u: t, ok: (s.ok || 0) + 1, er: s.er || 0 };
    nuvemEstado(`${b.id}|${c.k}`);
  }
  function errei(b, c, t) {
    const s = est(b, c);
    st.c[`${b.id}|${c.k}`] = { b: t, x: 0, u: t, ok: s.ok || 0, er: (s.er || 0) + 1 };
    nuvemEstado(`${b.id}|${c.k}`);
  }
  function contar(b, c, ok) {
    const k = `${b.id}|${c.k}`, e = st.e[k] || (st.e[k] = { ok: 0, er: 0 });
    ok ? e.ok++ : e.er++; e.u = HOJE();
  }
  function marcarHist(ok) { const t = HOJE(); const h = st.h[t] || (st.h[t] = { ok: 0, er: 0 }); ok ? h.ok++ : h.er++; }

  // Cartão reportado fica fora de todas as revisões até ser reescrito (a pergunta muda).
  function suspenso(b, c) { const r = (st.rep || {})[`${b.id}|${c.k}`]; return !!r && r.q === c.q; }
  function devidos(b, t) { return b.cards.filter(c => !suspenso(b, c) && vence(est(b, c)) <= t); }

  // Último dia de estudo antes de hoje (na segunda-feira, é o sábado).
  function ultimoEstudo(t) {
    let u = null;
    for (const b of D.blocos) if (b.data < t && (!u || b.data > u)) u = b.data;
    return u;
  }

  // Parte 1 do dia: o que foi estudado no último dia de estudo e o que foi errado ontem no app.
  // A lista é fixada no primeiro acesso do dia, e cresce se a atualização das 9h30 trouxer cartões novos.
  function montarDia() {
    const t = HOJE();
    if (!st.dia || st.dia.data !== t) st.dia = { data: t, ids: [], feitos: [], esp: 0, v: 2 };
    // Lista de hoje montada por uma versão anterior (tudo junto): refaz só com o último estudo, guardando o que já foi feito.
    if (st.dia.v !== 2) st.dia = { data: t, ids: [], feitos: st.dia.feitos || [], esp: st.dia.esp || 0, v: 2 };
    const u = ultimoEstudo(t), ontem = mais(t, -1);
    for (const b of D.blocos) {
      if (st.dia.ids.includes(b.id)) continue;
      const d = devidos(b, t); if (!d.length) continue;
      if (b.data === u || d.some(c => { const s = est(b, c); return s.b === ontem && s.b !== b.data; })) st.dia.ids.push(b.id);
    }
    st.dia.ids = st.dia.ids.filter(id => B[id]);
    salvar();
    return u;
  }

  // Parte 2 do dia: fila das revisões espaçadas, cartão a cartão. Erros primeiro, depois o mais atrasado.
  function fila(t) {
    const fora = new Set(st.dia.ids), f = [];
    for (const b of D.blocos) {
      if (fora.has(b.id)) continue;
      for (const c of devidos(b, t)) f.push({ c, b, v: vence(est(b, c)) });
    }
    return f.sort((x, y) => ((y.c.e ? 1 : 0) - (x.c.e ? 1 : 0)) || (x.v < y.v ? -1 : x.v > y.v ? 1 : 0));
  }

  function loteIniciar() {
    const t = HOJE(), todos = fila(t);
    const f = todos.filter(y => temaChave(y.b) === temaChave(todos[0].b)).slice(0, LOTE);
    if (!f.length) return lista();
    // Etapa de cada assunto no início do lote, para a linha da planilha quando o assunto ficar em dia.
    const etapas = {};
    for (const { b } of f) if (!(b.id in etapas)) {
      const es = b.cards.map(c => est(b, c)).filter(s => s.b === b.data && vence(s) <= t).map(s => etapaHoje(s, t));
      etapas[b.id] = es.length ? Math.max(...es) : null;
    }
    iniciar("rv-body", "rev", null, f.map(x => ({ ...x.c, _b: x.b.id })), "Revisões espaçadas");
    const r = runs["rv-body"]; r.esp = true; r.etapas = etapas;
    passo("rv-body", true);
  }

  function rotulo(b, t) {
    const d = devidos(b, t);
    if (!d.length) return "";
    const ss = d.map(c => est(b, c));
    const rep = ss.filter(s => s.b !== b.data).length;
    const atras = ss.some(s => vence(s) < t);
    const etapas = ss.filter(s => s.b === b.data).map(s => etapaHoje(s, t));
    let h = "";
    const ne = d.filter(c => c.e).length;
    if (ne) h += `<span class="tag err">${plural(ne, "erro", "erros")}</span>`;
    if (etapas.length) h += `<span class="tag${atras ? " late" : ""}">D+${Math.max(...etapas)}${atras ? " atrasada" : ""}</span>`;
    if (rep) h += `<span class="tag err">${rep} ${rep === 1 ? "errado" : "errados"} no app</span>`;
    return h;
  }

  // ---------- Revisão de hoje ----------
  // Durante uma revisão ou treino, só a seção em uso fica na tela
  function foco(modo) {
    if (modo) { document.body.dataset.modo = modo; aba(modo === "rev" ? "hoje" : modo === "foco" ? "foco" : "treino", true); }
    else delete document.body.dataset.modo;
  }
  function aba(nome, semRolar) {
    document.body.dataset.aba = nome;
    document.querySelectorAll(".aba").forEach(b => b.setAttribute("aria-current", b.dataset.aba === nome ? "page" : "false"));
    if(!semRolar&&D&&!document.body.dataset.modo&&st.dia?.data===HOJE()&&["hoje","evolucao"].includes(nome)){painel();resumo(restantesHoje());}
    if (!semRolar) window.scrollTo({ top: 0 });
    if (D && !document.body.dataset.modo && st.dia?.data !== HOJE()) lista();
  }

  function lista() {
    delete runs["rv-body"];
    if (!runs["tr-body"] && !runs["fc-body"]) foco(null);
    paineis();
    const t = HOJE();
    montarDia();
    const nOntem=restantesHoje();
    painel();
    resumo(nOntem);
    editalRender();
  }

  function proximos() {
    const t = HOJE(), partes = [];
    const conta = {};
    for (const b of D.blocos) for (const c of b.cards) { const v = vence(est(b, c)); if (v > t && dias(t, v) <= 6) conta[v] = (conta[v] || 0) + 1; }
    for (let k = 1; k <= 6; k++) { const d = mais(t, k); if (conta[d]) partes.push(`<b>${k === 1 ? "amanhã" : sem(d) + " " + br(d)}</b> ${conta[d]}`); }
    return partes.length ? `Próximos dias (cartões): ${partes.join(" · ")}` : "";
  }

  function restantesHoje() {
    if (!st.dia) return undefined;
    const t = HOJE();
    if (t >= SEQ_INICIO) return soma(agenda().filas.map(f => f.length));
    return st.dia.ids.filter(id => B[id] && !st.dia.feitos.includes(id)).reduce((s, id) => s + devidos(B[id], t).length, 0); // só a parte "último estudo"
  }

  function sequencia() { const t = HOJE(); let n = 0, d = st.h[t] ? t : mais(t, -1); while (st.h[d]) { n++; d = mais(d, -1); } return n; }
  function resumo(restantes) {
    const t = HOJE();
    $("st-hoje").textContent = restantes === undefined ? "–" : restantes ? `${restantes}` : "ok";
    let ok = 0, er = 0;
    for (let k = 0; k < 7; k++) { const h = st.h[mais(t, -k)]; if (h) { ok += h.ok; er += h.er; } }
    $("st-acerto").textContent = ok + er ? `${Math.round(100 * ok / (ok + er))}%` : "–";
    const seq = sequencia();
    $("st-seq").textContent = plural(seq, "dia seguido", "dias seguidos");
    const letras = ["D", "S", "T", "Q", "Q", "S", "S"];
    let d7 = "";
    for (let k = 6; k >= 0; k--) { const dd = mais(t, -k); const w = new Date(dd + "T12:00:00").getDay(); d7 += `<div class="dia${st.h[dd] ? " on" : ""}${k === 0 ? " hoje" : ""}"><i></i>${letras[w]}</div>`; }
    $("dias7").innerHTML = d7;

    $("ola-data").textContent = new Date().toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"});
    $("ola-n").textContent = "Painel de estudos";
    const dd = dias(t, PROVA); $("countdown").textContent = dd > 0 ? dd : dd === 0 ? "Hoje" : "–";
  }

  // ---------- Sessão de cartões (revisão ou treino) ----------
  function iniciar(alvo, modo, b, cards, titulo) {
    const t = HOJE();
    const lista_ = cards.map(c => { const bb = b || B[c._b]; const s = est(bb, c); return { c, b: bb, antes: s.b !== bb.data && !s.novo }; });
    const etapas = b ? lista_.map(x => est(x.b, x.c)).filter(s => s.b === b.data).map(s => etapaHoje(s, t)) : [];
    runs[alvo] = { alvo, modo, b, itens: lista_, k: 0, ok: 0, er: 0, du: 0, aberto: false, titulo, etapa: etapas.length ? Math.max(...etapas) : null };
    passo(alvo, true);
  }

  // Certo ou errado mostra C/E; múltipla escolha mostra A–E.
  const ehCE = obj => obj[1].length === 2;
  const letraOp = (obj, j) => ehCE(obj) ? "CE"[j] : "ABCDE"[j];
  const nomeOp = (obj, j) => ehCE(obj) ? obj[1][j] : "a letra " + "ABCDE"[j];
  // Depois de responder: faixa colorida com o resultado e as opções marcadas (certa em verde, a sua errada em laranja).
  function resultadoOp(obj, esc_) {
    const ok = esc_ === obj[0], du = esc_ < 0;
    const cls = du ? "du" : ok ? "ok" : "no";
    const tit = du ? "Você marcou “Não sei”" : ok ? "Você acertou" : "Você errou";
    const ic = du ? "?" : ok ? "✓" : "✗";
    const sub = du ? `Gabarito: ${ehCE(obj) ? obj[1][obj[0]] : "ABCDE"[obj[0]]}`
      : ok ? `Gabarito: ${ehCE(obj) ? obj[1][obj[0]] : "ABCDE"[obj[0]]}`
      : `Você marcou ${nomeOp(obj, esc_)} · Gabarito: ${ehCE(obj) ? obj[1][obj[0]] : "ABCDE"[obj[0]]}`;
    let h = `<div class="veredito ${cls}" role="status"><span class="vi">${ic}</span><div><b>${tit}</b><small>${esc(sub)}</small></div></div>`;
    h += `<div class="ops-fim">` + obj[1].map((op, j) => {
      const c = j === obj[0] ? " certa" : j === esc_ ? " sua" : "";
      const tag = j === obj[0] ? "<i>gabarito</i>" : j === esc_ ? "<i>sua resposta</i>" : "";
      return `<div class="opcao fixa${c}"><b>${letraOp(obj, j)}</b><span>${esc(op)}</span>${tag}</div>`;
    }).join("") + `</div>`;
    return h;
  }
  const X_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  function passo(alvo, rolar) {
    const r = runs[alvo]; if (!r) return;
    const box = $(alvo);
    const total = r.itens.length, k = Math.min(r.k, total);
    let h = `<div class="run"><div class="run-top"><button class="run-x" data-a="sair" type="button" aria-label="${alvo === "rv-body" ? "Voltar ao início" : alvo === "fc-body" ? "Sair do reforço" : "Sair do treino"}">${X_SVG}</button><div class="prog"><i style="width:${Math.round(100 * (r.fim ? 1 : k / Math.max(1, total)))}%"></i></div><span class="run-n">${r.fim ? total : k + 1}/${total}</span></div>`;
    if (r.fim) {
      let extra = "";
      if (r.b) {
        // O resumo só aparece no fim do bloco: primeiro você tenta lembrar, depois confere.
        if (r.b.erros && r.b.erros.length) extra += `<details class="pontos erros"><summary>Seus erros deste tema (${r.b.erros.length})</summary><ul>${r.b.erros.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
        if (r.b.pontos.length) extra += `<details class="pontos"><summary>${r.b.origem === "caderno" ? "Seus erros (caderno)" : "Pontos-chave · " + esc(r.b.ref)}</summary><ul>${r.b.pontos.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
      }
      h += fim(r).replace('<div class="fim-acoes">', extra + '<div class="fim-acoes">');
    } else {
      const { c, b, antes, rep: repete } = r.itens[r.k];
      const obj = r.missao!=null ? opcoes({b,c}) : null;
      const marca = repete ? "de novo" : antes ? "errou no app" : c.o === "c" ? "seu erro" : c.e ? "veio de um erro" : "";
      h += `<div class="run-tags"><span class="d">${esc(b.discNome)}</span><span class="t">${esc(curto(b.topico))}</span>${marca ? `<span class="mk">${marca}</span>` : ""}</div>`;
      h += `<div class="flash${r.aberto ? "" : " fechado"}" id="cartao-${alvo}"${r.aberto || obj ? "" : ` data-a="ver" role="button" tabindex="0" aria-label="Mostrar resposta"`}><p class="q">${esc(c.q)}</p>`;
      if(!r.aberto&&obj){
        h+=obj[1].map((op,j)=>`<button class="opcao" data-a="escolha" aria-pressed="false" data-i="${j}"><b>${letraOp(obj,j)}</b>${esc(op)}</button>`).join("");
      }else if (!r.aberto) h += `<div class="toque">Pense na resposta e toque para ver</div>`;
      else {
        if(obj && r.escolha!=null){
          h+=resultadoOp(obj,r.escolha);
        }
        h += `<div class="sep"></div><p class="a">${esc(c.a)}</p>${c.w ? `<p class="w"><b>POR QUÊ</b>${esc(c.w)}</p>` : ""}`;
        if (r.nota) h += r.nota;
        if (r.reportando) h += `<div class="reportar"><b>O que há de errado com este cartão?</b><div class="chips">${MOTIVOS.map((m, i) => `<button class="chip" data-a="rpm" data-i="${i}" type="button">${m}</button>`).join("")}</div><button class="link" data-a="rpx" type="button">Cancelar</button></div>`;
        h += `<div class="rod"><span class="s">${esc(c.s || "")}</span><button class="rep" data-a="rpt" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>Reportar</button></div>`;
      }
      h += `</div>`;
      if(!r.aberto&&obj) h+=`<label class="incerto"><input type="checkbox" id="op-incerto"> Respondi com dúvida</label><div class="op-responder"><button class="ac" data-a="ignorar">Não sei</button><button class="ac go" data-a="confirmar" id="op-confirmar" disabled>Confirmar resposta</button></div>`;
      else if (!r.aberto) h += `<div class="acoes um"><button class="ac go" data-a="ver" type="button">Mostrar resposta</button></div>`;
      else if (r.reportando) h += "";
      else if (!r.nota) {
        if (pref.gestos) h += `<div class="dica"><span>← errei</span><span>↑ dúvida</span><span>lembrei →</span></div>`;
        h += `<div class="acoes"><button class="ac no" data-a="no" type="button">Errei</button><button class="ac" data-a="du" type="button">Dúvida</button><button class="ac ok" data-a="ok" type="button">Lembrei</button></div>`;
      } else h += `<div class="acoes um"><button class="ac go" data-a="seg" type="button">Próximo</button></div>`;
    }
    h += `</div>`;
    box.innerHTML = h;
    if(!r.fim)cronometro(box,r.missao??(r.esp?1:r.modo==="rev"?0:4),r.itens[r.k].b,r.itens[r.k]);
    else {
      pararTempo();
      if(r.missao==null&&sessaoAtual()){
        box.insertAdjacentHTML("beforeend",'<button class="vlink" id="fim-sessao">Encerrar sessão e ver relatório</button>');
        $("fim-sessao").onclick=encerrar;
      }
    }
    foco(alvo === "rv-body" ? "rev" : alvo === "fc-body" ? "foco" : "treino");
    box.querySelectorAll("[data-a]").forEach(el => el.onclick = ev => { ev.stopPropagation(); acao(alvo, el.dataset.a, el); });
    const cartao = $("cartao-" + alvo);
    if (cartao && r.aberto && !r.nota && !r.reportando && pref.gestos) gestos(cartao, alvo);
    if (rolar) window.scrollTo({ top: 0 });
  }

  // Deslizar o cartão aberto: direita = lembrei, esquerda = errei, para cima = dúvida.
  function gestos(el, alvo) {
    let x0 = null, y0 = 0, dx = 0, dy = 0;
    const limpar = () => { el.style.transform = ""; el.classList.remove("arr-ok", "arr-no", "arr-du"); };
    el.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; el.style.transition = "none"; });
    el.addEventListener("pointermove", e => {
      if (x0 === null) return;
      dx = e.clientX - x0; dy = e.clientY - y0;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      el.style.transform = `translate(${dx}px, ${Math.min(0, dy)}px) rotate(${dx / 25}deg)`;
      el.classList.toggle("arr-ok", dx > 60); el.classList.toggle("arr-no", dx < -60); el.classList.toggle("arr-du", dy < -60 && Math.abs(dx) < 60);
    });
    const fim_ = () => {
      if (x0 === null) return; x0 = null; el.style.transition = "";
      const a = dx > 90 ? "ok" : dx < -90 ? "no" : (dy < -90 && Math.abs(dx) < 60) ? "du" : null;
      if (a) { if (navigator.vibrate) navigator.vibrate(12); acao(alvo, a); } else limpar();
    };
    el.addEventListener("pointerup", fim_); el.addEventListener("pointercancel", () => { x0 = null; el.style.transition = ""; limpar(); });
  }

  document.addEventListener("keydown",e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.("textarea,select,input:not([type=checkbox])"))return;
    const k=e.key.toLowerCase(),modo=document.body.dataset.modo;
    const alvo=modo==="rev"?"rv-body":modo==="foco"?"fc-body":"tr-body",r=runs[alvo];
    if(!clock&&!r)return;
    if((k==="enter"||k===" ")&&e.target.closest?.("button")&&!e.target.closest?.("[data-a=escolha],[data-opt]"))return;
    const botao=b=>{if(b&&!b.disabled){e.preventDefault();b.click();}};
    if(clock&&k==="p")return botao($("m-pause"));
    if(k==="escape"){
      if(modal.open)return;
      if(r){e.preventDefault();acao(alvo,"sair");}
      return;
    }
    if(clock?.pausa)return;
    if(k==="f"&&clock)return botao($("m-flag"));
    if(k===" "&&e.target.closest?.("button,input"))return;
    // Certo ou errado usa C e E, como na tela (A e B continuam valendo); múltipla escolha usa A a E.
    const nOps=(modal.open?modal:$(alvo))?.querySelectorAll('[data-a="escolha"],[data-opt]').length;
    const j=nOps===2&&"ce".includes(k)?"ce".indexOf(k):"abcde".indexOf(k);
    if(modal.open){
      if(!clock)return;
      if(j>=0)return botao(modal.querySelector('[data-opt="'+j+'"]'));
      if(k==="enter")return botao(modal.querySelector("#confirmar,#revelar"));
      if(k===" ")return botao(modal.querySelector("#revelar"));
      if(["1","2","3"].includes(k))return botao(modal.querySelector('[data-resp="'+["","ok","du","no"][+k]+'"]'));
      return;
    }
    if(!r||r.fim||r.reportando)return;
    let a;
    if(!r.aberto){
      if(r.missao!=null&&opcoes(r.itens[r.k])){
        if(j>=0)return botao($(alvo).querySelector('[data-a="escolha"][data-i="'+j+'"]'));
        if(k==="enter"&&r.selecao!=null)a="confirmar";
      }else if(k===" "||k==="enter")a="ver";
    }else if(r.nota){if(k==="enter"||k===" ")a="seg";}
    else a={"1":"ok","2":"du","3":"no","r":"rpt"}[k];
    if(a){e.preventDefault();acao(alvo,a);}
  });
  function acao(alvo, a, el) {
    const r = runs[alvo], t = HOJE();
    if(!r)return;
    if(clock&&clock.dia!==HOJE()){tick();return;}
    if(a==="sair"||a==="lista"||a==="fcvolta")pararTempo();
    else if(clock?.pausa)return;
    if(a==="encerrar"){encerrar();return;}
    if(a==="extra"){iniciarMissao(r.missao);return;}
    if (a === "sair") { delete runs[alvo]; alvo === "rv-body" ? lista() : alvo === "fc-body" ? focoSair() : treinoInicio(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "fcvolta") { delete runs[alvo]; focoSair(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "lista") { lista(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "prox") { iniciarMissao(0); return; }
    if (a === "denovo") {
      const x=temas()[treinoAtual?.k];
      const cards=x?.cards.filter(y=>treinoAtual.ids.includes(idCard(y))&&!suspenso(y.b,y.c));
      if(cards?.length)treinarTema(x,cards);else treinoInicio();
      return;
    }
    if (a === "cp") { copiar(r.reg, alvo); return; }
    if (a === "cpl") { copiar(r.linha, alvo); return; }
    if (a === "lote") { iniciarMissao(1); return; }
    if (a === "cpr") { copiar(r.regs[+el.dataset.i].reg, alvo, el); return; }
    const item = r.itens[r.k], { c, b } = item;
    if(a==="escolha"&&!r.aberto){
      r.selecao=Number(el.dataset.i);
      $(alvo).querySelectorAll('[data-a="escolha"]').forEach(b=>b.setAttribute("aria-pressed",String(b===el)));
      $("op-confirmar").disabled=false;
      return;
    }
    if((a==="confirmar"||a==="ignorar")&&!r.aberto){
      if(a==="confirmar"&&r.selecao==null)return;
      const obj=opcoes(item);
      r.escolha=a==="ignorar"?-1:r.selecao;
      r.incerto=r.escolha>=0&&!!$("op-incerto")?.checked;
      r.aberto=true;
      a=r.escolha<0?"du":r.escolha===obj[0]?"ok":"no";
    }
    if (a === "ver" && r.missao!=null && opcoes(item))return;
    if (a === "ver") { tick();if(clock)clock.revelada=true; r.aberto = true; passo(alvo); return; }
    if (a === "rpt") { r.reportando = true; passo(alvo); return; }
    if (a === "rpx") { r.reportando = false; passo(alvo); return; }
    if (a === "rpm") {
      // Guarda o cartão para você me mandar, tira ele desta sessão e de todas as revisões até ser corrigido.
      st.rep = st.rep || {};
      st.rep[`${b.id}|${c.k}`] = { d: t, m: MOTIVOS[+el.dataset.i], q: c.q, a: c.a, disc: b.discNome, tema: curto(b.topico) };
      enfileirar("reportes", { chave: `${b.id}|${c.k}`, motivo: MOTIVOS[+el.dataset.i], pergunta: c.q, resposta: c.a });
      r.itens = r.itens.filter((x, i) => i <= r.k || !(x.b.id === b.id && x.c.k === c.k));
      r.reportando = false; salvar(); reportadosRender();
      r.k++; r.aberto = false; r.nota = null; r.escolha=null;r.selecao=null;r.incerto=false;
      if (r.k >= r.itens.length) { r.k--; avancar(alvo); } else passo(alvo, true);
      return;
    }
    // Cartão que já voltou nesta sessão: só conta acertar; o calendário já foi ajustado no primeiro erro.
    if(["ok","du","no"].includes(a)){
      resposta(item,a,r.incerto,r.escolha!=null);
    }
    if (r.esp && !item.rep && (a === "ok" || a === "du" || a === "no")) st.dia.esp = (st.dia.esp || 0) + 1;
    if (a === "ok" || a === "du" || a === "no") nuvemResposta(r, item, a);
    if (item.rep && (a === "ok" || a === "du" || a === "no")) {
      if (a !== "ok") repetir(r, item);
      if(r.escolha!=null){r.nota="<p class='note'>Repetição para fixar. O primeiro resultado foi mantido.</p>";passo(alvo);return;}
      avancar(alvo); return;
    }
    if (a === "du") {
      // Dúvida conta como erro no calendário e no desempenho, mas não gera linha para o caderno.
      r.du++; marcarHist(false); contar(b, c, false); errei(b, c, t);
      repetir(r, item); salvar();
      r.nota = `<div class="cad">Na dúvida conta como erro: o cartão volta no fim desta sessão e amanhã. Releia o “Por quê” antes de seguir.</div>`;
      passo(alvo); return;
    }
    if (a === "ok") {
      r.ok++; marcarHist(true); contar(b, c, true);
      if (r.modo === "rev" && !r.incerto) lembrei(b, c, t);
      salvar();
      if(r.escolha!=null){r.nota=r.incerto?"<p class='note'>Acerto com dúvida. Volta amanhã para reforço.</p>":"<p class='note'>Resposta registrada.</p>";passo(alvo);return;}
      avancar(alvo); return;
    }
    if (a === "no") {
      r.er++; marcarHist(false); contar(b, c, false); errei(b, c, t); repetir(r, item);
      const key = `${b.id}|${c.k}`;
      if (c.o !== "c") {
        const ant = st.cad[key];
        r.linha = ant && !ant.feito ? ant.linha : `${br(t)} – (${c.s}) ${c.q} → ${c.a}`;
        st.cad[key] = ant && !ant.feito ? { ...ant, n: ant.n + 1 } : { d: t, linha: r.linha, n: 1, feito: false, de_novo: !!(ant && ant.feito) };
        r.nota = `<div class="cad"><div class="s" style="margin:0">Volta no fim desta sessão e amanhã. A linha ficou guardada em Caderno de erros (${esc(b.discNome)} · ${esc(curto(b.topico))}):</div><p style="margin:6px 0 8px">${esc(r.linha)}</p><button class="btn" data-a="cpl" type="button">Copiar linha</button></div>`;
      } else {
        const ant = st.rec[key];
        st.rec[key] = { d: t, n: (ant && !ant.feito ? ant.n : 0) + 1, feito: false };
        r.nota = `<div class="cad">Esse erro já está no seu caderno e foi para “Erros recorrentes”, para você destacar a linha. O cartão volta no fim desta sessão e amanhã.</div>`;
      }
      salvar();
      passo(alvo); return;
    }
    if (a === "seg") avancar(alvo);
  }

  // Reaprendizagem na mesma sessão: o cartão errado volta para o fim da fila até ser lembrado (no máximo 3 vezes).
  function repetir(r, item) {
    const n = (item.n || 0) + 1;
    if (n <= 3) r.itens.push({ c: item.c, b: item.b, antes: true, rep: true, n });
  }

  function avancar(alvo) {
    const r = runs[alvo];
    r.aberto = false; r.nota = null; r.escolha=null;r.selecao=null;r.incerto=false; r.k++;
    tick();
    if (r.k >= r.itens.length) {
      r.fim = true;
      if (r.modo === "foco") reforcoRegistrar(r);
      if (r.esp) {
        const t = HOJE();
        r.regs = Object.keys(r.etapas).map(id => B[id]).filter(b => b && !devidos(b, t).length).map(b => ({
          b, reg: b.origem === "material" ? `${r.etapas[b.id] ? r.etapas[b.id] + "R" : "Revisão"} (ID = ${b.id.slice(1)})` : `Revisão do caderno de erros · ${curto(b.topico)}`,
        }));
        salvar();
      }
      if (r.modo === "rev" && r.b) {
        if (!st.dia.feitos.includes(r.b.id)) st.dia.feitos.push(r.b.id);
        r.reg = r.b.origem === "material" ? `${r.etapa ? r.etapa + "R" : "Revisão"} (ID = ${r.b.id.slice(1)})` : `Revisão do caderno de erros · ${curto(r.b.topico)}`;
        salvar();
      }
    }
    passo(alvo);
    if (alvo === "rv-body" && r.fim) resumo(restantesHoje());
  }

  const ESTRELA = `<svg width="30" height="30" viewBox="0 0 24 24" fill="var(--on-gold)" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>`;
  function fim(r) {
    const tent = r.ok + r.du + r.er, t = HOJE();
    if(r.missao!=null){
      const a=agenda(),h=st.h[t]||{ok:0,er:0},n=h.ok+h.er;
      return `<div class="fim"><div class="fim-top"><div class="medalha">${ESTRELA}</div>
        <h2>${a.prox<0?"Tudo em dia":"Lote concluído"}</h2>
        <p>${n} respostas hoje · ${n?Math.round(100*h.ok/n):0}% de acertos</p></div>
        <div class="placar"><div><b>${rel(a.hist.ms[0])}</b><span>D+1</span></div><div><b>${rel(soma(a.hist.ms.slice(1,4)))}</b><span>Complementar</span></div><div><b>${rel(a.hist.total)}</b><span>Total</span></div></div>
        <p class="note">${h.er?"Erros e dúvidas voltam para recuperação.":"Seu progresso foi salvo."}</p>
        <div class="fim-acoes"><button class="cta" data-a="encerrar">Encerrar sessão e ver relatório</button>
        ${a.filas[r.missao].length?'<button class="cta sec" data-a="extra">Mais um lote desta etapa</button>':""}
        <button class="cta sec" data-a="lista">Escolher modalidade</button></div></div>`;
    }
    const diaOk = r.alvo === "rv-body" && r.modo === "rev" && st.dia.ids.length && st.dia.ids.every(i => st.dia.feitos.includes(i));
    let tit, sub;
    if (r.modo === "foco") { tit = r.saiu ? "Assunto recuperado" : "Reforço feito"; sub = `${r.pct}% de acerto em ${esc(r.tema.nome)}`; }
    else if (r.esp) { tit="Lote concluído"; sub=plural(st.dia.esp||0,"revisão hoje","revisões hoje"); }
    else if (diaOk) { tit = "Bloco concluído"; sub = "Confira as próximas etapas em Hoje."; }
    else if (r.alvo === "rv-body" && r.b) { tit = "Assunto revisado"; sub = esc(r.b.discNome + " · " + curto(r.b.topico)); }
    else { tit = "Treino concluído"; sub = plural(tent, "resposta", "respostas"); }
    let h = `<div class="fim"><div class="fim-top"><div class="medalha">${ESTRELA}</div><h2>${tit}</h2><p>${sub}</p></div>`;
    h += `<div class="placar"><div><b style="color:var(--ok)">${r.ok}</b><span>lembrei</span></div><div><b>${r.du}</b><span>dúvida</span></div><div><b style="color:var(--no)">${r.er}</b><span>errei</span></div></div>`;
    if (diaOk) { const n = sequencia(); h += `<div class="caixa"><div class="eyebrow">Sequência</div><b>${plural(n, "dia seguido", "dias seguidos")}</b> de estudo. Amanhã tem mais.</div>`; }
    if (r.b && tent >= 3 && (r.du + r.er) / tent >= 0.4) h += `<div class="caixa alerta"><div class="eyebrow">Assunto fraco hoje</div>O cartão não basta: resolva de 10 a 20 questões da AOCP sobre ${esc(curto(r.b.topico))} e leve os erros ao caderno.</div>`;
    if (r.modo === "foco") {
      if (r.extra) h += `<p class="note">Treino extra. Aguarde o intervalo entre os reforços válidos.</p>`;
      if (r.saiu) h += `<div class="caixa"><div class="eyebrow" style="color:var(--ok)">Saiu do foco</div>Você atingiu pelo menos 80% em dois reforços consecutivos com intervalo de pelo menos dois dias.</div>`;
      h += `<div class="caixa"><div class="eyebrow">Agora a parte que mais conta</div>Resolva de 10 a 20 questões da AOCP sobre ${esc(r.tema.nome)} e leve os erros ao caderno. Os cartões que você errou voltam amanhã.${r.pq ? ` Este assunto sai do foco com ${FOCO_Q.n} questões novas e ${FOCO_Q.pct}% de acerto.` : ""}</div>`;
      return h + `<div class="fim-acoes"><button class="cta" data-a="fcvolta" type="button">Voltar ao foco</button></div></div>`;
    }
    const am = agenda(mais(t, 1)), amanha = am.dia ? am.dia.total : D.blocos.reduce((s, b) => s + devidos(b, mais(t, 1)).length, 0);
    const volta = r.er + r.du ? (r.er + r.du === 1 ? "O cartão que você errou ou marcou com dúvida volta amanhã." : `Os ${r.er + r.du} cartões que você errou ou marcou com dúvida voltam amanhã.`) : "Nenhum erro nesta sessão.";
    if (r.esp) {
      const resta = fila(t).length, dia = st.dia.esp || 0;
      h += `<div class="caixa"><div class="eyebrow">O que volta amanhã</div>${volta}</div>`;
      if (r.regs && r.regs.length) h += `<div class="caixa regs"><div class="eyebrow">Para a planilha · categoria REVISÃO</div><ul>${r.regs.map((x, i) => `<li>${esc(x.b.discNome)} · <code>${esc(x.reg)}</code> <button class="link" data-a="cpr" data-i="${i}" type="button">copiar</button></li>`).join("")}</ul></div>`;
      h += '<div class="fim-acoes"><button class="cta" data-a="lista">Escolher modalidade</button></div></div>';
      return h;
    }
    if (r.modo === "rev" && r.b) {
      const vs = r.b.cards.map(c => vence(est(r.b, c))).sort();
      const prox = vs.length && vs[0] < APOS ? `Próxima revisão deste assunto: ${sem(vs[0])} ${br(vs[0])}.` : vs.length ? "Assunto em dia: os cartões só voltam se você errar o tema em questões, no treino ou no foco." : "";
      h += `<div class="caixa"><div class="eyebrow">O que volta</div>${volta} ${prox}</div>`;
      h += `<div class="caixa regs"><div class="eyebrow">Para a planilha · categoria REVISÃO</div>${esc(r.b.discNome)} · <code>${esc(r.reg)}</code> <button class="link" data-a="cp" type="button">copiar</button></div>`;
    } else h += `<div class="caixa"><div class="eyebrow">O que volta amanhã</div>${volta}${amanha ? ` Amanhã: ${plural(amanha, "cartão", "cartões")} na revisão.` : ""}</div>`;
    h += `<div class="fim-acoes">`;
    if (r.alvo === "rv-body") {
      const tem = agenda().filas[0].length>0;
      h += tem ? `<button class="cta" data-a="prox" type="button">Próximo assunto</button><button class="cta sec" data-a="lista" type="button">Voltar ao início</button>` : `<button class="cta" data-a="lista" type="button">Voltar ao início</button>`;
    } else h += `<button class="cta" data-a="denovo" type="button">Treinar este assunto</button><button class="cta sec" data-a="sair" type="button">Sair do treino</button>`;
    return h + `</div></div>`;
  }

  // ---------- Edital: quanto de cada matéria já foi visto (Ordem do Dia, Fase 1) ----------
  // Desde 04/01 o plano é uma disciplina por vez. As 26 sessões do ciclo antigo contam como feitas.
  const CICLO_FEITO = "PT DPM DGF CONS DPPM RED RL DGF DP PT DPM INFO ADM DGF DPPM INFO DPP RL PT DPM DGF CONS DPPM RL RL DGF".split(" ");
  const SEQ_INICIO = "2027-01-04";
  const SEQ = [["DP", 2], ["DPP", 2], ["ADM", 2], ["CONS", 1], ["DGF", 4], ["RL", 4], ["INFO", 4], ["PT", 3], ["DPM", 3], ["DPPM", 3], ["EST", 2], ["LE", 1]];
  const SEQ_FOLGAS = ["2027-01-01", "2027-01-16", "2027-01-30", "2027-02-06", "2027-02-13"]; // feriado e sábados de simulado
  const MATERIAS = { PT: ["Português", "b1"], RL: ["Raciocínio Lógico", "b1"], INFO: ["Informática", "b1"], EST: ["Estatística", "b1"], LE: ["Língua Estrangeira", "b1"], CONS: ["Constitucional", "b2"], ADM: ["Administrativo", "b2"], DP: ["Penal", "b2"], DPP: ["Processo Penal", "b2"], DGF: ["Direitos e Garantias", "b3"], DPM: ["Penal Militar", "b3"], DPPM: ["Proc. Penal Militar", "b3"] };
  function diasEstudo(de, n) { // n dias de estudo a partir de "de" (sem domingos, feriado e simulados)
    const out = []; let d = de;
    while (out.length < n) { const w = new Date(d + "T12:00:00").getDay(); if (w !== 0 && !SEQ_FOLGAS.includes(d)) out.push(d); d = mais(d, 1); }
    return out;
  }
  const SEQ_DATAS = (() => { const lista_ = SEQ.flatMap(([c, n]) => Array(n).fill(c)); return diasEstudo(SEQ_INICIO, lista_.length).map((d, i) => [d, lista_[i]]); })();
  // Em que disciplina o plano está: segue os registros da planilha (um dia de estudo = uma sessão).
  // Passa para a próxima quando ela aparece na planilha ou quando as sessões previstas acabam; um registro
  // avulso de outra disciplina não muda a vez, dois dias mudam. Sem registros na nuvem, segue o calendário.
  function posicao(t) {
    const idx = c => SEQ.findIndex(x => x[0] === c);
    const man = plano().flags["@vez"], desde = man ? isoD(new Date(man.em)) : SEQ_INICIO;
    let p = man ? idx(man.valor) : 0, ult = null, outros = {};
    if (p < 0) p = 0;
    if (!st.prog || !st.prog.seq) {
      if (!man) { const j = SEQ_DATAS.filter(x => x[0] <= t).pop(); p = t > SEQ_DATAS.at(-1)[0] ? SEQ.length : j ? idx(j[1]) : 0; }
      return { p, n: 0 };
    }
    const regs = st.prog.seq.filter(x => x[0] <= t && idx(x[1]) >= 0);
    for (const [d, c] of regs) {
      if (d < desde) continue;
      const j = idx(c);
      if (j === p) { ult = d; outros = {}; }
      else if (j === p + 1) { p = j; ult = d; outros = {}; }
      else if (j > p && (outros[c] = (outros[c] || 0) + 1) >= 2) { p = j; ult = d; outros = {}; }
    }
    const n = regs.filter(x => x[1] === SEQ[p][0]).length;
    if (ult && ult < t && n >= SEQ[p][1]) return { p: p + 1, n: 0 };
    return { p, n };
  }
  async function progressoNuvem() {
    try {
      const linhas = await rest(`registros?select=data,origem_id,disciplinas(sigla)&data=gte.${SEQ_INICIO}&categoria=neq.revisao&order=data.asc,origem_id.asc&limit=2000`);
      const vistos = new Set(), seq = [];
      for (const l of (linhas || []).slice().sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.origem_id - b.origem_id)) {
        const sg = l.disciplinas && l.disciplinas.sigla; if (!sg || vistos.has(l.data + sg)) continue;
        vistos.add(l.data + sg); seq.push([l.data, sg]);
      }
      // Itens do edital marcados como Finalizado na planilha, por matéria.
      const tops = await rest("topicos?select=concluido,disciplinas(sigla)&limit=2000");
      const itens = {};
      for (const t of tops || []) { const sg = t.disciplinas && t.disciplinas.sigla; if (!sg) continue; const x = itens[sg] || (itens[sg] = { t: 0, f: 0 }); x.t++; if (t.concluido) x.f++; }
      st.prog = { seq, itens, em: new Date().toISOString() }; salvar();
      if (!Object.keys(runs).length) { editalRender(); if (!modal.open && document.body.dataset.aba === "hoje") painel(); }
    } catch (_) {}
  }
  function editalRender() {
    const el = $("edital"); if (!el) return;
    const t = HOJE();
    if (!st.prog || !st.prog.seq) {
      el.innerHTML = `<div class="ed-h"><b>Seu edital</b></div><p class="note">Entre na conta (Configurações › Conta e nuvem) para ver quanto de cada matéria você já viu e quando fecha cada uma.</p>`;
      return;
    }
    const { p, n } = posicao(t);
    const inicio = [SEQ_INICIO, st.prog.seq.some(x => x[0] === t) ? mais(t, 1) : t].sort().pop();
    const futuro = diasEstudo(inicio, 60); let q = 0;
    const linhas = SEQ.map(([cod, tot], i) => {
      const antes = CICLO_FEITO.filter(c => c === cod).length, feitas = i < p ? tot : i === p ? Math.min(n, tot) : 0;
      const falta = tot - feitas; q += falta;
      return { cod, nome: MATERIAS[cod][0], bloco: MATERIAS[cod][1], tot: antes + tot, vistas: antes + feitas, vez: i === p, fecha: falta ? futuro[q - 1] : i === p ? t : null };
    });
    const F = CICLO_FEITO.length + linhas.reduce((s, x) => s + x.vistas, 0) - CICLO_FEITO.filter(c => MATERIAS[c]).length;
    const total = CICLO_FEITO.length + SEQ_DATAS.length, pctTot = Math.round(100 * F / total);
    const fimTudo = q ? futuro[q - 1] : null, atual = linhas.find(x => x.vez);
    let h = `<div class="ed-h"><b>Seu edital</b><span>${F} de ${total} sessões</span></div>`;
    h += `<div class="ed-tot"><span class="ed-pct">${pctTot}<small>%</small></span><div class="ed-tx"><div class="barra grossa"><i style="width:${pctTot}%"></i></div><span>${fimTudo ? `Edital completo por volta de <b>${sem(fimTudo)} ${br(fimTudo)}</b>${fimTudo > mais(RETA, -1) ? ", depois do início da revisão geral" : ""}` : "<b>Edital completo.</b> Agora é revisão e simulado."}</span></div></div>`;
    if (atual) h += `<p class="ed-prox">${t < SEQ_INICIO ? `Começa em ${sem(SEQ_INICIO)} ${br(SEQ_INICIO)}` : "Disciplina da vez"}: <b>${esc(atual.nome)}</b>, até ${sem(atual.fecha)} ${br(atual.fecha)}</p>`;
    h += `<ul class="ed-l">`;
    for (const x of linhas) {
      const it = (st.prog.itens || {})[x.cod];
      const seg = Array.from({ length: x.tot }, (_, i) => `<i class="${i < x.vistas ? "on" : ""}"></i>`).join("");
      h += `<li class="${x.bloco}${x.fecha ? "" : " fechada"}"><div class="ed-n"><b>${esc(x.nome)}</b><span>${x.fecha ? `fecha ${br(x.fecha)}` : "fechada ✓"}</span></div><div class="vida" style="grid-template-columns:repeat(${x.tot},minmax(0,1fr))" role="img" aria-label="${x.vistas} de ${x.tot} sessões">${seg}</div><span class="ed-p">${Math.round(100 * x.vistas / x.tot)}%</span>${it ? `<span class="ed-i">${it.f} de ${it.t} itens do edital finalizados na planilha</span>` : ""}</li>`;
    }
    h += `</ul><p class="note">As matérias estão na ordem do plano, uma por vez. Cada bloquinho é uma sessão da Ordem do Dia; a linha de baixo conta os itens que você marcou como Finalizado na planilha. As datas contam uma sessão por dia de estudo, sem domingos e sábados de simulado.</p>`;
    el.innerHTML = h;
  }

  // ---------- Treino rápido ----------
  function treinoInicio(){
    delete runs["tr-body"];
    if (!runs["rv-body"] && !runs["fc-body"]) foco(null);
    paineis();
    $("tr-body").innerHTML=`<div class="chips"><button class="chip" data-f="todos" aria-pressed="true">Flashcards</button><button class="chip" data-f="objetivas">Questões</button><button class="chip" data-f="erros">Erros e dúvidas</button></div><p class="note" id="tr-descricao"></p><div id="opcoes-temas"></div>`;
    const filtro=tipo=>{
      $("tr-body").querySelectorAll("[data-f]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.f===tipo)));
      $("tr-descricao").textContent=tipo==="objetivas"?"Questões com gabarito. Testes pausados continuam de onde pararam.":"Até 10 cartões do assunto escolhido. Erros e dúvidas voltam amanhã.";
      seletor($("opcoes-temas"),tipo);
    };
    $("tr-body").querySelectorAll("[data-f]").forEach(b=>b.onclick=()=>filtro(b.dataset.f));
    filtro("todos");
  }

  // Erros feitos antes desta versão também entram na lista (uma vez só)
  function recuperarErros() {
    if (st.recup) return;
    for (const [k, e] of Object.entries(st.e)) {
      if (!(e.er > 0) || st.cad[k] || st.rec[k]) continue;
      const f = achar(k); if (!f) continue;
      const d = (st.c[k] && st.c[k].u) || HOJE();
      if (f.c.o !== "c") st.cad[k] = { d, linha: `${br(d)} – (${f.c.s}) ${f.c.q} → ${f.c.a}`, n: e.er, feito: false };
      else st.rec[k] = { d, n: e.er, feito: false };
    }
    st.recup = 1; salvar();
  }

  // ---------- Para o caderno ----------
  function paineis() { if (D) { cadernoRender(); desempenhoRender(); reportadosRender(); if (!runs["fc-body"] && !focoPrep) focoRender(); badge(); } }
  function badge() {
    const n = Object.values(st.cad || {}).filter(x => !x.feito).length + Object.values(st.rec || {}).filter(x => !x.feito).length + Object.keys(st.rep || {}).filter(k => { const f = achar(k); return f && f.c.q === st.rep[k].q; }).length;
    const el = $("badge-mais"); el.hidden = !n; el.textContent = n > 99 ? "99+" : n;
  }
  function achar(key) { const [bid, k] = key.split("|"); const b = B[bid]; const c = b && b.cards.find(x => x.k === k); return c ? { b, c } : null; }

  function cadernoRender() {
    const pend = Object.entries(st.cad).filter(([k, v]) => !v.feito && achar(k));
    const rec = Object.entries(st.rec).filter(([k, v]) => !v.feito && achar(k));
    $("cd-sum").textContent = pend.length || rec.length ? `${plural(pend.length, "linha", "linhas")}${rec.length ? " · " + plural(rec.length, "recorrente", "recorrentes") : ""}` : "nada pendente";
    let h = "";
    if (!pend.length && !rec.length) h += `<p class="note">Quando você errar um cartão do material, a linha para o caderno fica guardada aqui até você anotar.</p>`;
    const porDisc = {};
    for (const [k, v] of pend) { const { b } = achar(k); ((porDisc[b.disc] = porDisc[b.disc] || { nome: b.discNome, top: {} }).top[b.topico] = porDisc[b.disc].top[b.topico] || []).push([k, v]); }
    for (const [disc, g] of Object.entries(porDisc)) {
      const n = Object.values(g.top).reduce((s, l) => s + l.length, 0);
      h += `<div class="grupo"><div class="g-head"><b>${esc(g.nome)}</b><span class="note">${plural(n, "linha", "linhas")}</span></div>`;
      for (const [top, l] of Object.entries(g.top)) {
        h += `<div class="g-top">${esc(top)}</div>`;
        for (const [k, v] of l) h += `<div class="linha"><p>${esc(v.linha)}${v.n > 1 ? ` <span class="tag err">errou ${v.n}×</span>` : ""}${v.de_novo ? ' <span class="tag err">errou de novo depois de anotar</span>' : ""}</p><div class="btns"><button class="btn" data-cp="${esc(k)}" type="button">Copiar</button><button class="btn ok" data-anotei="${esc(k)}" type="button">Anotei</button></div></div>`;
      }
      h += `<div class="btns"><button class="btn primary" data-cpd="${disc}" type="button">Copiar todas de ${esc(g.nome)}</button><button class="btn" data-anod="${disc}" type="button">Marcar todas como anotadas</button></div></div>`;
    }
    if (rec.length) {
      h += `<div class="grupo"><div class="g-head"><b>Erros recorrentes</b><span class="note">já estão no caderno: destaque a linha</span></div>`;
      for (const [k, v] of rec.sort((x, y) => y[1].n - x[1].n)) {
        const { b, c } = achar(k);
        h += `<div class="linha"><div class="note">${esc(b.discNome)} · ${esc(curto(b.topico))} · errou ${v.n}× aqui</div><p>${esc(c.a)}</p><div class="btns"><button class="btn ok" data-dest="${esc(k)}" type="button">Destaquei</button></div></div>`;
      }
      h += `</div>`;
    }
    $("cd-body").innerHTML = h;
    const B_ = $("cd-body");
    B_.querySelectorAll("[data-cp]").forEach(el => el.onclick = () => copiar(st.cad[el.dataset.cp].linha, null, el));
    B_.querySelectorAll("[data-anotei]").forEach(el => el.onclick = () => { st.cad[el.dataset.anotei].feito = true; salvar(); cadernoRender(); });
    B_.querySelectorAll("[data-dest]").forEach(el => el.onclick = () => { st.rec[el.dataset.dest].feito = true; salvar(); cadernoRender(); });
    B_.querySelectorAll("[data-cpd]").forEach(el => el.onclick = () => {
      const g = porDisc[el.dataset.cpd];
      const txt = `Caderno de erros – ${g.nome}\n\n` + Object.entries(g.top).map(([t, l]) => `${t}\n${l.map(([, v]) => v.linha).join("\n")}`).join("\n\n");
      copiar(txt, null, el);
    });
    B_.querySelectorAll("[data-anod]").forEach(el => el.onclick = () => {
      if (el.dataset.conf !== "1") { el.dataset.conf = "1"; el.textContent = "Confirmar: já anotei todas"; return; }
      for (const l of Object.values(porDisc[el.dataset.anod].top)) for (const [k] of l) st.cad[k].feito = true;
      salvar(); cadernoRender();
    });
  }

  // ---------- Desempenho ----------
  function desempenhoRender() {
    const disc = {}, piores = [];
    for (const [k, e] of Object.entries(st.e)) {
      const f = achar(k); if (!f || !(e.ok + e.er)) continue;
      const { b, c } = f;
      const d = disc[b.disc] || (disc[b.disc] = { nome: b.discNome, bloco: b.bloco, ok: 0, er: 0, top: {} });
      const t = d.top[b.topico] || (d.top[b.topico] = { ok: 0, er: 0 });
      d.ok += e.ok; d.er += e.er; t.ok += e.ok; t.er += e.er;
      if (e.er) piores.push({ k, b, c, e });
    }
    const pct = x => Math.round(100 * x.ok / (x.ok + x.er));
    const ds = Object.values(disc).sort((x, y) => pct(x) - pct(y));
    let tot = { ok: 0, er: 0 }; ds.forEach(d => { tot.ok += d.ok; tot.er += d.er; });
    $("dp-sum").textContent = tot.ok + tot.er ? `${pct(tot)}% de acerto · ${tot.ok + tot.er} respostas` : "sem respostas ainda";
    if (!ds.length) { $("dp-body").innerHTML = `<p class="note">Responda alguns cartões para ver o seu desempenho por disciplina e assunto.</p>`; return; }
    const fracos = [];
    for (const d of ds) for (const [t, x] of Object.entries(d.top)) if (x.ok + x.er >= 3 && pct(x) < 70) fracos.push({ d, t, x });
    fracos.sort((a, b) => pct(a.x) - pct(b.x));
    const barra = (x, cls) => `<div class="barra ${cls}"><i style="width:${pct(x)}%"></i></div>`;
    let h = "";
    if (fracos.length) {
      h += `<div class="grupo"><div class="g-head"><b>Assuntos mais fracos</b><span class="note">abaixo de 70%</span></div><p class="prox-passo">Para cada um: resolva de 10 a 20 questões da AOCP do assunto e leve os erros ao caderno. O cartão fixa o que você já errou; a questão nova é que mostra se você aprendeu.</p>`;
      for (const f of fracos.slice(0, 5)) h += `<div class="lin-dp"><div><span>${esc(f.d.nome)} · ${esc(curto(f.t))}</span>${barra(f.x, f.d.bloco)}</div><span class="mono">${pct(f.x)}%</span></div>`;
      h += `</div>`;
    }
    h += `<div class="grupo"><div class="g-head"><b>Por disciplina</b><span class="note">toque para ver os assuntos</span></div>`;
    for (const d of ds) {
      h += `<details class="dp-disc"><summary class="lin-dp"><div><span><b>${esc(d.nome)}</b> · ${plural(d.ok, "acerto", "acertos")}, ${plural(d.er, "erro", "erros")}</span>${barra(d, d.bloco)}</div><span class="mono">${pct(d)}%</span></summary>`;
      for (const [t, x] of Object.entries(d.top).sort((a, b) => pct(a[1]) - pct(b[1]))) h += `<div class="lin-dp sub"><div><span>${esc(curto(t))} · ${x.ok}/${x.ok + x.er}</span>${barra(x, d.bloco)}</div><span class="mono">${pct(x)}%</span></div>`;
      h += `</details>`;
    }
    h += `</div>`;
    piores.sort((a, b) => b.e.er - a.e.er || a.e.ok - b.e.ok);
    const top = piores.slice(0, 10);
    if (top.length) {
      h += `<div class="grupo"><div class="g-head"><b>Cartões que você mais erra</b></div>`;
      for (const p of top) h += `<div class="linha"><div class="note">${esc(p.b.discNome)} · errou ${p.e.er}, acertou ${p.e.ok}</div><p>${esc(p.c.q)}</p></div>`;
      h += `<div class="btns"><button class="btn primary" id="dp-treinar" type="button">Treinar estes ${top.length}</button></div></div>`;
    }
    $("dp-body").innerHTML = h;
    const tb = $("dp-treinar");
    if (tb) tb.onclick = () => iniciar("tr-body", "treino", null, top.map(p => ({ ...p.c, _b: p.b.id })), "Treino · os que você mais erra");
  }

  // ---------- Cartões reportados ----------
  function reportadosRender() {
    const lista_ = Object.entries(st.rep || {}).filter(([k, r]) => { const [bid, ck] = k.split("|"); const b = B[bid]; const c = b && b.cards.find(x => x.k === ck); return c && c.q === r.q; });
    // Cartão que já foi reescrito sai da lista sozinho.
    const vivos = new Set(lista_.map(([k]) => k));
    for (const k of Object.keys(st.rep || {})) if (!vivos.has(k)) delete st.rep[k];
    $("rp").hidden = !lista_.length;
    $("rp-sum").textContent = lista_.length ? plural(lista_.length, "cartão", "cartões") : "";
    if (!lista_.length) { $("rp-body").innerHTML = ""; return; }
    const texto = "Cartões reportados no app de revisão:\n\n" + lista_.map(([k, r], i) => `${i + 1}. [${r.m}] ${r.disc} · ${r.tema}\nPergunta: ${r.q}\nResposta: ${r.a}\nChave: ${k}`).join("\n\n");
    let h = `<p class="note">Estes cartões estão fora das revisões até serem corrigidos. Copie e cole no chat do Claude para eu reescrever.</p><ul class="rp-l">`;
    h += lista_.map(([k, r]) => `<li><b>${esc(r.disc)} · ${esc(r.tema)}</b> <span class="tag">${esc(r.m)}</span><br>${esc(r.q)} <button class="link" data-des="${esc(k)}" type="button">desfazer</button></li>`).join("");
    h += `</ul><div class="btns"><button class="btn primary" id="rp-cp" type="button">Copiar para o Claude</button></div>`;
    $("rp-body").innerHTML = h;
    $("rp-cp").onclick = () => copiar(texto, null, $("rp-cp"));
    $("rp-body").querySelectorAll("[data-des]").forEach(el => el.onclick = () => { const k=el.dataset.des;
      if(st.rep[k]?.em) (st.desfeitos ||= {})[k]=st.rep[k].em;
      delete st.rep[k]; salvar(); reportadosRender(); painel(); });
    salvar(); badge();
  }

  // ---------- Foco da semana: encontrar e recuperar ----------
  // Assunto = disciplina + número do item do edital (ou o nome, se não houver número).
  function temaChave(b) { const m = b.topico.match(/^(\d+(\.\d+)?)/); return `${b.disc}|${m ? m[1] : curto(b.topico).toLowerCase()}`; }
  function temas() {
    const T = {};
    for (const b of D.blocos) {
      const k = temaChave(b);
      const x = T[k] || (T[k] = { k, disc: b.disc, discNome: b.discNome, bloco: b.bloco, nome: curto(b.topico), blocos: [], cards: [], ok: 0, er: 0, cad: 0, rep: 0 });
      x.blocos.push(b);
      if (b.origem === "material") x.nome = curto(b.topico);
      for (const c of b.cards) {
        x.cards.push({ c, b });
        const e = st.e[`${b.id}|${c.k}`];
        if (e) { x.ok += e.ok; x.er += e.er; }
        if (c.o === "c") { x.cad++; if (e && e.er > e.ok) x.rep++; } // erro do caderno que você ainda erra mais do que acerta
      }
    }
    const dg = (st.diag && st.diag.t) || {};
    for (const [k, q] of Object.entries(dg)) {
      if (!T[k] && q.nome) T[k] = { k, nome: q.nome, disc: q.sigla, discNome: q.disciplina,
        blocos: [], cards: [], ok: 0, er: 0, cad: 0, rep: 0 };
    }
    for (const x of Object.values(T)) {
      x.n = x.ok + x.er; x.pct = x.n ? 100 * x.ok / x.n : null;
      const q = dg[x.k];
      if (q) {
        x.qn = q.n; x.qpct = q.n && q.ac != null ? 100 * q.ac / q.n : q.pct;
        if (q.ac != null) { x.qt = q.n; x.qac = q.ac; aplicarBase(x, (st.focoBase || {})[x.k]); }
      }
      x.disponivel = x.cards.some(y => !suspenso(y.b, y.c));
    }
    return T;
  }
  // Crítico: abaixo de 70% com pelo menos 5 respostas, ou 2 ou mais erros do caderno repetidos no app.
  // Com login, entram também as questões da planilha (diagnóstico do banco): 10 ou mais questões abaixo de 70%.
  const percentual = v => {
    // Evita exibir 70% ou 85% se o valor real estiver abaixo do corte.
    const arredondado = Math.round(v * 10) / 10;
    return ([70, 85].some(c => v < c && arredondado >= c) ? arredondado - 0.1 : arredondado).toLocaleString("pt-BR");
  };
  // Assunto recuperado: daí em diante a nota usa só as questões que provaram a recuperação e as seguintes.
  function aplicarBase(x, z) { if (z && x.qt > z.n) { x.qn = x.qt - z.n; x.qpct = 100 * (x.qac - z.ac) / x.qn; } }
  const porQuestoes = x => x.qn >= 10 && x.qpct < 70;
  const critico = x => (x.n >= 5 && x.pct < 70) || x.rep >= 2 || (x.qn >= 10 && x.qpct < 70);
  function focoAtualizar(T) {
    const t = HOJE();
    st.foco = (st.foco || []).filter(f => T[f.k]?.disponivel);
    st.focoFeito = st.focoFeito || {};
    st.focoBase = st.focoBase || {};
    // Fraqueza que veio das questões só se resolve com questões novas; acertar cartões não basta.
    for (const f of [...st.foco]) {
      const x = T[f.k];
      if (porQuestoes(x)) f.pq = true;
      if (!f.pq || x.qt == null) continue;
      const nv = questoesNovas(f, x);
      if (!nv.fecha) continue;
      st.foco = st.foco.filter(z => z !== f);
      st.focoBase[f.k] = { n: nv.base.n, ac: nv.base.ac, d: t, r: `${nv.ac} de ${nv.n}` };
      st.focoFeito[f.k] = t;
      aplicarBase(x, st.focoBase[f.k]);
    }
    const cand = Object.values(T).filter(x => critico(x) && x.disponivel && !st.foco.some(f => f.k === x.k) && (porQuestoes(x) || !(st.focoFeito[x.k] && dias(st.focoFeito[x.k], t) < 14)))
      .sort((a, b) => porQuestoes(b) - porQuestoes(a) || (notaTema(a) ?? 100) - (notaTema(b) ?? 100) || b.rep - a.rep);
    for (const x of cand) {
      if (st.foco.length >= FOCO_MAX) {
        // Fraco em questões passa à frente de um foco de cartões que ainda não começou.
        const i = porQuestoes(x) ? st.foco.map(f => !f.pq && !f.s.length).lastIndexOf(true) : -1;
        if (i < 0) break;
        st.foco.splice(i, 1);
      }
      const f = { k: x.k, desde: t, s: [] };
      if (porQuestoes(x)) { f.pq = true; if (x.qt != null) questoesNovas(f, x); }
      st.foco.push(f);
    }
    st.foco.sort((a, b) => !!b.pq - !!a.pq);
    salvar();
    return Object.values(T).filter(x => critico(x) && x.disponivel && !st.foco.some(f => f.k === x.k)).length;
  }
  // Guarda o total de questões a cada mudança e avalia o trecho mais recente com pelo menos 10 questões.
  function questoesNovas(f, x) {
    if (!f.q || x.qt < f.q[f.q.length - 1].n) f.q = [{ d: HOJE(), n: x.qt, ac: x.qac }];
    const u = f.q[f.q.length - 1];
    if (u.n !== x.qt || u.ac !== x.qac) f.q.push({ d: HOJE(), n: x.qt, ac: x.qac });
    let z = f.q[0];
    for (let i = f.q.length - 1; i >= 0; i--) if (x.qt - f.q[i].n >= FOCO_Q.n) { z = f.q[i]; break; }
    const n = x.qt - z.n, ac = x.qac - z.ac, pct = n ? 100 * ac / n : null;
    return { n, ac, pct, base: z, fecha: n >= FOCO_Q.n && pct >= FOCO_Q.pct };
  }
  let focoPrep = false;
  function focoSair() { focoPrep = false; if (!runs["rv-body"] && !runs["tr-body"]) foco(null); focoRender(); }
  // Nota do assunto: o pior entre cartões (5+ respostas) e questões da planilha (10+).
  function notaTema(x) { const v = []; if (x.n >= 5) v.push(x.pct); if (x.qn >= 10) v.push(x.qpct); return v.length ? Math.min(...v) : null; }
  function focoRender() {
    const T = temas(), espera = focoAtualizar(T), t = HOJE();
    $("fc-sum").textContent = st.foco.length ? `${plural(st.foco.length, "assunto", "assuntos")}` : "sem reforço ativo";
    const todos = Object.values(T);
    const nCr = todos.filter(critico).length;
    const comNota = todos.map(x => ({ x, v: notaTema(x) })).filter(z => z.v !== null && !critico(z.x));
    const nAt = comNota.filter(z => z.v < 85).length, nDo = comNota.filter(z => z.v >= 85).length;
    let h = `<div class="resumo3"><div class="r-cr"><b>${nCr}</b><span>${nCr === 1 ? "crítico" : "críticos"}</span></div><div class="r-at"><b>${nAt}</b><span>em atenção</span></div><div class="r-do"><b>${nDo}</b><span>${nDo === 1 ? "dominado" : "dominados"}</span></div></div>`;
    if (!nCr && !st.foco.length) h += `<div class="caixa">Nenhum assunto crítico agora. Continue avançando no edital: seus erros em questões e nos cartões vão apontar o próximo foco.</div>`;
    const pouca = todos.filter(x => !critico(x) && notaTema(x) === null && (x.n || x.qn));
    const semDados = todos.filter(x => !x.n && !x.qn);
    if (pouca.length) h += `<details class="pontos"><summary>Dados insuficientes (${pouca.length})</summary><p class="note">Mínimo de 5 respostas em cartões ou 10 questões.</p><ul>${pouca.map(x => `<li>${esc(x.disc)} · ${esc(x.nome)} (${x.n} cartões, ${x.qn || 0} questões)</li>`).join("")}</ul></details>`;
    if (semDados.length) h += `<p class="note">Sem respostas ou questões registradas em ${semDados.length} assuntos.</p>`;
    const externos = todos.filter(x => !x.disponivel && x.qn >= 10 && x.qpct < 85).sort((a,b) => a.qpct - b.qpct);
    if (externos.length) h += `<div class="card pad"><b>Revisar com questões</b><p class="note">Sem cartões disponíveis. Resolva questões novas e registre o resultado na planilha.</p><ul>${externos.map(x => `<li>${esc(x.disc)} · ${esc(x.nome)} — ${percentual(x.qpct)}% em ${x.qn} questões</li>`).join("")}</ul></div>`;
    for (const [k, z] of Object.entries(st.focoBase)) if (z.d === t && T[k]) h += `<div class="caixa"><div class="eyebrow" style="color:var(--ok)">Recuperado nas questões</div>${esc(T[k].nome)}: ${z.r} questões novas certas. Saiu do foco.</div>`;
    for (const f of st.foco) {
      const x = T[f.k], ult = f.s.length ? f.s[f.s.length - 1].d : null, cedo = ult && dias(ult, t) < 7;
      const v = notaTema(x);
      const fonte = x.qn >= 10 && (x.n < 5 || x.qpct <= x.pct) ? `em ${x.qn} questões` : x.n ? `em ${x.n} respostas nos cartões` : "";
      const nCards = reforcoCartoes(x).length;
      h += `<div class="foco-card"><div class="fh"><b>EM FOCO</b><span>${f.s.length ? `reforço ${f.s.length + 1}` : `desde ${br(f.desde)}`}</span></div><h3>${esc(x.discNome)} · ${esc(x.nome)}</h3>`;
      if (v !== null) h += `<div class="metr"><div class="l"><span>Acerto ${esc(fonte)}</span><b>${percentual(v)}%</b></div><div class="barra"><i style="width:${v}%;--c:var(--no)"></i><span class="alvo" title="meta 80%"></span></div></div>`;
      else if (x.rep) h += `<p class="note">${plural(x.rep, "erro do caderno que você ainda repete", "erros do caderno que você ainda repete")} no app.</p>`;
      if (f.pq && x.qt != null) {
        const nv = questoesNovas(f, x);
        h += `<p class="note"><b>Para sair do foco:</b> ${FOCO_Q.n} questões novas com ${FOCO_Q.pct}% de acerto. ${nv.n ? `Até agora: ${nv.ac} de ${nv.n} (${percentual(nv.pct)}%).` : "Nenhuma registrada ainda."}</p>`;
      }
      if (f.s.length) h += `<p class="note">Reforços: ${f.s.map(r => `${r.pct}% (${br(r.d)})`).join(" · ")}</p>`;
      h += `<div class="passos"><div><b>1</b>Reler erros</div><div><b>2</b>${nCards} cartões</div><div><b>3</b>${f.pq ? `${FOCO_Q.n}+ questões` : "Questões"}</div></div>`;
      h += `<button class="cta${cedo ? " sec" : ""}" data-fc="${esc(f.k)}" type="button">${cedo ? `Reforçar de novo (o ideal é ${br(mais(ult, 7))})` : "Começar reforço"}</button></div>`;
    }
    const filaF = todos.filter(x => x.disponivel && !st.foco.some(f => f.k === x.k)).map(x => ({ x, v: notaTema(x) })).filter(z => z.v !== null && z.v < 85).sort((a, b) => a.v - b.v).slice(0, 6);
    if (filaF.length) {
      h += `<div class="card pad" style="padding-top:16px"><div class="seq-h" style="margin-bottom:10px"><b>Na fila do foco</b><span class="sum">${espera ? plural(espera, "crítico esperando", "críticos esperando") : "em atenção"}</span></div><div class="filafoco">`;
      for (const { x, v } of filaF) h += `<div class="ff"><span>${esc(x.nome)}</span><div class="barra"><i style="width:${v}%;--c:${critico(x) ? "var(--no)" : "var(--gold)"}"></i></div><span>${percentual(v)}%</span></div>`;
      h += `</div></div>`;
    }
    h += `<p class="note">No máximo ${FOCO_MAX} assuntos por vez, um reforço por semana em cada. Assunto fraco em questões só sai com questões novas registradas na planilha, que chegam na atualização diária. Assunto fraco só nos cartões sai com pelo menos 80% em dois reforços consecutivos, com intervalo mínimo de dois dias; só a primeira sessão do dia conta.</p>`;
    $("fc-body").innerHTML = h;
    $("fc-body").querySelectorAll("[data-fc]").forEach(el => el.onclick = () => reforcoPrep(el.dataset.fc));
    focoTeaser(T);
  }
  // Atalho na tela Hoje para o assunto mais fraco em foco.
  function focoTeaser(T) {
    const el = $("fc-teaser"); if (!el) return;
    const f = st.foco[0]; if (!f || !T[f.k]) { el.innerHTML = ""; return; }
    const x = T[f.k], v = notaTema(x);
    el.innerHTML = `<button class="linha-acao" id="fc-atalho" type="button"><span class="ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--no)" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/></svg></span><span class="tx"><small>FOCO DA SEMANA${st.foco.length > 1 ? ` · ${st.foco.length}` : ""}</small><b>${esc(x.nome)}</b><span>${v !== null ? `${percentual(v)}% de acerto · ` : ""}praticar agora</span></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
    $("fc-atalho").onclick = () => aba("foco");
  }
  // Primeiro relê os erros e os pontos-chave (reaprender), depois faz os cartões do tema.
  function reforcoPrep(k) {
    const x = temas()[k]; if (!x) return focoRender();
    focoPrep = true; foco("foco");
    const erros = x.blocos.flatMap(b => b.erros || (b.origem === "caderno" ? b.pontos : []));
    const pontos = x.blocos.filter(b => b.origem === "material").flatMap(b => b.pontos);
    const sel = reforcoCartoes(x);
    let h = `<div class="run"><div class="run-top"><button class="run-x" id="fc-voltar" type="button" aria-label="Voltar ao foco">${X_SVG}</button><div class="prog"><i style="width:0%"></i></div><span class="run-n">passo 1</span></div><div class="run-tags"><span class="d">${esc(x.discNome)}</span><span class="t">reforço</span></div><h3>${esc(x.nome)}</h3>`;
    h += `<p class="note">Releia com calma o que você errou e os pontos-chave. Depois vêm os cartões do tema e, por fim, questões novas.</p>`;
    if (erros.length) h += `<details class="pontos erros" open><summary>Seus erros neste assunto (${erros.length})</summary><ul>${[...new Set(erros)].map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
    if (pontos.length) h += `<details class="pontos" open><summary>Pontos-chave</summary><ul>${pontos.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
    h += `<div class="fim-acoes"><button class="cta" id="fc-go" type="button">Começar os cartões (${sel.length})</button></div></div>`;
    $("fc-body").innerHTML = h;
    $("fc-voltar").onclick = () => { focoSair(); window.scrollTo({ top: 0, behavior: "smooth" }); };
    $("fc-go").onclick = () => {
      focoPrep = false;
      iniciar("fc-body", "foco", null, sel.map(y => ({ ...y.c, _b: y.b.id })), "Reforço · " + x.nome);
      runs["fc-body"].tema = x;
    };
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  // Até 15 cartões: os mais errados e os do caderno primeiro.
  function reforcoCartoes(x) {
    const peso = y => { const e = st.e[`${y.b.id}|${y.c.k}`] || {}; return 3 * (e.er || 0) + (y.c.e ? 2 : 0) - (e.ok || 0) * 0.5; };
    return x.cards.filter(y => !suspenso(y.b, y.c)).sort((a, b) => peso(b) - peso(a)).slice(0, 15);
  }
  function reforcoRegistrar(r) {
    const tent = r.ok + r.du + r.er;
    r.pct = tent ? Math.round(100 * r.ok / tent) : 0;
    const f = st.foco.find(z => z.k === r.tema.k); if (!f) return;
    if (!tent) return;
    const anterior = f.s[f.s.length - 1];
    if (anterior && (anterior.d === HOJE() ||
        (anterior.pct >= 80 && r.pct >= 80 && dias(anterior.d, HOJE()) < 2))) {
      r.extra = true;
      return;
    }
    f.s.push({ d: HOJE(), pct: r.pct });
    const ult = f.s.slice(-2);
    if (f.pq) r.pq = true;
    else if (ult.length === 2 && dias(ult[0].d, ult[1].d) >= 2 && ult.every(z => z.pct >= 80)) { st.foco = st.foco.filter(z => z !== f); st.focoFeito[f.k] = HOJE(); r.saiu = true; }
    salvar();
  }

  // ---------- Nuvem (Supabase): login e sincronização ----------
  // Tudo é gravado primeiro no aparelho e vai para o banco numa fila; sem internet, a fila espera.
  const SB = "https://ypewcsybpezsrxoxxwne.supabase.co", SB_KEY = "sb_publishable_KMYYgdjzlD3WH70Pc7TLRw_uDwBlU1t";
  const CHAVE_AUTH = perfil.chave+"-auth", SITE = location.origin + location.pathname;
  let auth = null; try { auth = JSON.parse(localStorage.getItem(CHAVE_AUTH)); } catch (_) {}
  const guardarAuth = a => { auth = a; try { a ? localStorage.setItem(CHAVE_AUTH, JSON.stringify(a)) : localStorage.removeItem(CHAVE_AUTH); } catch (_) {} };
  const sessao = j => ({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, email: j.user && j.user.email, uid: j.user && j.user.id });

  async function authReq(caminho, corpo) {
    const r = await fetch(SB + "/auth/v1/" + caminho, { method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(traduzErro(j.msg || j.error_description || j.message || j.error || r.status));
    return j;
  }
  function traduzErro(m) {
    m = String(m);
    if (/invalid login/i.test(m)) return "E-mail ou senha incorretos.";
    if (/not confirmed/i.test(m)) return "Confirme o e-mail antes de entrar (veja sua caixa de entrada).";
    if (/already registered|already exists/i.test(m)) return "Esse e-mail já tem conta. Use Entrar.";
    if (/password.*(6|characters)/i.test(m)) return "A senha precisa de pelo menos 6 caracteres.";
    if (/rate limit/i.test(m)) return "Muitas tentativas. Espere um pouco e tente de novo.";
    return "Não deu certo: " + m;
  }
  async function token() {
    if (!auth) return null;
    if (Date.now() < auth.exp - 60000) return auth.access;
    try { const j = await authReq("token?grant_type=refresh_token", { refresh_token: auth.refresh }); guardarAuth({ ...auth, ...sessao(j), email: auth.email, uid: auth.uid }); return auth.access; }
    catch (_) { return null; }
  }
  async function rest(caminho, opt = {}) {
    const tk = await token(); if (!tk) throw new Error("sem login");
    const r = await fetch(SB + "/rest/v1/" + caminho, { method: opt.method || "GET", headers: { apikey: SB_KEY, Authorization: "Bearer " + tk, "Content-Type": "application/json", ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (!r.ok) throw new Error(await r.text());
    return r.status === 204 || opt.method === "POST" ? null : r.json();
  }

  function enfileirar(tabela, linha) { st.fila = st.fila || []; st.fila.push({ t: tabela, l: linha }); salvar(); agendarEnvio(); }
  function nuvemEstado(k) { const s = st.c[k]; if (s) enfileirar("estado_cartao", { chave: k, base: s.b, etapa: s.x, ultima: s.u, ok: s.ok || 0, er: s.er || 0, atualizado_em: new Date().toISOString() }); }
  function nuvemResposta(r, item, a) {
    enfileirar("respostas", { chave: `${item.b.id}|${item.c.k}`, resultado: a === "ok" ? "lembrei" : a === "du" ? "duvida" : "errei",
      contexto: r.esp ? "lote" : r.modo === "rev" ? "revisao" : r.modo === "foco" ? "foco" : "treino", repeticao: !!item.rep, em: new Date().toISOString(), dispositivo: navigator.platform || "" });
  }
  let envioT = null, enviando = false;
  function agendarEnvio() { if (!auth) return; clearTimeout(envioT); envioT = setTimeout(enviar, 1500); }
  async function enviar() {
    if (!auth || enviando || !(st.fila || []).length) return nuvemStatus();
    enviando = true;
    const lote = st.fila.slice(0, 500);
    try {
      const por = {};
      for (const it of lote) (por[it.t] = por[it.t] || []).push(it.l);
      if (por.estado_cartao) { const u = {}; for (const l of por.estado_cartao) u[l.chave] = l; por.estado_cartao = Object.values(u); }
      for (const [t, linhas] of Object.entries(por)) {
        const upsert = t === "estado_cartao";
        await rest(t + (upsert ? "?on_conflict=user_id,chave" : ""), { method: "POST", body: linhas, headers: { Prefer: (upsert ? "resolution=merge-duplicates," : "") + "return=minimal" } });
        // Retira apenas os eventos já confirmados, preservando o que chegou durante o envio.
        const confirmados=new Set(lote.filter(it=>it.t===t));
        st.fila=st.fila.filter(it=>!confirmados.has(it));
        salvar();
      }
      st.sync = new Date().toISOString(); salvar();
      if (st.fila.length) setTimeout(enviar, 500);
    } catch (_) { /* sem internet ou sessão vencida: tenta de novo depois */ }
    enviando = false; nuvemStatus();
  }
  // Primeira vez neste aparelho: manda o calendário e o placar que já existiam; depois traz o que houver no banco.
  async function semearNuvem() {
    if (!st.semeado) {
      for (const k of Object.keys(st.c)) nuvemEstado(k);
      // Respostas já na fila não entram de novo na migração do placar.
      const naFila = {};
      for (const it of st.fila || []) if (it.t === "respostas" && !it.l.repeticao) {
        const n = naFila[it.l.chave] || (naFila[it.l.chave] = { ok: 0, er: 0 }); it.l.resultado === "lembrei" ? n.ok++ : n.er++;
      }
      for (const [k, e0] of Object.entries(st.e || {})) {
        const f = naFila[k] || { ok: 0, er: 0 }, e = { ...e0, ok: Math.max(0, (e0.ok || 0) - f.ok), er: Math.max(0, (e0.er || 0) - f.er) };
        const em = (e.u || HOJE()) + "T12:00:00Z";
        for (let i = 0; i < (e.ok || 0); i++) enfileirar("respostas", { chave: k, resultado: "lembrei", contexto: "revisao", em, dispositivo: "migração" });
        for (let i = 0; i < (e.er || 0); i++) enfileirar("respostas", { chave: k, resultado: "errei", contexto: "revisao", em, dispositivo: "migração" });
      }
      for (const [k, r] of Object.entries(st.rep || {})) enfileirar("reportes", { chave: k, motivo: r.m, pergunta: r.q, resposta: r.a });
      st.semeado = auth.uid; salvar();
    }
    try {
      const [remoto,pendentes] = await Promise.all([
        rest("estado_cartao?select=chave,base,etapa,ultima,ok,er"),
        rest("reportes?select=chave,pergunta,motivo,em&resolvido_em=is.null").catch(()=>[])
      ]);
      let novos = 0;
      for(const rep of pendentes||[]){
        const k=chaveAtual(rep.chave), y=achar(k);
        if(!y || st.rep[k] || y.c.q!==rep.pergunta || st.desfeitos?.[k]===rep.em)continue;
        st.rep[k]={q:y.c.q,a:y.c.a,d:rep.em.slice(0,10),m:rep.motivo,disc:y.b.discNome,tema:curto(y.b.topico),em:rep.em};
        novos++;
      }
      const recentes = new Map();
      for (const x of remoto || []) {
        const k = chaveAtual(x.chave), anterior = recentes.get(k);
        // Para a mesma data prefere a chave atual, independente da ordem da API.
        if (!anterior || (x.ultima || "") > (anterior.ultima || "") ||
            (x.ultima === anterior.ultima && x.chave === k)) recentes.set(k, x);
      }
      for (const [k, x] of recentes) {
        const local = st.c[k];
        if (!local || (x.ultima && (!local.u || x.ultima > local.u))) {
          st.c[k] = { b: x.base, x: x.etapa, u: x.ultima, ok: x.ok, er: x.er };
          if (!st.e[k]) st.e[k] = { ok: x.ok, er: x.er, u: x.ultima };
          novos++;
        }
      }
      if (novos) { salvar(); if (!Object.keys(runs).length && !focoPrep && !modal.open) { lista(); treinoInicio(); } }
    } catch (_) {}
    enviar(); diagnostico(); progressoNuvem(); sincronizarTempo(true);
  }
  // Diagnóstico por tópico calculado no banco (questões da planilha + cartões + caderno).
  async function diagnostico() {
    try {
      const linhas = await rest("diagnostico_topico?select=sigla,numero,disciplina,topico,q_acertos,q_erros");
      const t = {};
      for (const l of linhas || []) if (l.numero) { const n = (l.q_acertos || 0) + (l.q_erros || 0); t[`${l.sigla}|${l.numero}`] = { n, ac: l.q_acertos || 0, nome: l.topico, sigla: l.sigla, disciplina: l.disciplina }; }
      st.diag = { em: new Date().toISOString(), t }; salvar();
      if (!runs["fc-body"] && !focoPrep) { focoRender(); painel(); }
    } catch (_) {}
  }
  function nuvemStatus() {
    const el = $("nv-sum"); if (!el) return;
    const pend = (st.fila || []).length;
    el.textContent = !auth ? "desconectado" : pend ? `${pend} para enviar` : st.sync ? "sincronizado" : "conectado";
    const info = $("nv-info");
    if (info && auth) info.textContent = `Conectado como ${auth.email || "você"}. ${pend ? pend + " registros esperando internet." : "Tudo enviado"}${st.sync ? " · último envio " + new Date(st.sync).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}.`;
  }
  function nuvemRender() {
    let h;
    if (auth) h = `<p class="note" id="nv-info"></p><div class="btns"><button class="btn" id="nv-sync" type="button">Enviar agora</button><button class="btn" id="nv-sair" type="button">Sair</button></div>`;
    else h = `<p class="note">Entre para guardar seu progresso no banco, usar em outro aparelho e alimentar o diagnóstico. Sem login, o app continua funcionando só neste aparelho.</p>
      <form id="nv-form" class="nv-form" autocomplete="on"><label>E-mail<input id="nv-email" type="email" autocomplete="username" required></label>
      <label>Senha<input id="nv-senha" type="password" autocomplete="current-password" minlength="6" required></label>
      <p class="erro" id="nv-erro"></p><div class="btns"><button class="btn primary" type="submit">Entrar</button><button class="btn" id="nv-criar" type="button">Criar conta</button></div></form>`;
    $("nv-body").innerHTML = h;
    if (auth) {
      $("nv-sync").onclick = () => { enviar(); };
      $("nv-sair").onclick = async () => { try { await fetch(SB + "/auth/v1/logout", { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + auth.access } }); } catch (_) {} guardarAuth(null); nuvemRender(); };
    } else {
      const msg = m => { $("nv-erro").textContent = m; };
      const dados = () => ({ email: $("nv-email").value.trim(), password: $("nv-senha").value });
      $("nv-form").onsubmit = async ev => {
        ev.preventDefault(); msg("Entrando…");
        try { const j = await authReq("token?grant_type=password", dados()); guardarAuth(sessao(j)); nuvemRender(); semearNuvem(); }
        catch (e) { msg(e.message); }
      };
      $("nv-criar").onclick = async () => {
        if (!$("nv-form").reportValidity()) return;
        msg("Criando…");
        try {
          const j = await authReq("signup?redirect_to=" + encodeURIComponent(SITE), dados());
          if (j.access_token) { guardarAuth(sessao(j)); nuvemRender(); semearNuvem(); }
          else msg("Conta criada. Abra o e-mail de confirmação que o Supabase mandou, confirme e depois volte aqui e toque em Entrar.");
        } catch (e) { msg(e.message); }
      };
    }
    nuvemStatus();
  }
  window.addEventListener("online", () => enviar());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) enviar(); });

  // ---------- Backup ----------
  // Reconquista. Todas as associações usam chaves reais do baralho deste concurso.
  const ic = n => `<svg class="vicon" aria-hidden="true"><use href="icons/icons.svg#${n}"/></svg>`;
  const ico = (n,cor="info") => `<span class="vbox" style="color:var(--${cor})">${ic(n)}</span>`;
  const modal = $("teste");
  const idCard = y => y.b.id+"|"+y.c.k;
  // Alternativas produzidas para cartões específicos. Não há distratores automáticos.
  // A pergunta e a resposta precisam continuar compatíveis após uma reescrita.
  const alternativas = {
    "m1|f5d6a5e6":[2,["porque / por que / por quê / porquê","por quê / porque / por que / porquê","por que / por quê / porque / porquê","porquê / por quê / porque / por que","por que / porque / porquê / por quê"]],
    "m1|1f7aae68":[1,["Ambos são oxítonos.","São paroxítonos. A terminação -n recebe acento, mas -ens não.","O plural passa a ser proparoxítono.","Hifens perdeu o acento por conter ditongo aberto.","O singular é um monossílabo tônico."]],
    "m1|8c066e03":[3,["Porque são paroxítonas.","Toda oxítona recebe acento gráfico.","As quatro são proparoxítonas.","São oxítonas terminadas em -a e -em. A terminação -u não segue essa regra.","A regra depende do número de sílabas."]],
    "m1|d3881151":[0,["Não. As formas são leem e voo.","Sim. Ambas mantêm o acento.","Apenas lêem está correta.","Apenas vôo está correta.","As grafias são facultativas."]],
    "m1|c40a4339":[4,["Só verbos perdem o acento.","Todo ditongo aberto recebe acento.","A regra depende de haver plural.","Ideia tem hiato tônico.","O ditongo aberto é tônico em oxítonas nos dois primeiros casos. Nas paroxítonas dos dois últimos, perdeu o acento."]],
    "m17|b33f945c":[2,["Só a primeira.","Só a segunda.","Só a terceira.","A primeira e a segunda.","Todas."]],
    "m17|71442dd1":[3,["Sim, porque há um sinal de igualdade.","Sim, é sempre verdadeira.","Sim, é sempre falsa.","Não. O valor lógico depende da variável livre.","Não. É uma ordem."]],
    "m30|4dac6540":[1,["Só o subentendido.","O pressuposto.","Nenhum dos dois.","Ambos dependem unicamente do contexto externo.","Apenas o tema do texto."]],
    "m36|f92e8649":[0,["Upload.","Download.","Ambos, obrigatoriamente.","Nenhum, pois o acesso ocorre no navegador.","Download, se o arquivo for um PDF."]],
    "m37|46820fff":[2,["SaaS.","PaaS.","IaaS.","Os três dão o mesmo controle.","Depende apenas da largura de banda."]]
  };
  function opcoes(y) {
    if (Array.isArray(y.c.opcoes) && y.c.opcoes.length===5 && Number.isInteger(y.c.correta)
        && y.c.correta>=0 && y.c.correta<5) return [y.c.correta,y.c.opcoes];
    const a=alternativas[idCard(y)];
    if (a && assinaturas[idCard(y)] === y.c.q+"\n"+y.c.a) return a;
    const m=/^(certo|errado)\b/i.exec(y.c.a.trim());
    return m ? [m[1].toLowerCase()==="certo"?0:1,["Certo","Errado"]] : null;
  }
  const assinaturas = {"m1|f5d6a5e6": "Complete: \"Não sei ___ ele faltou.\" / \"Ele faltou ___?\" / \"Faltou ___ estava doente.\" / \"Ninguém sabe o ___.\"\npor que / por quê / porque / porquê.", "m1|1f7aae68": "Por que \"hífen\" tem acento, mas \"hifens\" não?\n\"Hífen\" é paroxítona terminada em -n, que se acentua. \"Hifens\" termina em -ens, e paroxítona em -ens não leva acento.", "m1|8c066e03": "Por que \"sofá\" e \"também\" levam acento, mas \"caju\" e \"tatu\" não?\nOxítonas só levam acento quando terminam em a(s), e(s), o(s), em e ens.", "m1|d3881151": "\"Eles lêem\" e \"o vôo\": a grafia está correta pelo Acordo Ortográfico?\nNão. O certo é \"leem\" e \"voo\": os hiatos eem e oo não se acentuam.", "m1|c40a4339": "Por que \"herói\" e \"papéis\" têm acento, mas \"heroico\" e \"ideia\" não?\nO ditongo aberto éi e ói só leva acento em oxítonas e monossílabos. Em paroxítonas, não.", "m17|b33f945c": "\"Feche a porta!\", \"Que horas são?\" e \"Brasília é a capital do Brasil.\": qual delas é proposição?\nSó \"Brasília é a capital do Brasil\".", "m17|71442dd1": "\"x + 9 = 10\" é uma proposição?\nNão. É uma sentença aberta: o valor depende da variável x.", "m30|4dac6540": "Pressuposto ou subentendido: qual está marcado nas palavras do texto?\nO pressuposto. O subentendido é uma insinuação que não está nas palavras e depende do contexto.", "m36|f92e8649": "Você anexa um arquivo do seu PC a um e-mail no Gmail. Isso é download ou upload?\nUpload: os dados saem do seu computador para a internet.", "m37|46820fff": "Qual modelo de nuvem dá mais autonomia ao cliente: IaaS, PaaS ou SaaS?\nIaaS. O cliente gerencia o sistema operacional, os dados e as aplicações."};
  const memo=()=>st.memoria ||= {resultados:[], pausas:{}};
  function catalogo(){
    const t=HOJE(), itens=Object.values(temas()).filter(x=>x.disponivel);
    for(const x of itens){
      x.pool=x.cards.filter(y=>!suspenso(y.b,y.c));
      const data=x.pool.flatMap(y=>[y.b.data,st.e[idCard(y)]?.u,st.c[idCard(y)]?.u]).filter(Boolean).sort().pop();
      x.ultimo=data; x.passou=dias(data,t);
      x.r=memo().resultados.find(r=>r.k===x.k);
      x.p=memo().pausas[x.k];
      x.status=!x.r?0:x.r.prox<=t?2:x.r.falhas===0 && x.r.auto>=3?3:x.r.falhas*2>=x.r.a.length?1:2;
      x.faixa=x.p?0:x.r?.prox<=t?1:!x.r?2:3;
    }
    return itens.sort((a,b)=>a.faixa-b.faixa||(a.faixa===3?a.r.prox.localeCompare(b.r.prox):0)||b.passou-a.passou||(notaTema(a)??100)-(notaTema(b)??100));
  }
  const estados=["A avaliar","Retomar","Reforçar","Bom resultado"], tintas=["muted","no","gold","ok"];
  function grafico(xs){
    const n=xs.length,totais=estados.map((_,i)=>xs.filter(x=>x.status===i).length);
    let p=0;
    const arcos=totais.map((v,i)=>{
      if(!v)return "";
      const f=v*100/n,off=p; p+=f;
      return `<circle cx="64" cy="64" r="52" pathLength="100" stroke="var(--${tintas[i]})" stroke-opacity="${i?1:0.4}" stroke-width="10" fill="none" stroke-dasharray="${f-.45} 100" stroke-dashoffset="-${off}" transform="rotate(-90 64 64)"/>`;
    }).join("");
    return `<div class="chart"><div class="ring"><svg viewBox="0 0 128 128">${arcos}</svg><div><b>${n-totais[0]}/${n}</b><small>avaliados</small></div></div><div class="legenda">${[3,2,1,0].map(i=>`<div><i style="background:var(--${tintas[i]})"></i>${estados[i]}<b>${totais[i]}</b></div>`).join("")}</div></div>`;
  }
  // Missão do dia. O relógio mede estudo ativo, por dia, tema e aparelho.
  const modos = ["D+1", "Revisão espaçada", "Recuperação", "Manutenção", "Treino livre"];
  const cores = ["info", "gold", "no", "ok"];
  const simbolos = ["book-open","layers-3","rotate-ccw","shield-check"];
  const soma = ns => ns.reduce((a,b)=>a+b,0);
  const rel=Estudo.duracao;
  const tipos=["Flashcard","Certo ou errado","Múltipla escolha"];
  const segundos=ms=>(ms/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+" s";
  const hora=n=>new Date(n).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
  function sessoes(dia){
    const dias=dia?[plano().dias[dia]||{}]:Object.values(plano().dias);
    const unicas=new Map();
    for(const d of dias)for(const p of Object.values(d))for(const s of p.sessoes||[]){
      if(s.concurso===perfil.id&&typeof s.id==="string"&&Array.isArray(s.respostas)&&Array.isArray(s.ms))unicas.set(s.id,s);
    }
    return [...unicas.values()].sort((a,b)=>b.inicio-a.inicio);
  }
  function sessaoAtual(criar=false){
    const d=HOJE(), p=localDia(d);
    const lista=p.sessoes ||= [];
    let s=lista.at(-1);
    if(!s||s.fim||s.concurso!==perfil.id){
      if(!criar)return null;
      s=Estudo.nova(perfil.id,d,Date.now(),crypto.randomUUID(),modos.length);
      lista.push(s);pendente(d);
    }
    return s;
  }
  function resposta(item,a,incerto,objetiva){
    if(!clock)return;
    tick();if(!clock||clock.respondida)return;
    const z=clock;
    z.respondida=true;
    const r={cartao:idCard(item),tema:temaChave(item.b),modo:z.i,em:Date.now(),
      resultado:a,duvida:!!incerto,rep:!!item.rep,ms:Math.round(z.pensando),
      tipo:objetiva?(opcoes(item)?.[1].length===2?1:2):0};
    sessaoAtual(true).respostas.push(r);
    if(!r.rep)localDia(z.dia).vistos[r.cartao]=z.i;
    pendente(z.dia);salvar();
    return r;
  }
  function mediaFormato(res){
    return [...res.formatos].map(([tipo,x])=>`<div class="m-rank"><span>${tipos[tipo]} · ${x.n}</span><b>${segundos(x.ms/x.n)}</b></div>`).join("");
  }
  function relatorio(s){
    const a=Estudo.consolidar([s]),n=a.respostas.length,T=temas();
    const atencao=a.atencao.slice(0,5).map(([k,v])=>`<li>${esc(T[k]?.nome||k)} · ${plural(v.erros,"erro","erros")}, ${plural(v.duvidas,"dúvida","dúvidas")}</li>`).join("");
    const foco=a.atencao[0];
    const dica=foco?(foco[1].erros>=2?"Retome a teoria de ":"Revise os cartões de ")+esc(T[foco[0]]?.nome||foco[0])+".":"";
    const itens=s.respostas.map((r,j)=>{
      const y=achar(chaveAtual(r.cartao));
      const status=r.rep?"Repetição":r.resultado==="du"?"Dúvida":r.resultado==="no"?"Erro":r.duvida?"Acerto com dúvida":"Acerto";
      return `<div class="m-rank"><span>${j+1}. ${esc(y?.c.q||r.cartao)}<small>${tipos[r.tipo]} · ${status}</small></span><b>${segundos(r.ms)}</b></div>`;
    }).join("");
    abrirJanela("Relatório da sessão",`<p class="note">${br(s.dia)} · ${hora(s.inicio)} – ${s.fim?hora(s.fim):"agora"}</p>
      <div class="m-stats"><div><small>Tempo ativo</small><b>${rel(soma(s.ms))}</b></div><div><small>Respostas</small><b>${n}</b></div><div><small>Acertos</small><b>${n?Math.round(a.acertos*100/n)+"%":"—"}</b></div></div>
      <p>${plural(a.acertos,"acerto","acertos")} (${a.incertos} com dúvida) · ${plural(a.erros,"erro","erros")} · ${a.semResposta} sem resposta segura</p>
      <div class="vpanel">${modos.map((nome,i)=>`<div class="m-rank"><span>${nome} · ${a.respostas.filter(r=>r.modo===i).length}</span><b>${rel(s.ms[i])}</b></div>`).join("")}</div>
      ${atencao?`<h3>Reforce estes assuntos</h3><ul>${atencao}</ul><p>${dica}</p>`:""}
      ${itens?`<h3>Tempo médio de resposta</h3>${mediaFormato(a)}<details><summary>Tempo por questão</summary>${itens}</details>`:""}
      <p class="note">O tempo ativo inclui a leitura das explicações. Cada resposta é cronometrada até confirmar ou revelar o gabarito. Repetições ficam fora da nota e da média.</p>
      <button class="vbtn" id="fechar-resumo">Concluir</button>`);
    $("fechar-resumo").onclick=()=>modal.close();
  }
  function encerrar(){
    pararTempo();
    const s=sessaoAtual();if(!s)return;
    s.fim=Date.now();pendente();salvar();
    for(const alvo of Object.keys(runs))delete runs[alvo];
    focoPrep=false;foco(null);aba("hoje");lista();treinoInicio();sincronizarTempo();
    relatorio(s);
  }
  function historicoSessoes(){
    const todas=sessoes(),recentes=todas.filter(s=>s.dia>=mais(HOJE(),-29));
    const a=Estudo.consolidar(recentes), div=$("historico");
    const vista=todas.slice(0,60);
    div.innerHTML=`<div class="vlinha"><h2 class="vtitle">Sessões de estudo</h2>${sessaoAtual()?'<button class="vlink" id="enc-evol">Encerrar sessão</button>':""}</div>
      <div class="vpanel">${vista.map((s,j)=>`<button class="vrow" data-sessao="${j}"><span>${br(s.dia)} · ${hora(s.inicio)}<small>${s.fim?"Concluída":s.dia===HOJE()?"Em andamento":"Interrompida"} · ${plural(s.respostas.filter(x=>!x.rep).length,"resposta","respostas")}</small></span><strong>${rel(soma(s.ms))}</strong></button>`).join("")||'<p class="note">As sessões aparecerão aqui quando você começar.</p>'}</div>
      ${a.respostas.length?`<h3>Tempo médio por formato · 30 dias</h3>${mediaFormato(a)}`:""}`;
    div.querySelectorAll("[data-sessao]").forEach(b=>b.onclick=()=>relatorio(vista[+b.dataset.sessao]));
    const fim=div.querySelector("#enc-evol");if(fim)fim.onclick=encerrar;
  }
  const plano = () => st.missao ||= {dias:{}, flags:{},inicio:mais(HOJE(),-1)};
  const fraco = k => !!plano().flags[k]?.valor;
  const aparelho = () => plano().id ||= crypto.randomUUID();
  const localDia = d => (plano().dias[d] ||= {})[aparelho()] ||= {ms:[0,0,0,0,0],temas:{},vistos:{},rev:0};
  function tempos(d) {
    const ms=[0,0,0,0,0], temas={}, vistos={};
    for(const parte of Object.values(plano().dias[d]||{})){
      parte.ms.forEach((v,i)=>ms[i]+=v);
      for(const [k,v] of Object.entries(parte.temas))temas[k]=(temas[k]||0)+v;
      Object.assign(vistos,parte.vistos);
    }
    return {ms,temas,vistos,total:soma(ms)};
  }
  function marcarFraco(k) {
    plano().flags[k]={valor:!fraco(k),em:Date.now()};
    pendente(); salvar();
  }
  // Cada dispositivo substitui apenas o próprio resumo. O histórico remoto nunca é somado duas vezes.
  function pendente(d=HOJE()){
    const p=localDia(d);
    p.rev=Math.max(Date.now(),p.rev+1);
    p.pendente=true;
  }
  let sincronizando=false, falhaTempo=false, reenvio=false;
  async function sincronizarTempo(ler=false){
    if(!auth||!D||!navigator.onLine)return;
    if(sincronizando){reenvio=true;return;}
    const uid=auth.uid,m=plano();
    if(m.dono && m.dono!==uid)return;
    m.dono=uid;
    sincronizando=true;
    try{
      const linhas=[];
      for(const [dia,partes] of Object.entries(m.dias)){
        const p=partes[aparelho()];
        if(!p?.pendente)continue;
        const {ms,temas,vistos,rev,sessoes=[]}=p;
        linhas.push({user_id:uid,dia,aparelho:aparelho(),dados:{ms,temas,vistos,rev,sessoes,flags:m.flags,inicio:m.inicio}});
      }
      if(linhas.length){
        await rest("missao_diaria?on_conflict=user_id,dia,aparelho",{method:"POST",body:linhas,headers:{Prefer:"resolution=merge-duplicates,return=minimal"}});
        for(const l of linhas)if(localDia(l.dia).rev===l.dados.rev)localDia(l.dia).pendente=false;
      }
      if(ler){
        const registros=await rest("missao_diaria?select=dia,aparelho,dados&order=dia.desc&limit=1000");
        if(auth?.uid!==uid)return;
        for(const {dia,aparelho:id,dados:p} of registros||[]){
          if(!p||!Array.isArray(p.ms)||p.ms.length!==5||!p.ms.every(v=>Number.isFinite(v)&&v>=0)||!p.temas||!p.vistos)continue;
          if(p.inicio && p.inicio<m.inicio)m.inicio=p.inicio;
          const partes=m.dias[dia] ||= {};
          if(!partes[id]||partes[id].rev<p.rev)partes[id]={ms:p.ms,temas:p.temas,vistos:p.vistos,rev:p.rev,sessoes:Array.isArray(p.sessoes)?p.sessoes:[]};
          for(const [k,f] of Object.entries(p.flags||{}))if(f.em>(m.flags[k]?.em||0))m.flags[k]=f;
        }
      }
      falhaTempo=false;salvar();
    }catch(_){falhaTempo=true;}
    finally{sincronizando=false;if(reenvio){reenvio=false;setTimeout(()=>sincronizarTempo(true),200);}}
    if(ler&&!document.body.dataset.modo&&!modal.open)painel();
    else if(document.body.dataset.aba==="evolucao")evoluir();
  }
  window.addEventListener("online",()=>sincronizarTempo(true));
  // Plano de uma disciplina por vez: no máximo TETO cartões por dia, divididos entre a disciplina da vez,
  // as já fechadas (rodízio, a mais fraca primeiro) e os erros recentes das que ainda não chegaram.
  // O resto das que não chegaram fica pausado, sem aparecer como atraso. O calendário de cada cartão não muda.
  const TETO=30, COTA={vez:15,fechadas:10,erros:5}, ERRO_RECENTE=14;
  function planoDia(t){
    if(t<SEQ_INICIO)return null;
    const p=t>=RETA?SEQ.length:posicao(t).p;
    return {p,vez:SEQ[p]?.[0]||null,fechadas:new Set(SEQ.slice(0,p).map(x=>x[0]))};
  }
  function repartir(filas,hist,t,T){
    const pl=planoDia(t);
    if(!pl)return null;
    const grupo=b=>b.disc===pl.vez?"vez":!pl.vez||pl.fechadas.has(b.disc)||b.data>=SEQ_INICIO?"fechadas":"erros";
    const cota=pl.vez?{...COTA}:{vez:0,fechadas:TETO,erros:0};
    let feitos=0;
    for(const [id,i] of Object.entries(hist.vistos)){
      if(i>3)continue;
      feitos++;const y=achar(chaveAtual(id));if(y)cota[grupo(y.b)]--;
    }
    // Primeiro o que venceu; depois assuntos fracos e manutenção, sem repetir o que foi visto há menos de três dias.
    const g={vez:[],fechadas:[],erros:[]};
    filas.forEach((f,i)=>f.forEach((y,o)=>{
      const vencido=y.v<=t||y.recente, k=grupo(y.b);
      if(k==="erros"?!y.recente:!vencido&&y.idade<3)return;
      g[k].push({y,i,o,vencido,r:vencido?[0,2,1,2][i]:3+(i===3?1:0)});
    }));
    for(const k in g)g[k].sort((a,b)=>a.r-b.r||(a.vencido?a.o-b.o:b.y.idade-a.y.idade));
    const notas={};
    for(const x of Object.values(T)){const n=notaTema(x);if(n!=null)(notas[x.disc]||=[]).push(n);}
    const media=d=>notas[d]?soma(notas[d])/notas[d].length:100;
    const por=new Map();
    for(const z of g.fechadas){const d=z.y.b.disc;por.has(d)?por.get(d).push(z):por.set(d,[z]);}
    const ds=[...por].sort((a,b)=>media(a[0])-media(b[0])).map(x=>x[1]), roda=[];
    for(let k=0;ds.some(l=>k<l.length);k++)for(const l of ds)if(l[k])roda.push(l[k]);
    g.fechadas=roda.filter(z=>z.vencido).concat(roda.filter(z=>!z.vencido));
    const usar=new Set();let resta=Math.max(0,TETO-feitos);
    for(const k of ["vez","fechadas","erros"])for(const z of g[k].slice(0,Math.max(0,Math.min(cota[k],resta)))){usar.add(z.y);resta--;}
    // Vaga que sobrou só recebe cartão vencido.
    for(const k of ["vez","fechadas"])for(const z of g[k])if(resta>0&&z.vencido&&!usar.has(z.y)){usar.add(z.y);resta--;}
    const daVez=y=>y.b.disc===pl.vez;
    // A disciplina da vez vem primeiro em cada etapa.
    filas.forEach((f,i)=>{const u=f.filter(y=>usar.has(y));filas[i]=u.filter(daVez).concat(u.filter(y=>!daVez(y)));});
    return {...pl,feitos,total:feitos+usar.size};
  }
  function trocarVez(){
    const atual=posicao(HOJE()).p;
    abrirJanela("Disciplina da vez",`<p class="note">O app segue os registros da planilha. Troque aqui se a planilha ainda não foi atualizada ou se você mudou a ordem.</p>
      <div class="vpanel">${SEQ.map(([c],i)=>`<button class="vrow" data-vez="${c}" ${i===atual?'aria-current="true"':""}><span>${esc(MATERIAS[c][0])}<small>${i<atual?"Fechada: entra na manutenção":i===atual?"Da vez":"Ainda não chegou: cartões pausados"}</small></span></button>`).join("")}</div>`);
    modal.querySelectorAll("[data-vez]").forEach(b=>b.onclick=()=>{
      plano().flags["@vez"]={valor:b.dataset.vez,em:Date.now()};
      pendente();salvar();modal.close();lista();sincronizarTempo();
    });
  }
  // As filas são exclusivas. O primeiro contato pendente continua em D+1 mesmo após uma falta.
  function agenda(t=HOJE()){
    const duvidas=Estudo.pendencias(sessoes(),chaveAtual);
    const filas=[[],[],[],[]], hist=tempos(t), T=temas(), ontem=mais(t,-1);
    for(const b of D.blocos){
      if(b.data>=t)continue;
      const k=temaChave(b),x=T[k],nota=notaTema(x);
      for(const c of b.cards){
        const y={b,c},id=idCard(y),e=st.e[id],s=est(b,c),v=vence(s);
        if(suspenso(b,c)||hist.vistos[id]!=null||s.u===t||e?.u===t)continue;
        const idade=dias(e?.u||s.u||b.data,t);
        const incerta=duvidas.get(id)?.dia<t;
        const erro=s.b!==b.data&&s.er>0;
        let i;
        if(incerta)i=2;
        else if(!s.u&&!s.x&&v<=t&&b.data>=(plano().inicio||ontem))i=0;
        else if(erro&&s.x<s.L.length&&v>t)continue;
        else if((erro&&v<=t)||fraco(k)||critico(x)||e?.er>e?.ok)i=2;
        else if(v<=t)i=1;
        else if(idade>=7&&(e?.ok||s.ok||s.x>=2))i=3;
        else continue;
        filas[i].push({...y,v,idade,ontem:b.data===ontem,nota:nota??100,recente:(incerta||erro)&&idade<=14,prioridade:(incerta?12:0)+(erro&&v<=t?8:0)+(fraco(k)?4:0)+Math.min(3,e?.er||0)});
      }
    }
    filas[0].sort((a,b)=>b.ontem-a.ontem||a.v.localeCompare(b.v));
    filas[1].sort((a,b)=>a.v.localeCompare(b.v));
    filas[2].sort((a,b)=>b.prioridade-a.prioridade||a.nota-b.nota||b.idade-a.idade);
    filas[3].sort((a,b)=>b.idade-a.idade);
    const dia=repartir(filas,hist,t,T);
    const vezIdx=dia?.vez?filas.findIndex(f=>f[0]?.b.disc===dia.vez):-1;
    return {filas,hist,dia,prox:vezIdx>=0?vezIdx:filas.findIndex(f=>f.length)};
  }
  function iniciarMissao(i){
    const a=agenda();
    if(i==null)i=a.prox;
    const fila=a.filas[i];
    if(!fila?.length)return lista();
    const tema=temaChave(fila[0].b);
    let itens=fila.filter(y=>temaChave(y.b)===tema).slice(0,LOTE);
    // Com o teto diário sobram poucos cartões por assunto: o lote completa com os seguintes da mesma etapa.
    if(a.dia)itens=itens.concat(fila.filter(y=>!itens.includes(y)).slice(0,LOTE-itens.length));
    runs["rv-body"]={alvo:"rv-body",modo:"rev",missao:i,itens,k:0,ok:0,er:0,du:0,aberto:false,titulo:modos[i]};
    passo("rv-body",true);
  }
  let clock=null;
  function pararTempo(){
    if(!clock)return;
    tick();clock=null;salvar();sincronizarTempo();
  }
  function tick(){
    if(!clock)return;
    const z=clock,agora=performance.now(),delta=agora-z.ultimo;
    z.ultimo=agora;
    if(z.dia!==HOJE()){
      clock=null;salvar();
      if(modal.open)modal.close();
      for(const k of Object.keys(runs))delete runs[k];
      focoPrep=false;foco(null);aba("hoje");lista();return;
    }
    if(!z.pausa&&agora-z.ativo>=90000){z.pausa="Inatividade";salvar();sincronizarTempo();}
    if(!z.pausa&&delta>0&&delta<4000){
      const p=localDia(z.dia);
      sessaoAtual(true).ms[z.i]+=delta;
      if(!z.revelada&&!z.respondida)z.pensando+=delta;
      p.ms[z.i]+=delta;p.temas[z.k]=(p.temas[z.k]||0)+delta;pendente(z.dia);
      if(agora-z.salvo>5000){salvar();z.salvo=agora;}
    }
    const el=$("m-clock");if(!el)return;
    const n=tempos(z.dia).ms[z.i];
    el.textContent=rel(n);
    $("m-status").textContent=z.pausa||modos[z.i];
    const parcial=$("questao-tempo");
    if(parcial)parcial.textContent="Questão · "+rel(z.pensando);
    $("m-pause").textContent=z.pausa?"Retomar":"Pausar";
    $("m-pause").setAttribute("aria-pressed",String(!!z.pausa));
  }
  function pausa(motivo){
    if(!clock)return;
    tick();if(!clock)return;
    clock.pausa=motivo;clock.ativo=clock.ultimo=performance.now();tick();salvar();sincronizarTempo();
  }
  function cronometro(box,i,b,tokenItem){
    const k=temaChave(b),agora=performance.now();
    tick();
    if(!clock||clock.item!==tokenItem){
      sessaoAtual(true);
      clock={i,k,dia:HOJE(),ultimo:agora,ativo:agora,salvo:agora,pausa:null,item:tokenItem,pensando:0};
    }
    box.insertAdjacentHTML("afterbegin",`<div class="m-time"><span id="m-status"></span><b id="m-clock"></b><button id="m-pause" class="vlink">Pausar</button></div>
      <div class="op-session"><span id="questao-tempo"></span><button class="m-flag vlink" id="m-flag"></button></div>`);
    box.insertAdjacentHTML("beforeend",'<button id="fim-sessao" class="vlink">Encerrar sessão</button>');
    $("fim-sessao").onclick=encerrar;
    $("m-pause").onclick=()=>pausa(clock?.pausa?null:"Em pausa");
    const flag=()=>{$("m-flag").innerHTML=ic("flag")+(fraco(k)?"Assunto priorizado":"Priorizar assunto");$("m-flag").setAttribute("aria-pressed",String(fraco(k)));};
    $("m-flag").onclick=()=>{marcarFraco(k);flag();};flag();tick();
  }
  setInterval(tick,500);
  setInterval(()=>{if(clock&&!clock.pausa)sincronizarTempo();},30000);
  for(const tipo of ["pointerdown","keydown","wheel","pointermove"])document.addEventListener(tipo,()=>{
    if(clock)clock.ativo=performance.now();
  },{passive:true,capture:true});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden&&clock&&!clock.pausa)pausa("Em pausa");
    if(!document.hidden&&!clock&&auth&&D)sincronizarTempo(true);
  });
  window.addEventListener("pagehide",()=>{if(clock)pausa("Em pausa");});
  function mapaDominio(){
    const xs=Object.values(temas()).filter(x=>x.disponivel),hoje=HOJE();
    const duvidas=Estudo.pendencias(sessoes(),chaveAtual);
    for(const x of xs){
      x.ultima=x.cards.map(y=>st.e[idCard(y)]?.u||st.c[idCard(y)]?.u).filter(Boolean).sort().pop();
      x.incertos=x.cards.filter(y=>duvidas.has(idCard(y))).length;
      x.nota=notaTema(x);
      x.nivel=Estudo.nivel(x.nota);
    }
    abrirJanela("Mapa de domínio",`<p class="note">A nota usa o menor aproveitamento entre cartões (5 ou mais respostas) e questões da planilha (10 ou mais). Erros, dúvidas e tempo sem revisar orientam o reforço.</p>
      <input class="m-busca" type="search" placeholder="Buscar assunto ou disciplina" aria-label="Buscar assunto" id="m-search">
      <select id="m-filtro" aria-label="Filtrar assuntos"><option>Todos</option><option>Prioritários</option><option>Com dúvida</option><option>Crítico</option><option>Fraco</option><option>Regular</option><option>Bom</option><option>Em diagnóstico</option></select><div id="m-results"></div>`);
    const norm=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    function desenhar(){
      const q=norm($("m-search").value),f=$("m-filtro").value;
      $("m-results").innerHTML=xs.filter(x=>norm(x.discNome+" "+x.nome).includes(q)&&(!f||f==="Todos"||f===x.nivel||f==="Prioritários"&&fraco(x.k)||f==="Com dúvida"&&x.incertos))
       .sort((a,b)=>Number(fraco(b.k))-Number(fraco(a.k))||(a.nota??101)-(b.nota??101)||b.er-a.er||String(a.ultima||"").localeCompare(b.ultima||""))
       .map(x=>`<div class="mapitem"><button class="vrow" data-priorizar="${esc(x.k)}" aria-pressed="${fraco(x.k)}">${ico("flag",fraco(x.k)?"gold":"muted")}<span>${esc(x.nome)}
       <small>${esc(x.discNome)} · ${x.nivel} · ${x.n} respostas</small>
       <small>${x.ultima?dias(x.ultima,hoje)===0?"Hoje":"Há "+plural(dias(x.ultima,hoje),"dia","dias"):"Ainda sem revisão"} · ${x.er} erros · ${x.incertos} acertos com dúvida</small>
       <small>${fraco(x.k)?"Remover prioridade":"Priorizar assunto"}</small></span><strong>${x.nota==null?"—":percentual(x.nota)+"%"}</strong></button>
       <button class="vlink" data-revisar="${esc(x.k)}">Revisar agora ${ic("arrow-right")}</button></div>`).join("")||'<p class="note">Nenhum assunto encontrado.</p>';
      $("m-results").querySelectorAll("[data-priorizar]").forEach(b=>b.onclick=()=>{marcarFraco(b.dataset.priorizar);desenhar();sincronizarTempo();});
      $("m-results").querySelectorAll("[data-revisar]").forEach(b=>b.onclick=()=>{
        const x=xs.find(x=>x.k===b.dataset.revisar);
        modal.close();treinarTema(x,x.cards.filter(y=>!suspenso(y.b,y.c)));
      });
    }
    $("m-search").oninput=desenhar;$("m-filtro").onchange=desenhar;desenhar();
  }
  function evoluir(){
    historicoSessoes();
    const t=HOJE(),dias30=Array.from({length:30},(_,j)=>mais(t,j-29)),totais=dias30.map(d=>tempos(d).total);
    const max=Math.max(1,...totais),T=temas(),por={},disc={};
    for(const d of dias30)for(const [k,v] of Object.entries(tempos(d).temas)){
      por[k]=(por[k]||0)+v;
      const nome=T[k]?.discNome||k.split("|")[0];disc[nome]=(disc[nome]||0)+v;
    }
    const ranking=(obj,nome)=>Object.keys(obj).sort((a,b)=>obj[b]-obj[a]).map(k=>`<div class="m-rank"><span>${esc(nome(k))}</span><b>${rel(obj[k])}</b></div>`).join("");
    $("m-evol").innerHTML=`<div class="vlinha"><h2 class="vtitle">Tempo de estudo</h2><span class="vmeta">h : min : seg</span></div>
      <div class="m-stats">${["Hoje","7 dias","30 dias"].map((s,j)=>`<div><small>${s}</small><b>${rel(soma(totais.slice(-[1,7,30][j])))}</b></div>`).join("")}</div>
      <div class="m-days">${totais.map((n,j)=>`<i title="${br(dias30[j])} · ${rel(n)}" style="--alt:${100*n/max}%"></i>`).join("")}</div>
      <div class="vlinha vmeta"><span>${br(dias30[0])}</span><span>${totais.filter(Boolean).length} dias ativos</span><span>Hoje</span></div>
      <details><summary>Hoje por modalidade</summary>${ranking(tempos(t).ms,k=>modos[k])}</details>
      <details><summary>Disciplinas · 30 dias</summary>${ranking(disc,k=>k)||"Sem sessões"}</details>
      <details><summary>Assuntos · 30 dias</summary>${ranking(por,k=>T[k]?.nome||k)||"Sem sessões"}</details>
      <p class="note">${falhaTempo?"Sincronização de tempo pendente.":!auth?"Tempo salvo neste aparelho. Entre na conta para sincronizar.":Object.values(plano().dias).some(partes=>Object.values(partes).some(p=>p.pendente))?"Tempo salvo no aparelho · envio pendente":"Tempo sincronizado"}</p>`;
  }
  function cabecalhoMissao(ag){
    const {filas,hist,prox,dia:cotaDia}=ag, atual=filas[prox]?.[0]?.b;
    const dia=HOJE(),base=st.h[dia]||{ok:0,er:0};
    const externas=sessoes(dia).filter(s=>!localDia(dia).sessoes?.includes(s));
    const remotas=Estudo.consolidar(externas);
    const histDia={ok:base.ok+remotas.acertos,er:base.er+remotas.erros+remotas.semResposta};
    const marcados=Object.values(hist.vistos);
    const respondidos=marcados.length, n=histDia.ok+histDia.er;
    const detalhes=["Conteúdo de ontem e pendências","Cartões programados","Erros e assuntos priorizados","Assuntos já estudados"];
    const acoes=filas.map((f,i)=>{
      const feitos=marcados.filter(x=>x===i).length,total=feitos+f.length;
      return `<button type="button" class="op-row" data-etapa="${i}" ${i===prox?'aria-current="step"':""} ${f.length?"":"disabled"}>
        <span class="op-n">0${i+1}</span><span class="op-title">${i===0?"Revisão D+1":modos[i]}<small>${f.length?detalhes[i]:"Em dia"}</small></span>
        <span class="op-progress"><i style="width:${total?100*feitos/total:0}%"></i></span>
        <span class="op-cards">${feitos} / ${total}</span><span class="op-time">${rel(hist.ms[i])}</span>${ic(f.length?"chevron-right":"check")}</button>`;
    }).join("");
    return `<section class="op-hero"><div class="op-kicker">Missão do dia</div>
      <h1>${atual?esc(atual.discNome):cotaDia?.feitos?"Meta de hoje cumprida":"Tudo em dia"}</h1>
      <p>${atual?esc(curto(atual.topico).split(";")[0])+' <span>· &nbsp;'+modos[prox]+'</span>':"Continue praticando no treino livre."}</p>
      <div class="op-action"><button id="m-start" class="vbtn">${ic("play")}${!atual?"Treino livre":hist.total?"Continuar revisão":"Iniciar revisão"}</button>
      <small>${atual?plural(filas[prox].length,"cartão pendente","cartões pendentes"):""}</small></div>
      <div class="op-badge" aria-hidden="true"><svg viewBox="-88 -105 176 212" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><g transform="translate(0 0) scale(1)"><path d="M0 -94Q36 -76 78 -76L75 7Q73 62 0 98Q-73 62 -75 7L-78 -76Q-36 -76 0 -94Z" stroke="#081521" stroke-width="11" fill="#0c1b2c" stroke-linejoin="round" stroke-linecap="round"/><path d="M0 -94Q36 -76 78 -76L75 7Q73 62 0 98Q-73 62 -75 7L-78 -76Q-36 -76 0 -94Z" stroke="#ffbd50" stroke-width="4" fill="none" stroke-linejoin="round" stroke-linecap="round"/><g transform="scale(.92)"><path d="M0 -94Q36 -76 78 -76L75 7Q73 62 0 98Q-73 62 -75 7L-78 -76Q-36 -76 0 -94Z" stroke="#d7a861" stroke-width="1.6" stroke-dasharray="2 3" fill="none"/></g><text x="0" y="-42" font-family="Barlow Condensed" font-weight="700" font-size="26" fill="#ffce7a" letter-spacing="3" text-anchor="middle">PMPE</text><path d="M-52 -32H52" stroke="#ac8d58" stroke-width="1.2" fill="none" stroke-linejoin="round" stroke-linecap="round"/><g transform="scale(-1 1)"><path d="M-6 63Q-61 39 -51 -14" stroke="#e0b672" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/><g transform="translate(-6.0 63.0) rotate(-66.0)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-17.41975308641975 57.30864197530863) rotate(-57.77777777777778)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-27.23456790123457 50.901234567901234) rotate(-49.55555555555556)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-35.44444444444445 43.777777777777786) rotate(-41.333333333333336)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-42.04938271604938 35.93827160493828) rotate(-33.111111111111114)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-47.04938271604939 27.382716049382715) rotate(-24.888888888888886)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-50.44444444444444 18.111111111111114) rotate(-16.66666666666667)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-52.23456790123457 8.123456790123456) rotate(-8.444444444444443)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-52.41975308641975 -2.5802469135802415) rotate(-0.22222222222222854)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g></g><g transform="scale(1 1)"><path d="M-6 63Q-61 39 -51 -14" stroke="#e0b672" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/><g transform="translate(-6.0 63.0) rotate(-66.0)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-17.41975308641975 57.30864197530863) rotate(-57.77777777777778)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-27.23456790123457 50.901234567901234) rotate(-49.55555555555556)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-35.44444444444445 43.777777777777786) rotate(-41.333333333333336)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-42.04938271604938 35.93827160493828) rotate(-33.111111111111114)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-47.04938271604939 27.382716049382715) rotate(-24.888888888888886)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-50.44444444444444 18.111111111111114) rotate(-16.66666666666667)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-52.23456790123457 8.123456790123456) rotate(-8.444444444444443)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g><g transform="translate(-52.41975308641975 -2.5802469135802415) rotate(-0.22222222222222854)"><path d="M0 0Q-10 -5 -8 -15Q-1 -11 0 0M0 -1Q9 -5 8 -14Q2 -11 0 -1" stroke="#e4b467" stroke-width="0.5" fill="#e4b467" stroke-linejoin="round" stroke-linecap="round"/></g></g><path d="M0.0 -31.0L7.0 -13.6L25.7 -12.3L11.3 -0.3L15.9 17.8L0.0 7.9L-15.9 17.8L-11.3 -0.3L-25.7 -12.3L-7.0 -13.6Z" stroke="#ffd17e" stroke-width="0.6" fill="#ffd17e" stroke-linejoin="round" stroke-linecap="round"/><path d="M-25 21l25 12 25 -12" stroke="#edb968" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M-25 33l25 12 25 -12" stroke="#edb968" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/><path d="M0.0 66.0L1.0 68.6L3.8 68.8L1.7 70.5L2.4 73.2L0.0 71.8L-2.4 73.2L-1.7 70.5L-3.8 68.8L-1.0 68.6Z" stroke="#ffbd50" stroke-width="0.6" fill="#ffbd50" stroke-linejoin="round" stroke-linecap="round"/></g></svg></div></section>
      <div class="op-metrics">
       <div><small>${ic("clock-3")}Tempo total</small><b>${rel(hist.total)}</b></div>
       <div><small>${ic("layers-3")}Cartões respondidos</small><b>${respondidos}</b></div>
       <div><small>${ic("target")}Acertos</small><b>${n?Math.round(100*histDia.ok/n)+"%":"—"}</b> <span>${histDia.ok} de ${n}</span></div>
      </div>
      ${cotaDia?`<p class="ed-prox" id="vez-dia">${cotaDia.vez?`Disciplina da vez: <b>${esc(MATERIAS[cotaDia.vez][0])}</b>`:"<b>Revisão geral</b>: todas as disciplinas"} · ${cotaDia.feitos} de ${plural(cotaDia.total,"cartão","cartões")} hoje${cotaDia.vez?' <button class="vlink" id="m-vez" style="display:inline-flex;min-height:0;padding:0 6px">Trocar</button>':""}</p>`:""}
      <div class="op-head"><h2>Revisões de hoje</h2><span>Cartões</span><span>Tempo registrado</span></div>
      ${acoes}
      <div class="op-tools"><button id="m-map" class="vlink">${ic("flag")} Priorizar assuntos</button>
      <button id="m-history" class="vlink">${ic("chart-column")} Meu tempo</button>
      ${sessaoAtual()?'<button class="vbtn" id="m-end">Encerrar sessão</button>':""}</div>`;
  }
  function ligarMissao(){
    $("m-start").onclick=()=>agenda().prox<0?aba("treino"):iniciarMissao();
    $("m-map").onclick=mapaDominio;
    const vez=$("rv-body").querySelector("#m-vez");if(vez)vez.onclick=trocarVez;
    $("m-history").onclick=()=>aba("evolucao");
    const end=$("rv-body").querySelector("#m-end");if(end)end.onclick=encerrar;
    document.querySelectorAll("[data-etapa]").forEach(el=>el.onclick=()=>iniciarMissao(+el.dataset.etapa));
    evoluir();
  }
  function painel(){
    if(!D || !st.dia || runs["rv-body"])return;
    const xs=catalogo(),x=xs[0],t=HOJE();
    const ult=[...Object.keys(st.h),...Object.values(st.c).map(s=>s.u).filter(Boolean)].sort().pop();
    if(!st.visita||st.visita!==t){
      st.leve=!!(st.visita||ult)&&dias(st.visita||ult,t)>=3;
      st.visita=t;salvar();
    }
    const ag=agenda();
    $("rv-body").innerHTML=cabecalhoMissao(ag)+`<details id="blocos" class="op-more"><summary>Blocos de hoje</summary>
      ${[...new Set(ag.filas[0].map(y=>y.b))].map((b,j)=>`<button class="vrow" data-bloco="${esc(b.id)}" ${j===0?'id="rv-go"':""}><span>${esc(curto(b.topico))}<small>${esc(b.discNome)}</small></span>${ic("chevron-right")}</button>`).join("")||'<p class="note">D+1 em dia.</p>'}</details>
      ${x?`<div class="op-tools"><button class="vlink" data-teste="${esc(x.k)}">${ic("brain")} ${x.p?"Continuar teste":"Testar memória"} · ${esc(x.nome)}</button><button class="vlink" id="escolher">Trocar assunto</button></div>`:""}`;
    ligarMissao();
    $("escolher")?.addEventListener("click",()=>abrirTemas());
    $("rv-body").querySelectorAll("[data-bloco]").forEach(el=>el.onclick=()=>{
      const b=B[el.dataset.bloco],cards=agenda().filas[0].filter(y=>y.b===b).map(y=>y.c);
      if(!cards.length)return lista();
      iniciar("rv-body","rev",b,cards);
    });
    $("mem-foco").innerHTML=`<div class="vpanel mapa">${grafico(xs)}<button class="vlink" id="todos-testes">Ver assuntos e correções</button></div>
      <p class="note">O mapa considera apenas os testes da Reconquista. Um resultado bom exige pelo menos três respostas corrigidas automaticamente e nenhuma falha. No vencimento, o assunto volta para reforço.</p>`;
    $("mapa-diagnostico").onclick=mapaDominio;
    $("todos-testes").onclick=()=>abrirTemas();
    $("evol-testes").innerHTML=`<h2 class="vtitle">Testes de memória</h2><div class="vpanel">${memo().resultados.slice(0,12).map((r,i)=>`<button class="vrow" data-hist="${i}"><span>${esc(r.nome)}<small>${esc(r.disc)} · ${br(r.d)}</small></span><strong>${r.auto?r.ok+"/"+r.auto+" objetivas":"Autoavaliação"}</strong></button>`).join("")||'<p class="note">Complete um teste de memória para acompanhar seus resultados.</p>'}</div>`;
    $("evol-testes").querySelectorAll("[data-hist]").forEach(b=>b.onclick=()=>resultado(memo().resultados[+b.dataset.hist]));
    $("versao-dados").textContent="Baralho de "+D.gerado+" · "+D.blocos.reduce((n,b)=>n+b.cards.length,0)+" cartões distintos";
  }
  function abrirJanela(titulo,conteudo){
    modal.setAttribute("aria-label",titulo);
    modal.innerHTML=`<div class="vlinha"><b>${esc(titulo)}</b><button class="vlink" id="fechar-teste">Fechar</button></div>`+conteudo;
    $("fechar-teste").onclick=()=>modal.close();
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  function elegiveis(x,tipo){
    return x.pool.filter(y=>tipo==="erros"?(st.e[idCard(y)]?.er||0)>0:tipo==="objetivas"?opcoes(y):true);
  }
  function seletor(alvo,tipo){
    const xs=catalogo().filter(x=>elegiveis(x,tipo).length);
    if(!xs.length){alvo.innerHTML='<p class="note">Nenhum cartão disponível neste filtro.</p>';return}
    const discos=[...new Map(xs.map(x=>[x.disc,x.discNome])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
    alvo.innerHTML=`<select aria-label="Filtrar por disciplina"><option value="">Todas as disciplinas</option>${discos.map(([d,n])=>`<option value="${esc(d)}">${esc(n)}</option>`).join("")}</select><div class="resultados"></div>`;
    const sel=alvo.querySelector("select"),res=alvo.querySelector(".resultados");
    sel.onchange=()=>{
      res.innerHTML=xs.filter(x=>!sel.value||x.disc===sel.value).map(x=>{
        const r=x.r,n=elegiveis(x,tipo).length;
        return `<div class="vpanel"><button class="vrow" data-${tipo==="teste"?"teste":"treinar"}="${esc(x.k)}">
          <span>${esc(x.nome)}<small>${esc(x.discNome)} · ${plural(n,"cartão","cartões")}</small>
          ${tipo==="teste"?`<small>${estados[x.status]}${r?" · Revisão em "+br(r.prox):" · Último contato em "+br(x.ultimo)}</small>`:""}</span>
          <strong>${tipo==="teste"?x.p?"Continuar":"Testar":"Praticar"}</strong></button>
          ${r&&tipo==="teste"?`<button class="vlink" data-ver="${esc(x.k)}">Ver correção</button>`:""}</div>`;
      }).join("");
      res.querySelectorAll("[data-treinar]").forEach(el=>el.onclick=()=>{
        const x=xs.find(x=>x.k===el.dataset.treinar);
        const cards=elegiveis(x,tipo);
        if(modal.open)modal.close();
        if(tipo==="objetivas"){comecar(x.k,true);return}
        treinarTema(x,cards);
      });
      res.querySelectorAll("[data-ver]").forEach(el=>el.onclick=()=>resultado(xs.find(x=>x.k===el.dataset.ver).r));
    };
    sel.onchange();
  }
  let treinoAtual=null;
  function treinarTema(x,cards){
    if(!cards.length)return;
    treinoAtual={k:x.k,ids:cards.map(idCard)};
    const ordem=cards.slice();
    for(let i=ordem.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [ordem[i],ordem[j]]=[ordem[j],ordem[i]];
    }
    ordem.sort((a,b)=>(st.e[idCard(b)]?.er||0)-(st.e[idCard(a)]?.er||0));
    iniciar("tr-body","treino",null,ordem.slice(0,10).map(y=>({...y.c,_b:y.b.id})),x.nome);
  }
  function abrirTemas(tipo="teste"){
    abrirJanela(tipo==="erros"?"Erros e dúvidas":"Escolha um assunto",'<div id="escolha-temas"></div>');
    seletor($("escolha-temas"),tipo);
  }
  document.addEventListener("click",ev=>{
    const el=ev.target.closest("[data-teste]");
    if(el&&D)comecar(el.dataset.teste);
  });
  function comecar(k,soObjetivas=false){
    const x=catalogo().find(v=>v.k===k);if(!x)return;
    let p=x.p;
    if(p){
      p.ids=p.ids.map(chaveAtual);
      if(!p.ids.every((id,i)=>x.pool.some(y=>idCard(y)===id&&y.c.q===p.q[i]&&(!p.g||p.g[i]===y.c.a)))) {
        delete memo().pausas[k];p=null;salvar();
      }
    }
    if(!p){
      const candidatos=elegiveis(x,soObjetivas?"objetivas":"todos");
      const recentes=new Set(x.r?.a.map(r=>chaveAtual(r.id))||[]);
      const rank=y=>Number(recentes.has(idCard(y)))*10+(opcoes(y)?0:3)-(st.e[idCard(y)]?.er?1:0);
      candidatos.sort((a,b)=>rank(a)-rank(b)||((st.e[idCard(a)]?.u||"").localeCompare(st.e[idCard(b)]?.u||"")));
      const lote=candidatos.slice(0,5);
      if(!lote.length)return;
      p=memo().pausas[k]={ids:lote.map(idCard),q:lote.map(y=>y.c.q),g:lote.map(y=>y.c.a),a:[]};salvar();
    }
    pergunta(x,p);
  }
  function pergunta(x,p,aberta=false){
    const i=p.a.length,id=p.ids[i],y=achar(id),obj=opcoes(y),c=y.c;
    const tipo=obj?(obj[1].length===2?"Certo ou errado":"Múltipla escolha"):"Recuperação ativa";
    const h=`<div class="tprog"><i style="width:${100*i/p.ids.length}%"></i></div>
      <div class="eyebrow">${esc(y.b.discNome)} · ${tipo}</div><p class="note">${esc(x.nome)}</p><p class="tq">${esc(c.q)}</p>`;
    const escolha=obj?obj[1].map((s,j)=>`<button class="opcao" aria-pressed="false" data-opt="${j}"><b>${obj[1].length===2?"CE"[j]:"ABCDE"[j]}</b>${esc(s)}</button>`).join("")+
      '<button id="confirmar" class="vbtn" disabled>Confirmar resposta</button><button class="vlink" id="incerto">Não sei</button><p class="note">Correção das questões no fim do bloco.</p>':
      aberta?`<div class="vpanel">${esc(c.a)}<p class="note">${esc(c.w||"")}</p></div><div class="chips"><button class="chip" data-resp="no">Errei</button><button class="chip" data-resp="du">Dúvida</button><button class="chip" data-resp="ok">Lembrei</button></div>`:
      '<p class="note">Responda antes de conferir. A autoavaliação fica separada das questões.</p><button class="vbtn" id="revelar">Mostrar resposta</button>';
    abrirJanela("Reconquista · "+(i+1)+" de "+p.ids.length,h+escolha);
    if(obj)$("confirmar").insertAdjacentHTML("beforebegin",'<label class="incerto"><input id="op-incerto" type="checkbox"> Respondi com dúvida</label>');
    cronometro(modal,4,y.b,p.ids[i]);
    if(aberta&&clock)clock.revelada=true;
    const marcar=(a,v=null)=>{
      if(clock?.pausa)return;
      if(p.a.length!==i)return;
      const duvida=!!obj&&v>=0&&!!$("op-incerto")?.checked;
      p.a.push({id,a,v,auto:!!obj,duvida});
      resposta(y,a,duvida,!!obj);
      if(p.a.length<p.ids.length){salvar();painel();pergunta(x,p);return}
      pararTempo();
      const auto=p.a.filter(r=>r.auto),ok=auto.filter(r=>r.a==="ok").length;
      const falhas=p.a.filter(r=>r.a!=="ok").length,d=HOJE();
      const intervalo=falhas*2>=p.ids.length?1:falhas||auto.length<3?3:x.r?.prox<=d&&!x.r.falhas?15:7;
      const r={k:x.k,nome:x.nome,disc:x.discNome,d,prox:mais(d,intervalo),auto:auto.length,ok,falhas,a:p.a};
      memo().resultados.unshift(r);delete memo().pausas[x.k];
      st.leve=false;
      // Uma resposta por atividade concluída. Reusar o contexto treino mantém a escada dos acertos.
      for(const resp of p.a){
        const item=achar(resp.id);if(!item)continue;
        const certo=resp.a==="ok";
        marcarHist(certo);contar(item.b,item.c,certo);
        nuvemResposta({modo:"treino"},item,resp.a);
        if (!certo) {
          const k=idCard(item), {b,c}=item;
          if(c.o==="c"){
            const anterior=st.rec[k];
            st.rec[k]={d, n:(anterior?.n||0)+1, feito:false};
          } else if(resp.a==="no"){
            const anterior=st.cad[k];
            st.cad[k]={d,linha:anterior?.linha || (br(d)+" – ("+c.s+") "+c.q+" → "+c.a),n:(anterior?.n||0)+1,feito:false};
          }
        }
        if(!certo)errei(item.b,item.c,d);
      }
      salvar();lista();treinoInicio();resultado(r);
    };
    if(obj){
      let v=null;
      modal.querySelectorAll(".opcao").forEach(el=>el.onclick=()=>{
        v=+el.dataset.opt;
        modal.querySelectorAll(".opcao").forEach(b=>b.setAttribute("aria-pressed",String(b===el)));
        $("confirmar").disabled=false;
      });
      $("confirmar").onclick=()=>marcar(v===obj[0]?"ok":"no",v);
      $("incerto").onclick=()=>marcar("du",-1);
    }else if(!aberta)$("revelar").onclick=()=>{if(!clock?.pausa)pergunta(x,p,true);};
    else modal.querySelectorAll("[data-resp]").forEach(el=>el.onclick=()=>marcar(el.dataset.resp));
  }
  function resultado(r){
    const self=r.a.filter(v=>!v.auto),x=catalogo().find(x=>x.k===r.k);
    const erros=r.a.filter(z=>z.a!=="ok").map(z=>achar(chaveAtual(z.id))).filter(z=>z&&!suspenso(z.b,z.c));
    const html=r.a.map((z,i)=>{
      const y=achar(chaveAtual(z.id));if(!y)return '<p class="note">Cartão fora da versão atual.</p>';
      const op=opcoes(y),c=y.c;
      return `<details ${z.a!=="ok"?"open":""}><summary style="color:var(--${z.a==="ok"?"ok":"no"})">${i+1}. ${z.a==="ok"?(z.auto?z.duvida?"Acerto com dúvida":"Acerto":"Lembrei"):z.a==="du"?"Dúvida":"Erro"}</summary><b>${esc(c.q)}</b>
      ${op&&z.auto?`<p>Sua resposta · ${esc(op[1][z.v]||"Não sei")}</p>`:""}<p>${esc(c.a)}</p><p class="note">${esc(c.w||"")}</p><small>${esc(c.s||"")}</small></details>`;
    }).join("");
    abrirJanela("Correção · "+br(r.d),`<h2 class="vtitle">${esc(r.nome)}</h2><div class="vpanel">
      ${r.auto?`<b>Questões · ${r.ok} de ${r.auto} acertos</b>`:""}
      ${self.length?`<p>Autoavaliação · lembrei de ${self.filter(r=>r.a==="ok").length} de ${self.length}</p>`:""}
      <p class="note">${r.falhas*2>=r.a.length?"Retome a teoria e refaça os erros.":r.falhas?"Revise os pontos de dúvida.":"Teste novamente em outro dia."} Próximo teste em ${br(r.prox)}.</p></div>
      ${erros.length&&x?'<button class="vbtn" id="fixar">Praticar erros deste assunto</button>':""}
      ${html}<button class="vbtn" id="fim-teste">Concluir</button>`);
    $("fim-teste").onclick=()=>modal.close();
    if(sessaoAtual()){
      modal.insertAdjacentHTML("beforeend",'<button class="vlink" id="fim-sessao">Encerrar sessão</button>');
      $("fim-sessao").onclick=encerrar;
    }
    if($("fixar"))$("fixar").onclick=()=>{modal.close();treinarTema(x,erros)};
  }

  const enc = o => "PMPE1:" + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.trim().replace(/^PMPE1:/, "")))));
  function backup(msg) {
    const n = Object.keys(st.c).length;
    $("bk-sum").textContent = st.bk ? `último em ${br(st.bk)}` : "nunca feito";
    $("bk-body").innerHTML = `<p class="note">O backup é um texto com todo o seu progresso (${plural(n, "cartão revisado", "cartões revisados")}). Guarde nas Notas ou mande para você mesmo. Para restaurar, cole aqui.</p>
      <div class="btns"><button class="btn primary" id="bk-copiar" type="button">Copiar backup</button>${navigator.share ? '<button class="btn" id="bk-share" type="button">Compartilhar</button>' : ""}</div>
      <p class="note" style="margin-top:14px">Restaurar a partir de um backup:</p><textarea id="bk-txt" placeholder="PMPE1:…" aria-label="Texto do backup"></textarea>
      <p class="erro" id="bk-erro">${msg || ""}</p><div class="btns"><button class="btn" id="bk-rest" type="button">Restaurar</button></div>`;
    const texto = () => { st.bk = HOJE(); salvar(); return enc({ c: st.c, h: st.h, e: st.e, cad: st.cad, rec: st.rec, foco: st.foco, focoFeito: st.focoFeito, focoBase: st.focoBase, rep: st.rep, legado: st.legado, memoria: st.memoria, missao:st.missao, v: 7 }); };
    $("bk-copiar").onclick = () => { copiar(texto(), null, $("bk-copiar")); backupSum(); };
    if ($("bk-share")) $("bk-share").onclick = () => { navigator.share({ title: "Backup Revisão PMPE", text: texto() }).catch(() => {}); backupSum(); };
    $("bk-txt").oninput = () => { $("bk-erro").textContent = ""; };
    $("bk-rest").onclick = () => {
      const v = $("bk-txt").value;
      if (!v.trim()) { $("bk-erro").textContent = "Cole o texto do backup primeiro."; return; }
      let o; try { o = dec(v); } catch (_) { o = null; }
      if (!o || !o.c) { $("bk-erro").textContent = "Esse texto não é um backup válido."; return; }
      if ($("bk-rest").dataset.conf !== "1") { $("bk-rest").dataset.conf = "1"; $("bk-rest").textContent = "Confirmar: substituir meu progresso"; return; }
      st.c = o.c; st.h = o.h || {}; st.e = o.e || {}; st.cad = o.cad || {}; st.rec = o.rec || {}; st.foco = o.foco || []; st.focoFeito = o.focoFeito || {}; st.focoBase = o.focoBase || {}; st.reta = null; st.rep = o.rep || {}; st.legado = o.legado || {}; st.memoria = o.memoria; if(o.missao?.dias && o.missao?.flags){st.missao=o.missao;delete st.missao.id;} vincularHistorico(); semear(st); st.dia = null; salvar(); lista(); backup("Progresso restaurado.");
      $("bk-erro").style.color = "var(--ok)";
    };
  }
  function backupSum() { $("bk-sum").textContent = st.bk ? `último em ${br(st.bk)}` : "nunca feito"; }

  function copiar(txt, alvo, botao) {
    const ok = () => { const b = botao || (alvo && $(alvo).querySelector('[data-a="cp"],[data-a="cpl"]')); if (b) b.textContent = "Copiado"; };
    const alt = () => { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); ok(); } catch (_) {} t.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, alt); else alt();
  }

  $("configuracoes").onclick=()=>aba("mais");

  $("cli-erros").onclick=()=>abrirTemas("erros");
  $("op-home").onclick=()=>aba("hoje");
  $("marca").onclick=()=>aba("hoje");
  document.addEventListener("visibilitychange",()=>{
    if (!document.hidden && D && st.dia?.data!==HOJE() && !modal.open && !document.body.dataset.modo)lista();
  });
  modal.addEventListener("close",()=>{if(modal.open)return;modal.innerHTML="";if(!document.body.dataset.modo)pararTempo();if(D && !document.body.dataset.modo){lista();treinoInicio();}});
  document.querySelectorAll(".aba[data-aba]").forEach(b => b.onclick = () => aba(b.dataset.aba));
  if (matchMedia) matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", aplicarPref);
  resumo();
  fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    D = d; INT = d.intervalos?.length > 2 ? d.intervalos : INT; IE = d.intervalosErro || IE; B = Object.fromEntries(d.blocos.map(b => [b.id, b]));
    // Ponto de retorno local anterior à primeira abertura desta versão.
    try {
      const anterior=localStorage.getItem(CHAVE);
      if(anterior && !localStorage.getItem(CHAVE+"-antes-comando"))localStorage.setItem(CHAVE+"-antes-comando",anterior);
    } catch (_) {}
    migrar(); prepararBaralho(); vincularHistorico(); recuperarErros(); lista(); treinoInicio(); focoRender(); backup(); nuvemRender(); aparenciaRender(); if (auth) semearNuvem();
  }).catch(() => {
    $("rv-body").innerHTML = `<p class="vazio">Não consegui carregar os cartões. Abra o app com internet uma vez para baixá-los.</p>`;
    $("rv-sum").textContent = "";
  });

  // Versão nova publicada: o service worker novo assume e a página recarrega sozinha uma vez
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const tinha = !!navigator.serviceWorker.controller;
    let recarregou = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (tinha && !recarregou && !modal.open && !document.body.dataset.modo) { recarregou = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
  }
})();
