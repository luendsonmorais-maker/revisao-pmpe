#!/usr/bin/env python3
"""Monta o app Revisão PMPE.

Uso:
  python3 -I fonte/build.py --planilha CAMINHO.xlsm --cadernos PASTA_DOS_CADERNOS --saida PASTA_DO_SITE

Lê os cartões já escritos (fonte/cartoes/*.json), os cadernos de erros (.docx) e a planilha
(.xlsm, só a aba BD), e gera data.json, index.html, sw.js, manifest e ícones.
Linhas novas do caderno que ainda não têm cartão escrito entram como cartão provisório.
Registros de estudo da planilha que ainda não têm cartões vão para fonte/pendentes.json.
"""
import argparse, datetime as dt, hashlib, json, os, re, shutil, sys, warnings

AQUI = os.path.dirname(os.path.abspath(__file__))
INTERVALOS = [1, 7, 30, 60, 120]
ANO = 2026
SEM_DATA = "2026-12-02"  # linhas antigas do caderno, sem data

DISC = {
    "PT": ("Português", "b1"), "RL": ("Raciocínio Lógico", "b1"), "INFO": ("Informática", "b1"),
    "EST": ("Estatística", "b1"), "LE": ("Língua Estrangeira", "b1"),
    "CONS": ("Constitucional", "b2"), "ADM": ("Administrativo", "b2"), "DP": ("Penal", "b2"),
    "DPP": ("Processo Penal", "b2"), "DGF": ("Direitos e Garantias", "b3"),
    "DPM": ("Penal Militar", "b3"), "DPPM": ("Proc. Penal Militar", "b3"),
}
CADERNO_ARQ = {
    "PT": "Português", "RL": "Raciocínio Lógico", "INFO": "Informática", "EST": "Estatística",
    "LE": "Língua Estrangeira", "CONS": "Direito Constitucional", "ADM": "Direito Administrativo",
    "DP": "Direito Penal", "DPP": "Processo Penal", "DGF": "Direitos e Garantias Fundamentais",
    "DPM": "Direito Penal Militar", "DPPM": "Processo Penal Militar",
}


def h(txt):
    return hashlib.sha1(re.sub(r"\s+", " ", txt.strip()).encode()).hexdigest()[:12]


def num(titulo):
    m = re.match(r"\s*(\d+(?:\.\d+)?)", titulo)
    return m.group(1) if m else titulo


def ler_cadernos(pasta):
    """{disc: {"titulos": {num: titulo}, "linhas": [(titulo, data, texto)]}}"""
    import docx
    out = {}
    for cod, nome in CADERNO_ARQ.items():
        arq = os.path.join(pasta, f"Caderno de erros - {nome}.docx")
        if not os.path.exists(arq):
            continue
        d = docx.Document(arq)
        titulos, linhas, atual = {}, [], None
        for p in d.paragraphs:
            t = p.text.strip()
            if not t:
                continue
            if p.style.name.startswith("Heading"):
                atual = t
                titulos[num(t)] = t
                continue
            if atual is None:
                continue
            m = re.match(r"(\d{1,2})/(\d{1,2})\s*[–-]\s*(.*)", t, re.S)
            if m:
                dia, mes = int(m.group(1)), int(m.group(2))
                ano = ANO if mes >= 6 else ANO + 1
                data = f"{ano}-{mes:02d}-{dia:02d}"
                corpo = m.group(3)
            else:
                data, corpo = SEM_DATA, t
            linhas.append((atual, data, corpo, t))
        out[cod] = {"titulos": titulos, "linhas": linhas}
    return out


def ler_planilha(arq):
    import openpyxl
    warnings.filterwarnings("ignore")
    wb = openpyxl.load_workbook(arq, data_only=True, read_only=True)
    ws = wb["BD"]
    regs = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r[5] is None or r[6] is None:
            continue
        regs.append({"id": int(r[5]), "data": r[6].date().isoformat() if hasattr(r[6], "date") else str(r[6])[:10],
                     "disc": r[9], "cat": r[10], "sub": r[11], "ativ": r[12], "pi": r[13], "pf": r[14],
                     "com": (r[19] or "")})
    return regs


def provisoria(titulo, data, corpo):
    """Cartão automático para linha nova do caderno, até ganhar pergunta escrita."""
    m = re.match(r"\s*(\([^)]*\))?\s*(.*)", corpo, re.S)
    pista, resto = (m.group(1) or ""), m.group(2)
    corte = re.split(r"\s=\s|:\s", resto, maxsplit=1)[0]
    if len(corte) > 90 or corte == resto:
        corte = " ".join(resto.split()[:7]) + "…"
    q = f"Qual é a regra? {corte}".strip()
    return {"q": q, "a": corpo.strip(), "s": (pista.strip("()") or "seu caderno") + f" · anotado em {data[8:]}/{data[5:7]}", "p": 1}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--planilha", required=True)
    ap.add_argument("--cadernos", required=True)
    ap.add_argument("--saida", required=True)
    ap.add_argument("--marcar-conhecidas", nargs="*", default=[],
                    help="disciplinas cujas linhas atuais do caderno já têm cartões escritos")
    a = ap.parse_args()

    cfg = json.load(open(os.path.join(AQUI, "config.json")))
    conhecidas_arq = os.path.join(AQUI, "cartoes", "linhas_conhecidas.json")
    conhecidas = json.load(open(conhecidas_arq)) if os.path.exists(conhecidas_arq) else {}

    cad = ler_cadernos(a.cadernos)
    for d in a.marcar_conhecidas:
        conhecidas[d] = sorted({h(l[3]) for l in cad.get(d, {}).get("linhas", [])})
    json.dump(conhecidas, open(conhecidas_arq, "w"), ensure_ascii=False, indent=1)

    blocos = {}

    # 1) Cartões do material
    for arq in sorted(os.listdir(os.path.join(AQUI, "cartoes"))):
        if not arq.startswith("material_"):
            continue
        for b in json.load(open(os.path.join(AQUI, "cartoes", arq))):
            bid = f"m{b['id']}"
            blocos[bid] = {"id": bid, "disc": b["disc"], "topico": b["t"], "data": b["d"], "origem": "material",
                           "ref": b.get("ref", ""), "pontos": b.get("p", []),
                           "cards": [{"q": c[0], "a": c[1], "s": c[2], **({"e": 1} if len(c) > 3 and c[3] else {})} for c in b["c"]],
                           "ids": cfg["cobertura"].get(str(b["id"]), [b["id"]]), "feitas": []}

    # 2) Cartões escritos a partir do caderno
    for arq in sorted(os.listdir(os.path.join(AQUI, "cartoes"))):
        if not arq.startswith("caderno_"):
            continue
        for disc, lista in json.load(open(os.path.join(AQUI, "cartoes", arq))).items():
            tit = cad.get(disc, {}).get("titulos", {})
            for c in lista:
                n = num(c["t"])
                bid = f"c-{disc}-{n}-{c['d']}"
                b = blocos.setdefault(bid, {"id": bid, "disc": disc, "topico": tit.get(n, c["t"]), "data": c["d"],
                                            "origem": "caderno", "ref": "seu caderno de erros", "pontos": [],
                                            "cards": [], "ids": [], "feitas": []})
                b["cards"].append({"q": c["q"], "a": c["a"], "s": c.get("x", "seu caderno"), "e": 1})

    # 3) Linhas do caderno: viram "suas anotações"; as novas ganham cartão provisório
    novas = 0
    for disc, info in cad.items():
        conh = set(conhecidas.get(disc, []))
        for titulo, data, corpo, bruto in info["linhas"]:
            n = num(titulo)
            bid = f"c-{disc}-{n}-{data}"
            b = blocos.setdefault(bid, {"id": bid, "disc": disc, "topico": titulo, "data": data, "origem": "caderno",
                                        "ref": "seu caderno de erros", "pontos": [], "cards": [], "ids": [], "feitas": []})
            b["pontos"].append(corpo.strip())
            if h(bruto) not in conh:
                b["cards"].append(provisoria(titulo, data, corpo))
                novas += 1

    # 4) Planilha: revisões já feitas e estudos ainda sem cartões
    regs = ler_planilha(a.planilha)
    por_id = {}
    for b in blocos.values():
        for i in b["ids"]:
            por_id[i] = b
    cobertos = set(por_id) | set(cfg["cobertos_pelo_caderno"]) | set(cfg.get("ignorar", []))
    pendentes = []
    for r in regs:
        if r["cat"] == "REVISÃO":
            m = re.search(r"(\d+)\s*R\s*\(ID\s*=\s*(\d+)\)", r["com"])
            if m and int(m.group(2)) in por_id:
                b = por_id[int(m.group(2))]
                st = int(m.group(1))
                if st not in b["feitas"]:
                    b["feitas"].append(st)
            continue
        if r["id"] not in cobertos:
            pendentes.append(r)
    json.dump(pendentes, open(os.path.join(AQUI, "pendentes.json"), "w"), ensure_ascii=False, indent=1, default=str)

    lista = sorted((b for b in blocos.values() if b["cards"]), key=lambda b: (b["data"], b["disc"], b["topico"]))
    for b in lista:
        b["discNome"], b["bloco"] = DISC.get(b["disc"], (b["disc"], "b1"))
        b.pop("ids")
    agora = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3)))
    dados = {"gerado": agora.strftime("%Y-%m-%d %H:%M"), "intervalos": INTERVALOS, "blocos": lista}

    os.makedirs(a.saida, exist_ok=True)
    json.dump(dados, open(os.path.join(a.saida, "data.json"), "w"), ensure_ascii=False, separators=(",", ":"))

    # 5) index.html = Ordem do Dia + revisão
    html = open(os.path.join(AQUI, "ordem_do_dia.html"), encoding="utf-8").read()
    css = open(os.path.join(AQUI, "revisao.css"), encoding="utf-8").read()
    sec = open(os.path.join(AQUI, "revisao.html"), encoding="utf-8").read()
    js = open(os.path.join(AQUI, "revisao.js"), encoding="utf-8").read()
    head = ('<link rel="manifest" href="manifest.webmanifest">\n'
            '<meta name="theme-color" content="#13284a">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n'
            '<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
            '<meta name="apple-mobile-web-app-title" content="PMPE">\n'
            '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n'
            '<link rel="icon" href="icons/icon-192.png">\n')
    trocas = [
        ("<title>Ordem do Dia PMPE</title>", "<title>Revisão PMPE</title>\n" + head),
        ("</style>", css + "\n</style>", 1),
        ("  </header>\n", "  </header>\n" + sec),
        ('<p class="note">Arquivo offline: funciona sem o Claude e sem internet. O progresso fica salvo neste navegador, então abra sempre pelo mesmo (Chrome ou Edge).</p>',
         '<details class="ajuste"><summary>Ajustar o progresso do plano</summary><div class="ajuste-in">'
         '<label for="aj-n">Já fiz até a sessão nº</label> <input id="aj-n" type="number" min="0" max="75" inputmode="numeric">'
         ' <button class="btn" id="aj-ok" type="button">Aplicar</button><p class="note" id="aj-msg"></p></div></details>\n'
         '  <p class="note" id="rodape">Funciona sem internet. As revisões e o progresso do plano ficam salvos neste aparelho. Os cartões novos chegam sozinhos quando o app abre com internet.</p>'),
        ('  usarLocal("");\n})();',
         '  window.__ajustarAte = n => { const f = {}; for (let i = 1; i <= Math.min(n, TOTAL); i++) if (!estado.puladas[i]) f[i] = estado.feitas[i] || iso(hoje()); '
         'estado = { feitas: f, puladas: { ...estado.puladas } }; viewing = null; render(); salvar(); };\n'
         '  usarLocal("");\n})();\n</script>\n<script>\n' + js + '\n</script>\n<script>'),
    ]
    for t in trocas:
        velho, novo = t[0], t[1]
        if velho not in html:
            sys.exit(f"Trecho não encontrado no plano: {velho[:60]}")
        html = html.replace(velho, novo, 1)
    html = html.replace("<script>\n</script>", "")
    open(os.path.join(a.saida, "index.html"), "w", encoding="utf-8").write(html)

    # 6) PWA
    versao = h(html + json.dumps(dados))[:8]
    sw = open(os.path.join(AQUI, "sw.js"), encoding="utf-8").read().replace("__VERSAO__", versao)
    open(os.path.join(a.saida, "sw.js"), "w").write(sw)
    shutil.copy(os.path.join(AQUI, "manifest.webmanifest"), a.saida)
    os.makedirs(os.path.join(a.saida, "icons"), exist_ok=True)
    for f in os.listdir(os.path.join(AQUI, "icons")):
        shutil.copy(os.path.join(AQUI, "icons", f), os.path.join(a.saida, "icons"))
    open(os.path.join(a.saida, ".nojekyll"), "w").close()

    tot = sum(len(b["cards"]) for b in lista)
    print(f"{len(lista)} blocos, {tot} cartões ({novas} provisórios). Pendentes na planilha: {len(pendentes)}. Versão {versao}.")


if __name__ == "__main__":
    main()
