(() => {
  "use strict";
  const CHAVE = "revisao-pmpe-v1";
  const LIMITE = 30; // cartões por dia antes de empurrar os atrasados
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hojeISO = () => isoD(new Date());
  const mais = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return isoD(new Date(a, m - 1, d + n)); };
  const br = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const sem = iso => { const [a, m, d] = iso.split("-").map(Number); return SEM[new Date(a, m - 1, d).getDay()]; };

  let D = null, B = {};
  let st = carregar();
  let run = null; // revisão em andamento

  function carregar() {
    try { const s = JSON.parse(localStorage.getItem(CHAVE)); if (s && s.rev) return { rep: {}, dia: null, ...s }; } catch (_) {}
    return { rev: {}, rep: {}, dia: null };
  }
  function salvar() { try { localStorage.setItem(CHAVE, JSON.stringify(st)); } catch (_) {} }

  // Etapas pendentes de um bloco até a data (inclusive)
  function situacao(b, ate) {
    const feitas = new Set([...(b.feitas || []), ...Object.keys(st.rev[b.id] || {}).map(Number)]);
    const devidas = [];
    let proxima = null;
    for (const s of D.intervalos) {
      if (feitas.has(s)) continue;
      const due = mais(b.data, s);
      if (due <= ate) devidas.push({ s, due });
      else { proxima = { s, due }; break; }
    }
    return { devidas, proxima };
  }

  function repDe(ate) { return Object.entries(st.rep).filter(([, r]) => r.due <= ate && B[r.b] && B[r.b].cards[r.i]); }

  function montarDia() {
    const hoje = hojeISO();
    const venc = D.blocos.map(b => ({ b, sit: situacao(b, hoje) })).filter(x => x.sit.devidas.length)
      .sort((x, y) => x.sit.devidas[0].due.localeCompare(y.sit.devidas[0].due));
    if (!st.dia || st.dia.data !== hoje) st.dia = { data: hoje, ids: [], feitos: [] };
    st.dia.ids = st.dia.ids.filter(id => B[id]);
    let n = st.dia.ids.reduce((t, id) => t + B[id].cards.length, 0) + repDe(hoje).length;
    for (const x of venc) {
      if (st.dia.ids.includes(x.b.id)) continue;
      if (st.dia.ids.length && n + x.b.cards.length > LIMITE) continue;
      st.dia.ids.push(x.b.id); n += x.b.cards.length;
    }
    salvar();
    const resto = venc.filter(x => !st.dia.ids.includes(x.b.id));
    return { venc, resto };
  }

  function rotulo(b) {
    const sit = situacao(b, hojeISO());
    const ult = sit.devidas[sit.devidas.length - 1];
    if (!ult) return "";
    const atras = sit.devidas[0].due < hojeISO();
    return `<span class="tag${atras ? " late" : ""}">D+${ult.s}${atras ? " atrasada" : ""}</span>`;
  }

  function lista() {
    run = null;
    const hoje = hojeISO();
    const { resto } = montarDia();
    const rep = repDe(hoje);
    const ids = st.dia.ids;
    const feitos = new Set(st.dia.feitos);
    const pend = ids.filter(id => !feitos.has(id));
    const cartoes = pend.reduce((t, id) => t + B[id].cards.length, 0) + rep.length;
    $("rv-sum").textContent = ids.length || rep.length
      ? `${feitos.size} de ${ids.length} feitos · ${cartoes} cartões restantes`
      : "nada vencido hoje";
    let h = "";
    if (!ids.length && !rep.length) {
      h += `<p class="rv-vazio">Nenhuma revisão vence hoje. Pode ir direto para a sessão do plano.</p>`;
    } else {
      h += `<ul class="rv-list">`;
      if (rep.length) h += `<li class="rv-item b3"><span class="bar-c"></span><div><b>Repescagem <span class="tag err">errou antes</span></b><span class="m">${rep.length} ${rep.length === 1 ? "cartão" : "cartões"} que você errou nos últimos dias</span></div><button class="btn primary" data-rep="1" type="button">Revisar</button></li>`;
      for (const id of ids) {
        const b = B[id], ok = feitos.has(id);
        h += `<li class="rv-item ${b.bloco}${ok ? " ok" : ""}"><span class="bar-c"></span><div><b>${esc(b.discNome)} · ${esc(b.topico.replace(/^\d+(\.\d+)?\s*-\s*/, ""))}${ok ? ' <span class="tag done">feito</span>' : " " + rotulo(b)}</b>` +
          `<span class="m">${b.origem === "caderno" ? "Seu caderno de erros" : esc(b.ref)} · estudado em ${br(b.data)} · ${b.cards.length} ${b.cards.length === 1 ? "cartão" : "cartões"}</span></div>` +
          (ok ? `<button class="btn" data-id="${id}" type="button">Refazer</button>` : `<button class="btn${pend[0] === id && !rep.length ? " primary" : ""}" data-id="${id}" type="button">Revisar</button>`) + `</li>`;
      }
      h += `</ul>`;
    }
    h += `<div class="rv-foot">`;
    if (resto.length) h += `<span>${resto.length} ${resto.length === 1 ? "bloco atrasado ficou" : "blocos atrasados ficaram"} para os próximos dias, para não pesar.</span><button class="link" id="rv-mais" type="button">Adiantar mais um</button>`;
    h += `<span>Cartões atualizados em ${esc(D.gerado.slice(8, 10) + "/" + D.gerado.slice(5, 7) + " " + D.gerado.slice(11))}</span></div>`;
    h += `<div class="rv-prox">${proximos()}</div>`;
    $("rv-body").innerHTML = h;
    $("rv-body").querySelectorAll("[data-id]").forEach(el => el.onclick = () => iniciar(el.dataset.id));
    $("rv-body").querySelectorAll("[data-rep]").forEach(el => el.onclick = () => iniciarRep());
    const m = $("rv-mais");
    if (m) m.onclick = () => { if (resto[0]) { st.dia.ids.push(resto[0].b.id); salvar(); lista(); } };
  }

  function proximos() {
    const hoje = hojeISO(), partes = [];
    for (let k = 1; k <= 6; k++) {
      const dia = mais(hoje, k);
      const bs = D.blocos.filter(b => { const s = situacao(b, dia); return s.devidas.length && s.devidas[s.devidas.length - 1].due === dia; });
      const rep = Object.values(st.rep).filter(r => r.due === dia).length;
      const n = bs.reduce((t, b) => t + b.cards.length, 0) + rep;
      if (n) partes.push(`<b>${k === 1 ? "amanhã" : sem(dia) + " " + br(dia)}</b> ${n}`);
    }
    return partes.length ? `Próximos dias (cartões): ${partes.join(" · ")}` : "";
  }

  function iniciar(id) {
    const b = B[id];
    run = { tipo: "bloco", b, cards: b.cards.map((c, i) => ({ ...c, i, bid: id })), k: 0, ok: 0, err: 0, aberto: false };
    passo(true);
  }
  function iniciarRep() {
    const cards = repDe(hojeISO()).map(([key, r]) => ({ ...B[r.b].cards[r.i], i: r.i, bid: r.b, key }));
    run = { tipo: "rep", cards, k: 0, ok: 0, err: 0, aberto: false };
    passo(true);
  }

  function passo(rolar) {
    const r = run, c = r.cards[r.k];
    let h = `<div class="rv-run">`;
    if (r.tipo === "bloco") {
      const b = r.b;
      h += `<div class="topo"><span class="eyebrow">${esc(b.discNome)} · ${b.origem === "caderno" ? "suas anotações" : "pontos-chave · " + esc(b.ref)}</span><button class="link" id="rv-voltar" type="button">Voltar à lista</button></div>`;
      h += `<h3>${esc(b.topico.replace(/^\d+(\.\d+)?\s*-\s*/, ""))}</h3>`;
      if (r.k === 0 && !r.fim) h += `<ul class="rv-pontos">${b.pontos.map(p => `<li>${esc(p)}</li>`).join("")}</ul>`;
    } else {
      h += `<div class="topo"><span class="eyebrow">Repescagem · cartões que você errou</span><button class="link" id="rv-voltar" type="button">Voltar à lista</button></div>`;
    }
    if (r.fim) h += fim();
    else {
      const bb = B[c.bid];
      h += `<div class="rv-card"><div class="eyebrow">Cartão ${r.k + 1} de ${r.cards.length}${r.tipo === "rep" ? " · " + esc(bb.discNome) : ""}${c.e ? " · " + (c.p ? "anotação nova do caderno" : "veio de um erro seu") : ""}</div>`;
      h += `<p class="q">${esc(c.q)}</p>`;
      if (r.aberto) h += `<p class="a">${esc(c.a)}</p><div class="s">${esc(c.s)}</div>`;
      if (r.errou) h += r.errou;
      h += `<div class="rv-btns">`;
      if (!r.aberto) h += `<button class="btn primary" id="rv-ver" type="button">Mostrar resposta</button>`;
      else if (!r.errou) h += `<button class="btn ok" id="rv-ok" type="button">Lembrei</button><button class="btn no" id="rv-no" type="button">Errei</button>`;
      else h += `<button class="btn primary" id="rv-seg" type="button">Próximo</button>`;
      h += `</div></div>`;
    }
    h += `</div>`;
    $("rv-sum").textContent = r.fim ? "revisão concluída" : `${r.ok} lembrei · ${r.err} errei`;
    $("rv-body").innerHTML = h;
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    on("rv-voltar", lista);
    on("rv-ver", () => { r.aberto = true; passo(); });
    on("rv-ok", () => { r.ok++; if (c.key) delete st.rep[c.key]; avancar(); });
    on("rv-no", () => {
      r.err++;
      const key = c.key || `${c.bid}#${c.i}`;
      st.rep[key] = { b: c.bid, i: c.i, due: mais(hojeISO(), 1) };
      salvar();
      const bb = B[c.bid];
      if (bb.origem === "material") {
        const linha = `${br(hojeISO())} – (${c.s}) ${c.a}`;
        r.errou = `<div class="rv-cad"><div class="s" style="margin:0">Linha para o Caderno de erros – ${esc(bb.discNome)}, no título “${esc(bb.topico.replace(/\s*\(.*\)\s*$/, ""))}”</div><p style="margin:6px 0 8px">${esc(linha)}</p><button class="btn" id="rv-copiar" type="button">Copiar linha</button></div>`;
        r.linha = linha;
      } else {
        r.errou = `<div class="rv-cad">Esse erro já está no seu caderno. O cartão volta amanhã na repescagem.</div>`;
      }
      passo();
      on("rv-copiar", () => copiar(r.linha, "rv-copiar"));
    });
    on("rv-seg", avancar);
    on("rv-cp", () => copiar(r.reg, "rv-cp"));
    on("rv-prox", () => { const nx = proximoPendente(); nx ? iniciar(nx) : lista(); });
    on("rv-lista", lista);
    if (rolar) $("rv").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function avancar() {
    const r = run;
    r.aberto = false; r.errou = null; r.k++;
    if (r.k >= r.cards.length) concluir();
    passo();
  }

  function concluir() {
    const r = run, hoje = hojeISO();
    r.fim = true;
    if (r.tipo === "bloco") {
      const b = r.b, sit = situacao(b, hoje);
      st.rev[b.id] = st.rev[b.id] || {};
      sit.devidas.forEach(x => { st.rev[b.id][x.s] = hoje; });
      if (!st.dia.feitos.includes(b.id)) st.dia.feitos.push(b.id);
      const etapa = sit.devidas.length ? sit.devidas[sit.devidas.length - 1].s : null;
      r.etapa = etapa;
      if (b.origem === "material") r.reg = `${etapa ? etapa + "R" : "Revisão"} (ID = ${b.id.slice(1)})`;
      else r.reg = `Revisão do caderno de erros · ${b.topico}`;
    }
    salvar();
  }

  function proximoPendente() {
    const f = new Set(st.dia.feitos);
    return st.dia.ids.find(id => !f.has(id));
  }

  function fim() {
    const r = run;
    let h = `<div class="rv-fim"><b>Lembrei ${r.ok} · errei ${r.err}.</b> `;
    if (r.tipo === "bloco") {
      const prox = situacao(r.b, hojeISO()).proxima;
      h += prox ? `Próxima revisão deste bloco: ${sem(prox.due)} ${br(prox.due)} (D+${prox.s}).` : "Este bloco completou todas as revisões.";
      h += `<br>Na planilha: categoria <code>REVISÃO</code>, ${esc(r.b.discNome)}, comentário <code>${esc(r.reg)}</code> <button class="link" id="rv-cp" type="button">copiar</button>`;
    } else {
      h += r.err ? "Os que você errou de novo voltam amanhã." : "Repescagem zerada.";
    }
    h += `</div><div class="rv-btns">`;
    h += proximoPendente() ? `<button class="btn primary" id="rv-prox" type="button">Próximo bloco</button><button class="btn" id="rv-lista" type="button">Ver a lista</button>`
      : `<button class="btn primary" id="rv-lista" type="button">Ver a lista</button>`;
    return h + `</div>`;
  }

  function copiar(txt, botao) {
    const fim = () => { const b = $(botao); if (b) b.textContent = "Copiado"; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(fim, () => alt());
    else alt();
    function alt() { const t = document.createElement("textarea"); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); fim(); } catch (_) {} t.remove(); }
  }

  // Ajuste do progresso do plano
  const ajOk = $("aj-ok");
  if (ajOk) ajOk.onclick = () => {
    const n = parseInt($("aj-n").value, 10);
    if (!(n >= 0 && n <= 75)) { $("aj-msg").textContent = "Digite um número de 0 a 75."; return; }
    window.__ajustarAte(n);
    $("aj-msg").textContent = n ? `Sessões 1 a ${n} marcadas como feitas.` : "Progresso zerado.";
  };

  fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(d => {
    D = d; B = Object.fromEntries(d.blocos.map(b => [b.id, b]));
    lista();
  }).catch(() => {
    $("rv-body").innerHTML = `<p class="rv-vazio">Não consegui carregar os cartões. Abra o app com internet uma vez para baixá-los.</p>`;
    $("rv-sum").textContent = "";
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
