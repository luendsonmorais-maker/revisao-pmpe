(() => {
  "use strict";
  const CHAVE = "revisao-pmpe-v2", ANTIGA = "revisao-pmpe-v1";
  const META_ESP = 20;          // meta diária de cartões das revisões espaçadas (o estudo de ontem não conta)
  const LOTE = 10;              // cartões por lote das revisões espaçadas
  const PROVA = "2027-02-21";
  const RETA = "2027-02-01";    // na reta final, cada cartão aposentado volta uma vez
  const APOS = "9999-12-31";    // cartão aposentado: só volta por diagnóstico (erro, foco) ou na reta final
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

  let D = null, B = {}, INT = [1, 7], IE = [1, 3, 7];
  const escada = c => (c.e ? IE : INT); // cartões de erro revisam mais vezes
  let st = carregar();
  const runs = {};

  function carregar() {
    try { const s = JSON.parse(localStorage.getItem(CHAVE)); if (s && s.c) return semear({ h: {}, dia: null, bk: null, e: {}, cad: {}, rec: {}, foco: [], focoFeito: {}, rep: {}, ...s }); } catch (_) {}
    return { c: {}, h: {}, dia: null, bk: null, e: {}, cad: {}, rec: {}, foco: [], focoFeito: {}, rep: {}, migrar: true };
  }
  // Placar por cartão (st.e) nasce do que já havia no calendário
  function semear(s) {
    if (!Object.keys(s.e).length) for (const [k, v] of Object.entries(s.c)) if (v.ok || v.er) s.e[k] = { ok: v.ok || 0, er: v.er || 0, u: v.u };
    return s;
  }
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(st)); } catch (_) {} }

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
    const L = escada(c);
    const s = st.c[`${b.id}|${c.k}`];
    if (s) return pular({ ...s, L }, L);
    const f = new Set(b.feitas || []); let x = 0;
    while (x < L.length && f.has(L[x])) x++;
    return pular({ b: b.data, x, u: null, ok: 0, er: 0, novo: 1, L }, L);
  }
  // Revisão por diagnóstico: passada a escada, o cartão se aposenta. Erro nunca acertado no app ainda precisa de uma checagem.
  function vence(s) {
    const L = s.L || INT;
    if (s.x < L.length) return mais(s.b, L[s.x]);
    if (L === IE && !(s.ok > 0)) return mais(s.b, L[L.length - 1]);
    if (HOJE() >= RETA && !(s.u && s.u >= RETA)) return RETA;
    return APOS;
  }
  function etapaHoje(s, t) { // maior etapa já alcançada hoje, para o rótulo D+n
    const L = s.L || INT;
    let j = Math.min(s.x, L.length - 1);
    while (j + 1 < L.length && mais(s.b, L[j + 1]) <= t) j++;
    return L[j];
  }
  function lembrei(b, c, t) {
    const s = est(b, c), L = s.L;
    let x = s.x + 1;
    while (x < L.length && mais(s.b, L[x]) <= t) x++;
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
  // A lista é fixada no primeiro acesso do dia, e cresce se a atualização das 11h trouxer cartões novos.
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
    const t = HOJE(), f = fila(t).slice(0, LOTE);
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
  function foco(modo) { if (modo) document.body.dataset.modo = modo; else delete document.body.dataset.modo; }

  function lista() {
    delete runs["rv-body"];
    if (!runs["tr-body"]) foco(null);
    paineis();
    const t = HOJE();
    const u = montarDia();
    const feitos = new Set(st.dia.feitos);
    const ids = st.dia.ids;
    const pend = ids.filter(id => !feitos.has(id));
    const nOntem = pend.reduce((s, id) => s + devidos(B[id], t).length, 0);
    const f = fila(t), feitosEsp = st.dia.esp || 0, metaOk = feitosEsp >= META_ESP;
    $("rv-sum").textContent = !ids.length ? "nada de ontem" : pend.length ? `${ids.length - pend.length} de ${ids.length} assuntos` : "dia cumprido";
    let h = `<div class="parte"><div class="parte-h"><b>Do último estudo</b><span>${u ? sem(u) + " " + br(u) : ""}${pend.length ? ` · ${plural(nOntem, "cartão", "cartões")} em ${plural(pend.length, "assunto", "assuntos")}` : ""}</span></div>`;
    if (!ids.length) h += `<p class="vazio">Nada do último estudo para revisar agora. Se você estudou ontem, os cartões entram na atualização das 11h.</p>`;
    else {
      if (!pend.length) h += `<div class="cumprido"><b>Dia cumprido.</b> A revisão do que você estudou está feita. As revisões espaçadas abaixo são um extra.</div>`;
      h += `<ul class="lista">`;
      const prim = pend[0];
      for (const id of ids) {
        const b = B[id], ok = feitos.has(id), n = devidos(b, t).length;
        h += `<li class="item ${b.bloco}${ok ? " ok" : ""}"><span class="barc"></span><div><b>${esc(b.discNome)} · ${esc(curto(b.topico))} ${ok ? '<span class="tag done">feito</span>' : rotulo(b, t)}</b>` +
          `<span class="m">${b.origem === "caderno" ? "Seu caderno de erros" : esc(b.ref)} · estudado em ${br(b.data)} · ${ok ? plural(b.cards.length, "cartão", "cartões") : plural(n, "cartão", "cartões") + (n < b.cards.length ? ` de ${b.cards.length}` : "")}</span></div>` +
          (ok ? `<button class="btn" data-ref="${id}" type="button">Refazer</button>` : `<button class="btn${id === prim ? " primary" : ""}" data-id="${id}" type="button">Revisar</button>`) + `</li>`;
      }
      h += `</ul>`;
    }
    h += `</div>`;
    // Revisões espaçadas: sem lista nem total, só a meta do dia e lotes de 10.
    const aberta = !pend.length || st.dia.espAberta;
    h += `<details class="parte esp"${aberta ? " open" : ""}><summary class="parte-h"><b>Revisões espaçadas</b><span>${!f.length ? "em dia" : metaOk ? "meta cumprida" : `${Math.min(feitosEsp, META_ESP)} de ${META_ESP} hoje`}</span></summary>`;
    if (!f.length) h += `<p class="vazio">Tudo em dia. Nada mais para revisar hoje.</p>`;
    else {
      h += `<div class="meta"><div class="barra-meta"><i style="width:${Math.min(100, Math.round(100 * feitosEsp / META_ESP))}%"></i></div>`;
      h += metaOk ? `<p class="note">Meta de hoje cumprida. O que sobrou volta nos próximos dias, sem acumular aqui.</p>` : `<p class="note">Os assuntos de dias anteriores que voltaram pelo calendário, seus erros primeiro. Faça em lotes de ${LOTE}; a meta é ${META_ESP} por dia.</p>`;
      h += `<div class="btns"><button class="btn${pend.length || metaOk ? "" : " primary"}" id="rv-lote" type="button">${metaOk ? `Adiantar mais ${Math.min(LOTE, f.length)}` : `Revisar um lote de ${Math.min(LOTE, f.length)}`}</button></div></div>`;
    }
    h += `</details>`;
    h += `<div class="foot"><span>Cartões de ${esc(br(D.gerado.slice(0, 10)) + " " + D.gerado.slice(11))}</span></div><div class="prox">${proximos()}</div>`;
    $("rv-body").innerHTML = h;
    $("rv-body").querySelectorAll("[data-id]").forEach(el => el.onclick = () => iniciar("rv-body", "rev", B[el.dataset.id], devidos(B[el.dataset.id], t)));
    $("rv-body").querySelectorAll("[data-ref]").forEach(el => el.onclick = () => iniciar("rv-body", "treino", B[el.dataset.ref], B[el.dataset.ref].cards));
    const lt = $("rv-lote"); if (lt) lt.onclick = loteIniciar;
    const de = $("rv-body").querySelector("details.esp"); if (de) de.ontoggle = () => { st.dia.espAberta = de.open; salvar(); };
    resumo(nOntem);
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
    return st.dia.ids.filter(id => B[id] && !st.dia.feitos.includes(id)).reduce((s, id) => s + devidos(B[id], t).length, 0); // só a parte "último estudo"
  }

  function resumo(restantes) {
    const t = HOJE();
    $("st-hoje").textContent = restantes === undefined ? "–" : restantes ? `${restantes}` : "ok";
    let ok = 0, er = 0;
    for (let k = 0; k < 7; k++) { const h = st.h[mais(t, -k)]; if (h) { ok += h.ok; er += h.er; } }
    $("st-acerto").textContent = ok + er ? `${Math.round(100 * ok / (ok + er))}%` : "–";
    let seq = 0, d = st.h[t] ? t : mais(t, -1);
    while (st.h[d]) { seq++; d = mais(d, -1); }
    $("st-seq").textContent = seq;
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

  function passo(alvo, rolar) {
    const r = runs[alvo]; if (!r) return;
    const box = $(alvo);
    let h = `<div class="run"><button class="btn voltar" data-a="sair" type="button"><span aria-hidden="true">←</span> ${alvo === "rv-body" ? "Voltar à lista" : alvo === "fc-body" ? "Sair do reforço" : "Sair do treino"}</button><div class="topo">`;
    if (r.b) h += `<span class="eyebrow">${esc(r.b.discNome)}${r.modo === "treino" ? " · treino" : ""}</span>`;
    else h += `<span class="eyebrow">${esc(r.titulo || "Treino rápido")}</span>`;
    h += `</div>`;
    if (r.b) {
      h += `<h3>${esc(curto(r.b.topico))}</h3>`;
      // O resumo só aparece no fim do bloco: primeiro você tenta lembrar, depois confere.
      if (r.fim) {
        if (r.b.erros && r.b.erros.length) h += `<details class="pontos erros" open><summary>Seus erros deste tema (${r.b.erros.length})</summary><ul>${r.b.erros.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
        if (r.b.pontos.length) h += `<details class="pontos"${r.b.erros && r.b.erros.length ? "" : " open"}><summary>${r.b.origem === "caderno" ? "Seus erros (caderno)" : "Pontos-chave · " + esc(r.b.ref)}</summary><ul>${r.b.pontos.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
      }
    }
    if (r.fim) h += fim(r);
    else {
      const { c, b, antes, rep: repete } = r.itens[r.k];
      const marca = repete ? "de novo, até acertar" : antes ? "você errou no app" : c.o === "c" ? "do seu caderno de erros" : c.e ? "veio de um erro seu" : "";
      h += `<div class="flash"><div class="eyebrow">Cartão ${r.k + 1} de ${r.itens.length}${!r.b ? " · " + esc(b.discNome) + (r.esp ? " · " + esc(curto(b.topico)) : "") : ""}${marca ? " · " + marca : ""}</div><p class="q">${esc(c.q)}</p>`;
      if (r.aberto) h += `<p class="a">${esc(c.a)}</p>${c.w ? `<p class="w"><b>Por quê:</b> ${esc(c.w)}</p>` : ""}<div class="s">${esc(c.s)}</div>`;
      if (r.nota) h += r.nota;
      if (r.reportando) {
        h += `<div class="reportar"><b>O que há de errado com este cartão?</b><div class="chips">${MOTIVOS.map((m, i) => `<button class="chip" data-a="rpm" data-i="${i}" type="button">${m}</button>`).join("")}</div><button class="link" data-a="rpx" type="button">Cancelar</button></div></div></div>`;
        box.innerHTML = h; box.querySelectorAll("[data-a]").forEach(el => el.onclick = () => acao(alvo, el.dataset.a, el));
        return;
      }
      h += `<div class="btns">`;
      if (!r.aberto) h += `<button class="btn primary grow" data-a="ver" type="button">Mostrar resposta</button>`;
      else if (!r.nota) h += `<button class="btn ok grow" data-a="ok" type="button">Lembrei</button><button class="btn du grow" data-a="du" type="button">Dúvida</button><button class="btn no grow" data-a="no" type="button">Errei</button>`;
      else h += `<button class="btn primary grow" data-a="seg" type="button">Próximo</button>`;
      h += `</div><button class="link reportar-link" data-a="rpt" type="button">Reportar cartão</button></div>`;
    }
    h += `</div>`;
    box.innerHTML = h;
    foco(alvo === "rv-body" ? "rev" : alvo === "fc-body" ? "foco" : "treino");
    if (alvo === "rv-body") $("rv-sum").textContent = r.fim ? "concluído" : `${r.ok} lembrei · ${r.du} dúvida · ${r.er} errei`;
    box.querySelectorAll("[data-a]").forEach(el => el.onclick = () => acao(alvo, el.dataset.a, el));
    if (rolar) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function acao(alvo, a, el) {
    const r = runs[alvo], t = HOJE();
    if (a === "sair") { delete runs[alvo]; alvo === "rv-body" ? lista() : alvo === "fc-body" ? focoSair() : treinoInicio(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "fcvolta") { delete runs[alvo]; focoSair(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "lista") { lista(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (a === "prox") { const id = st.dia.ids.find(i => !st.dia.feitos.includes(i)); id ? iniciar("rv-body", "rev", B[id], devidos(B[id], t)) : lista(); return; }
    if (a === "denovo") { treinoComecar(); return; }
    if (a === "cp") { copiar(r.reg, alvo); return; }
    if (a === "cpl") { copiar(r.linha, alvo); return; }
    if (a === "lote") { loteIniciar(); return; }
    if (a === "cpr") { copiar(r.regs[+el.dataset.i].reg, alvo, el); return; }
    const item = r.itens[r.k], { c, b } = item;
    if (a === "ver") { r.aberto = true; passo(alvo); return; }
    if (a === "rpt") { r.reportando = true; passo(alvo); return; }
    if (a === "rpx") { r.reportando = false; passo(alvo); return; }
    if (a === "rpm") {
      // Guarda o cartão para você me mandar, tira ele desta sessão e de todas as revisões até ser corrigido.
      st.rep = st.rep || {};
      st.rep[`${b.id}|${c.k}`] = { d: t, m: MOTIVOS[+el.dataset.i], q: c.q, a: c.a, disc: b.discNome, tema: curto(b.topico) };
      enfileirar("reportes", { chave: `${b.id}|${c.k}`, motivo: MOTIVOS[+el.dataset.i], pergunta: c.q, resposta: c.a });
      r.itens = r.itens.filter((x, i) => i <= r.k || !(x.b.id === b.id && x.c.k === c.k));
      r.reportando = false; salvar(); reportadosRender();
      r.k++; r.aberto = false; r.nota = null;
      if (r.k >= r.itens.length) { r.k--; avancar(alvo); } else passo(alvo, true);
      return;
    }
    // Cartão que já voltou nesta sessão: só conta acertar; o calendário já foi ajustado no primeiro erro.
    if (r.esp && !item.rep && (a === "ok" || a === "du" || a === "no")) st.dia.esp = (st.dia.esp || 0) + 1;
    if (a === "ok" || a === "du" || a === "no") nuvemResposta(r, item, a);
    if (item.rep && (a === "ok" || a === "du" || a === "no")) {
      if (a !== "ok") repetir(r, item);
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
      if (r.modo === "rev") lembrei(b, c, t);
      salvar(); avancar(alvo); return;
    }
    if (a === "no") {
      r.er++; marcarHist(false); contar(b, c, false); errei(b, c, t); repetir(r, item);
      const key = `${b.id}|${c.k}`;
      if (c.o !== "c") {
        const ant = st.cad[key];
        r.linha = ant && !ant.feito ? ant.linha : `${br(t)} – (${c.s}) ${c.q} → ${c.a}`;
        st.cad[key] = ant && !ant.feito ? { ...ant, n: ant.n + 1 } : { d: t, linha: r.linha, n: 1, feito: false, de_novo: !!(ant && ant.feito) };
        r.nota = `<div class="cad"><div class="s" style="margin:0">Volta no fim desta sessão e amanhã. A linha ficou guardada em “Para o caderno”, na tela inicial (${esc(b.discNome)} · ${esc(curto(b.topico))}):</div><p style="margin:6px 0 8px">${esc(r.linha)}</p><button class="btn" data-a="cpl" type="button">Copiar linha</button></div>`;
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
    r.aberto = false; r.nota = null; r.k++;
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

  function fim(r) {
    const tent = r.ok + r.du + r.er;
    let h = `<div class="fim"><b>Lembrei ${r.ok} · com dúvida ${r.du} · errei ${r.er}.</b> `;
    if (r.b && tent >= 3 && (r.du + r.er) / tent >= 0.4) h += `<div class="prox-passo"><b>Assunto fraco hoje.</b> O cartão não basta: resolva de 10 a 20 questões da AOCP sobre ${esc(curto(r.b.topico))} e leve os erros ao caderno.</div>`;
    if (r.modo === "foco") {
      h += r.saiu ? `<div class="cumprido" style="margin:8px 0 0"><b>Assunto recuperado.</b> Duas sessões seguidas acima de 80%: ele sai do foco e abre vaga para o próximo.</div>` :
        `Reforço com ${r.pct}% de acerto. `;
      h += `<div class="prox-passo"><b>Agora a parte que mais conta:</b> resolva de 10 a 20 questões da AOCP sobre ${esc(r.tema.nome)} e leve os erros ao caderno. Os cartões que você errou voltam amanhã na revisão.</div>`;
      return h + `</div><div class="btns"><button class="btn primary" data-a="fcvolta" type="button">Voltar ao foco</button></div>`;
    }
    if (r.esp) {
      const resta = fila(HOJE()).length, dia = st.dia.esp || 0;
      h += dia >= META_ESP ? "Meta de hoje cumprida. " : `Hoje: ${Math.min(dia, META_ESP)} de ${META_ESP}. `;
      h += r.er + r.du ? "Os que você errou ou marcou com dúvida voltam amanhã." : "";
      if (r.regs && r.regs.length) {
        h += `<div class="regs"><b>Revisões completas para a planilha</b> (categoria <code>REVISÃO</code>):<ul>${r.regs.map((x, i) => `<li>${esc(x.b.discNome)} · <code>${esc(x.reg)}</code> <button class="link" data-a="cpr" data-i="${i}" type="button">copiar</button></li>`).join("")}</ul></div>`;
      }
      h += `</div><div class="btns">${resta ? `<button class="btn${dia >= META_ESP ? "" : " primary"}" data-a="lote" type="button">${dia >= META_ESP ? "Adiantar mais um lote" : "Próximo lote"}</button>` : ""}<button class="btn${resta && dia < META_ESP ? "" : " primary"}" data-a="lista" type="button">Voltar à lista</button></div>`;
      return h;
    }
    if (r.modo === "rev" && r.b) {
      const vs = r.b.cards.map(c => vence(est(r.b, c))).sort();
      if (vs.length && vs[0] < APOS) h += `Próxima revisão deste assunto: ${sem(vs[0])} ${br(vs[0])}.`;
      else if (vs.length) h += "Assunto em dia: os cartões só voltam se você errar o tema em questões, no treino ou no foco.";
      h += `<br>Na planilha: categoria <code>REVISÃO</code>, ${esc(r.b.discNome)}, comentário <code>${esc(r.reg)}</code> <button class="link" data-a="cp" type="button">copiar</button>`;
    } else h += r.er + r.du ? "Os que você errou ou respondeu com dúvida voltam amanhã na revisão." : "Nenhum erro.";
    h += `</div><div class="btns">`;
    if (r.alvo === "rv-body") {
      const tem = st.dia.ids.some(i => !st.dia.feitos.includes(i));
      h += tem ? `<button class="btn primary" data-a="prox" type="button">Próximo assunto</button><button class="btn" data-a="lista" type="button">Ver a lista</button>` : `<button class="btn primary" data-a="lista" type="button">Ver a lista</button>`;
    } else h += `<button class="btn primary" data-a="denovo" type="button">Mais 10 cartões</button><button class="btn" data-a="sair" type="button">Sair do treino</button>`;
    return h + `</div>`;
  }

  // ---------- Treino rápido ----------
  let filtro = "todas";
  function treinoInicio() {
    delete runs["tr-body"];
    if (!runs["rv-body"]) foco(null);
    paineis();
    const discs = [...new Map(D.blocos.map(b => [b.disc, b.discNome])).entries()];
    let h = `<div class="chips" role="group" aria-label="Disciplina">`;
    h += `<button class="chip" data-f="todas" aria-pressed="${filtro === "todas"}" type="button">Todas</button>`;
    h += `<button class="chip" data-f="erros" aria-pressed="${filtro === "erros"}" type="button">Só os que errei</button>`;
    for (const [k, n] of discs) h += `<button class="chip" data-f="${k}" aria-pressed="${filtro === k}" type="button">${esc(n)}</button>`;
    h += `</div><div class="pad"><p class="note">Mistura assuntos para fixar. Acertar aqui não mexe no calendário; errar faz o cartão voltar amanhã na revisão.</p><p class="erro" id="tr-erro"></p><div class="btns"><button class="btn primary" id="tr-go" type="button">Começar</button></div></div>`;
    $("tr-body").innerHTML = h;
    $("tr-body").querySelectorAll("[data-f]").forEach(el => el.onclick = () => { filtro = el.dataset.f; treinoInicio(); });
    $("tr-go").onclick = treinoComecar;
  }
  function treinoComecar() {
    const pool = [];
    for (const b of D.blocos) {
      if (filtro !== "todas" && filtro !== "erros" && b.disc !== filtro) continue;
      for (const c of b.cards) {
        if (suspenso(b, c)) continue;
        const s = est(b, c);
        const e = st.e[`${b.id}|${c.k}`] || {};
        if (filtro === "erros" && !(e.er > 0)) continue;
        const peso = 1 + 2 * (e.er || 0) + (s.x <= 1 ? 1 : 0);
        pool.push({ c: { ...c, _b: b.id }, w: Math.random() ** (1 / peso) });
      }
    }
    if (!pool.length) { $("tr-erro").textContent = filtro === "erros" ? "Você ainda não errou nenhum cartão." : "Não há cartões nesse filtro."; return; }
    const escolha = pool.sort((x, y) => y.w - x.w).slice(0, 10).map(x => x.c);
    const nome = filtro === "todas" ? "Treino rápido · todas" : filtro === "erros" ? "Treino rápido · só erros" : "Treino rápido · " + (D.blocos.find(b => b.disc === filtro) || {}).discNome;
    iniciar("tr-body", "treino", null, escolha, nome);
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
  function paineis() { if (D) { cadernoRender(); desempenhoRender(); reportadosRender(); if (!runs["fc-body"] && !focoPrep) focoRender(); } }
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
    $("rp-body").querySelectorAll("[data-des]").forEach(el => el.onclick = () => { delete st.rep[el.dataset.des]; salvar(); reportadosRender(); });
    salvar();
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
    for (const x of Object.values(T)) {
      x.n = x.ok + x.er; x.pct = x.n ? Math.round(100 * x.ok / x.n) : null;
      const q = dg[x.k]; if (q) { x.qn = q.n; x.qpct = q.pct; }
    }
    return T;
  }
  // Crítico: abaixo de 70% com pelo menos 5 respostas, ou 2 ou mais erros do caderno repetidos no app.
  // Com login, entram também as questões da planilha (diagnóstico do banco): 10 ou mais questões abaixo de 70%.
  const critico = x => (x.n >= 5 && x.pct < 70) || x.rep >= 2 || (x.qn >= 10 && x.qpct < 70);
  function focoAtualizar(T) {
    const t = HOJE();
    st.foco = (st.foco || []).filter(f => T[f.k]);
    st.focoFeito = st.focoFeito || {};
    const cand = Object.values(T).filter(x => critico(x) && !st.foco.some(f => f.k === x.k) && !(st.focoFeito[x.k] && dias(st.focoFeito[x.k], t) < 14))
      .sort((a, b) => Math.min(a.pct ?? 100, a.qn >= 10 ? a.qpct : 100) - Math.min(b.pct ?? 100, b.qn >= 10 ? b.qpct : 100) || b.rep - a.rep);
    while (st.foco.length < FOCO_MAX && cand.length) st.foco.push({ k: cand.shift().k, desde: t, s: [] });
    salvar();
    return Object.values(T).filter(x => critico(x) && !st.foco.some(f => f.k === x.k)).length;
  }
  let focoPrep = false;
  function focoSair() { focoPrep = false; if (!runs["rv-body"] && !runs["tr-body"]) foco(null); focoRender(); }
  function focoRender() {
    const T = temas(), espera = focoAtualizar(T), t = HOJE();
    $("fc-sum").textContent = st.foco.length ? `${plural(st.foco.length, "assunto", "assuntos")}` : "nenhum crítico";
    let h = "";
    if (!st.foco.length) h += `<p class="vazio">Nenhum assunto crítico agora. Continue avançando no edital: seus erros em questões e nos cartões vão apontar o próximo foco.</p>`;
    else {
      h += `<p class="note pad-x">Só os assuntos em que você está errando, no máximo ${FOCO_MAX} por vez. Um reforço por semana em cada um: cartões do tema e depois questões novas. O assunto sai do foco com duas sessões seguidas acima de 80%.</p><ul class="lista">`;
      for (const f of st.foco) {
        const x = T[f.k], ult = f.s.length ? f.s[f.s.length - 1].d : null, cedo = ult && dias(ult, t) < 7;
        const info = [x.qn ? `questões ${x.qpct}% em ${x.qn}` : "", x.pct !== null ? `cartões ${x.pct}% em ${x.n}` : "", x.rep ? `${plural(x.rep, "erro do caderno repetido", "erros do caderno repetidos")} no app` : ""].filter(Boolean).join(" · ");
        const hist = f.s.length ? `Reforços: ${f.s.map(r => `${r.pct}% (${br(r.d)})`).join(" · ")}` : "Ainda sem reforço";
        h += `<li class="item ${x.bloco}"><span class="barc"></span><div><b>${esc(x.discNome)} · ${esc(x.nome)}</b><span class="m">${esc(info)}</span><span class="m">${esc(hist)}${cedo ? ` · próximo a partir de ${br(mais(ult, 7))}` : ""}</span></div>` +
          `<button class="btn${cedo ? "" : " primary"}" data-fc="${esc(f.k)}" type="button">Reforçar</button></li>`;
      }
      h += `</ul>`;
      if (espera) h += `<p class="note pad-x">${plural(espera, "outro assunto crítico espera", "outros assuntos críticos esperam")} a vez.</p>`;
    }
    $("fc-body").innerHTML = h;
    $("fc-body").querySelectorAll("[data-fc]").forEach(el => el.onclick = () => reforcoPrep(el.dataset.fc));
  }
  // Primeiro relê os erros e os pontos-chave (reaprender), depois faz os cartões do tema.
  function reforcoPrep(k) {
    const x = temas()[k]; if (!x) return focoRender();
    focoPrep = true; foco("foco");
    const erros = x.blocos.flatMap(b => b.erros || (b.origem === "caderno" ? b.pontos : []));
    const pontos = x.blocos.filter(b => b.origem === "material").flatMap(b => b.pontos);
    const sel = reforcoCartoes(x);
    let h = `<div class="run"><button class="btn voltar" id="fc-voltar" type="button"><span aria-hidden="true">←</span> Voltar ao foco</button><div class="topo"><span class="eyebrow">${esc(x.discNome)} · reforço</span></div><h3>${esc(x.nome)}</h3>`;
    h += `<p class="note" style="margin:0 0 8px">Passo 1: releia com calma o que você errou e os pontos-chave. Passo 2: cartões do tema. Passo 3: questões novas.</p>`;
    if (erros.length) h += `<details class="pontos erros" open><summary>Seus erros neste assunto (${erros.length})</summary><ul>${[...new Set(erros)].map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
    if (pontos.length) h += `<details class="pontos" open><summary>Pontos-chave</summary><ul>${pontos.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details>`;
    h += `<div class="btns"><button class="btn primary" id="fc-go" type="button">Começar os cartões (${sel.length})</button></div></div>`;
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
    f.s.push({ d: HOJE(), pct: r.pct });
    const ult = f.s.slice(-2);
    if (ult.length === 2 && ult.every(z => z.pct >= 80)) { st.foco = st.foco.filter(z => z !== f); st.focoFeito[f.k] = HOJE(); r.saiu = true; }
    salvar();
  }

  // ---------- Nuvem (Supabase): login e sincronização ----------
  // Tudo é gravado primeiro no aparelho e vai para o banco numa fila; sem internet, a fila espera.
  const SB = "https://ypewcsybpezsrxoxxwne.supabase.co", SB_KEY = "sb_publishable_KMYYgdjzlD3WH70Pc7TLRw_uDwBlU1t";
  const CHAVE_AUTH = "revisao-pmpe-auth", SITE = location.origin + location.pathname;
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
      }
      st.fila = st.fila.slice(lote.length); st.sync = new Date().toISOString(); salvar();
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
      const remoto = await rest("estado_cartao?select=chave,base,etapa,ultima,ok,er");
      let novos = 0;
      for (const x of remoto || []) {
        const l = st.c[x.chave];
        if (!l || (x.ultima && (!l.u || x.ultima > l.u))) { st.c[x.chave] = { b: x.base, x: x.etapa, u: x.ultima, ok: x.ok, er: x.er }; novos++; }
      }
      if (novos) { salvar(); if (!Object.keys(runs).length) lista(); }
    } catch (_) {}
    enviar(); diagnostico();
  }
  // Diagnóstico por tópico calculado no banco (questões da planilha + cartões + caderno).
  async function diagnostico() {
    try {
      const linhas = await rest("diagnostico_topico?select=sigla,numero,q_acertos,q_erros,q_pct");
      const t = {};
      for (const l of linhas || []) if (l.numero) { const n = (l.q_acertos || 0) + (l.q_erros || 0); if (n) t[`${l.sigla}|${l.numero}`] = { n, pct: l.q_pct }; }
      st.diag = { em: new Date().toISOString(), t }; salvar();
      if (!runs["fc-body"] && !focoPrep) focoRender();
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
  const enc = o => "PMPE1:" + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.trim().replace(/^PMPE1:/, "")))));
  function backup(msg) {
    const n = Object.keys(st.c).length;
    $("bk-sum").textContent = st.bk ? `último em ${br(st.bk)}` : "nunca feito";
    $("bk-body").innerHTML = `<p class="note">O backup é um texto com todo o seu progresso (${plural(n, "cartão revisado", "cartões revisados")}). Guarde nas Notas ou mande para você mesmo. Para restaurar, cole aqui.</p>
      <div class="btns"><button class="btn primary" id="bk-copiar" type="button">Copiar backup</button>${navigator.share ? '<button class="btn" id="bk-share" type="button">Compartilhar</button>' : ""}</div>
      <p class="note" style="margin-top:14px">Restaurar a partir de um backup:</p><textarea id="bk-txt" placeholder="PMPE1:…" aria-label="Texto do backup"></textarea>
      <p class="erro" id="bk-erro">${msg || ""}</p><div class="btns"><button class="btn" id="bk-rest" type="button">Restaurar</button></div>`;
    const texto = () => { st.bk = HOJE(); salvar(); return enc({ c: st.c, h: st.h, e: st.e, cad: st.cad, rec: st.rec, foco: st.foco, focoFeito: st.focoFeito, rep: st.rep, v: 4 }); };
    $("bk-copiar").onclick = () => { copiar(texto(), null, $("bk-copiar")); backupSum(); };
    if ($("bk-share")) $("bk-share").onclick = () => { navigator.share({ title: "Backup Revisão PMPE", text: texto() }).catch(() => {}); backupSum(); };
    $("bk-txt").oninput = () => { $("bk-erro").textContent = ""; };
    $("bk-rest").onclick = () => {
      const v = $("bk-txt").value;
      if (!v.trim()) { $("bk-erro").textContent = "Cole o texto do backup primeiro."; return; }
      let o; try { o = dec(v); } catch (_) { o = null; }
      if (!o || !o.c) { $("bk-erro").textContent = "Esse texto não é um backup válido."; return; }
      if ($("bk-rest").dataset.conf !== "1") { $("bk-rest").dataset.conf = "1"; $("bk-rest").textContent = "Confirmar: substituir meu progresso"; return; }
      st.c = o.c; st.h = o.h || {}; st.e = o.e || {}; st.cad = o.cad || {}; st.rec = o.rec || {}; st.foco = o.foco || []; st.focoFeito = o.focoFeito || {}; st.rep = o.rep || {}; semear(st); st.dia = null; salvar(); lista(); backup("Progresso restaurado.");
      $("bk-erro").style.color = "var(--ok)";
    };
  }
  function backupSum() { $("bk-sum").textContent = st.bk ? `último em ${br(st.bk)}` : "nunca feito"; }

  function copiar(txt, alvo, botao) {
    const ok = () => { const b = botao || (alvo && $(alvo).querySelector('[data-a="cp"],[data-a="cpl"]')); if (b) b.textContent = "Copiado"; };
    const alt = () => { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); ok(); } catch (_) {} t.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, alt); else alt();
  }

  resumo();
  fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    D = d; INT = d.intervalos || INT; IE = d.intervalosErro || IE; B = Object.fromEntries(d.blocos.map(b => [b.id, b]));
    migrar(); recuperarErros(); lista(); treinoInicio(); focoRender(); backup(); nuvemRender(); if (auth) semearNuvem();
  }).catch(() => {
    $("rv-body").innerHTML = `<p class="vazio">Não consegui carregar os cartões. Abra o app com internet uma vez para baixá-los.</p>`;
    $("rv-sum").textContent = "";
  });

  // Versão nova publicada: o service worker novo assume e a página recarrega sozinha uma vez
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    const tinha = !!navigator.serviceWorker.controller;
    let recarregou = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (tinha && !recarregou) { recarregou = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
  }
})();
