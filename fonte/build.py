#!/usr/bin/env python3
"""Monta o app Revisão PMPE (só a revisão; a Ordem do Dia fica no PC).

Uso:
  python3 -I fonte/build.py --planilha CAMINHO.xlsm --cadernos PASTA_DOS_CADERNOS --saida PASTA_DO_SITE

Lê os cartões já escritos (fonte/cartoes/*.json), os cadernos de erros (.docx) e a planilha
(.xlsm, só a aba BD), e gera data.json, index.html, sw.js, manifest e ícones.
Linhas novas do caderno que ainda não têm cartão escrito entram como cartão provisório.
Registros de estudo da planilha que ainda não têm cartões vão para fonte/pendentes.json.

Regras para escrever cartões (vale para quem escreve, inclusive a tarefa diária):
- O cartão treina a questão de prova, não a letra da lei. Nunca pergunte "o que diz o art. X":
  pergunte a situação, a distinção, a exceção ou a pegadinha que a banca cobra
  (ex.: "Brasileiro naturalizado pode ser extraditado?", e não "O que dispõe o art. 5º, LI?").
  A pergunta nunca pode depender de saber o número de um artigo ou de uma lei: descreva a regra pelo
  conteúdo ("o estatuto das estatais", e não "o estatuto do art. 173, §1º"). O número fica só na resposta.
- "q": um caso concreto, um item "certo ou errado?" ou uma pergunta direta sobre o ponto que confunde.
- "a": resposta direta, em uma ou duas frases (até uns 200 caracteres). O artigo vai entre parênteses, só como referência.
- "w" (por quê): duas ou três frases que fazem entender: a lógica da regra, a diferença para o caso
  parecido e onde a banca troca as palavras. Quem erra o cartão tem de entender o tema sem abrir o PDF.
- Cartão de erro do caderno: mostre a armadilha em que o aluno caiu e por que a alternativa errada está errada.
- Uma ideia por cartão. Quantidade (pedido do usuário em 25/12/2026): no máximo 1 cartão por linha do caderno
  (se a linha tem várias regras, fique com a mais cobrada ou a que ele errou) e 3 ou 4 por assunto estudado.
- Lista só quando a própria prova cobra a lista; mesmo assim, prefira um item "certo ou errado?" com a troca típica.
- Certo ou errado: perto de metade dos itens tem gabarito "Certo". O item certo também testa a pegadinha (exceção, prazo, competência).
- Ao reescrever um cartão que já existe, guarde em "chave" a chave antiga (h(q antiga)[:8]) para não perder o progresso.
- Para questões com cinco alternativas, "opcoes" é uma lista de cinco textos distintos e "correta"
  é o índice inteiro de 0 (A) a 4 (E). Esses campos são opcionais, sempre juntos. Preserve q, a, w e
  fonte. Só inclua alternativas conferidas. Para itens binários inicie a resposta com Certo ou Errado.
O resumo final avisa as respostas longas, para serem divididas.
A caixa REVISA da planilha é ignorada: todo registro de ESTUDO entra na revisão, mesmo que só
FINALIZADO esteja marcado. Registro de ESTUDO não pode ir para "cobertos_pelo_caderno".

Plano de uma disciplina por vez (a partir de 04/01/2027, pedido do usuário em 31/12/2026):
- Ordem: DP, DPP, ADM, CONS, DGF, RL, INFO, PT, DPM, DPPM, EST, LE; revisão geral a partir de 12/02. A ordem, as
  sessões, o teto de 30 cartões por dia e as cotas ficam em SEQ, TETO e COTA no app.js. Não mude sem pedido dele.
- O app descobre a disciplina da vez pela tabela registros. Por isso a sincronização com a Supabase (sync_supabase.py)
  é indispensável todo dia, mesmo sem cartões novos. Se ela falhar, avise que a troca de disciplina não chegou ao app.
- Nesse plano, as sessões de DP, DPP, ADM, CONS e INFO são de questões e entram na planilha como EXERCÍCIOS.
  Cada assunto novo registrado assim também ganha bloco de material com 3 ou 4 cartões, como um ESTUDO. Só vai para
  "cobertos_pelo_caderno" o registro cujo assunto já tem bloco de material no app.
- Cada sessão tem 2 a 4 assuntos no mesmo dia: um bloco por assunto (linha da planilha), nunca um bloco só para o dia.
- Materiais fora das pastas de cada disciplina, em "PMPE - OFICIAL": legislação penal especial (item 7 de DP) fica em
  "PM-PE (Oficial) Legislação Penal Especial". Confira o assunto dentro do PDF, porque os nomes só trazem o número da aula.
- Assunto sem PDF (Estatística, se a pasta ainda não existir; leis novas; súmulas): use o texto oficial da lei ou a
  súmula, conferidos na fonte, e indique a fonte em "s". Sem fonte confiável, deixe pendente e avise no resumo.
- Além de tests/rotina.py e tests/revisao.py, rode tests/plano.py, tests/regras.py e tests/missao.py antes de publicar.
"""
import argparse, datetime as dt, hashlib, json, os, re, shutil, sys, warnings

AQUI = os.path.dirname(os.path.abspath(__file__))
INTERVALOS = [1, 7, 15, 30, 60]  # Dias desde o estudo. D+1 fica fora da meta cronometrada.
INTERVALOS_ERRO = [1, 3, 7]  # erros: 3 acertos seguidos para se aposentar
ANO = 2026
SEM_DATA = "2026-12-02"  # linhas sem data (exceções por item em config.json → datas_linhas_sem_data)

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


def alternativas(c):
    if "opcoes" not in c and "correta" not in c:
        return {}
    op, g = c.get("opcoes"), c.get("correta")
    if not (isinstance(op, list) and len(op) == 5
            and all(isinstance(v, str) and v.strip() for v in op)
            and len({v.strip().casefold() for v in op}) == 5
            and type(g) is int and 0 <= g < 5):
        raise ValueError("Alternativas ou gabarito inválidos: " + c.get("q", "")[:80])
    return {"opcoes": op, "correta": g}


def cartao_material(c):
    """Cartão de bloco de material: lista [q, a, fonte, erro?] ou objeto {"q", "a", "s", "w", "e", "chave"}."""
    if isinstance(c, dict):
        return {**{k: c[k] for k in ("q", "a", "s", "w", "e", "chave") if c.get(k)}, **alternativas(c)}
    return {"q": c[0], "a": c[1], "s": c[2], **({"e": 1} if len(c) > 3 and c[3] else {})}


def h(txt):
    return hashlib.sha1(re.sub(r"\s+", " ", txt.strip()).encode()).hexdigest()[:12]


def num(titulo):
    m = re.match(r"\s*(\d+(?:\.\d+)?)", titulo)
    return m.group(1) if m else titulo


def ler_cadernos(pasta, datas_sem_data=None):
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
            m = re.match(r"(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?\s*[–-]\s*(.*)", t, re.S)
            if m:  # "03/12 – …" ou "03/12/2026- …"
                dia, mes = int(m.group(1)), int(m.group(2))
                ano = (int(m.group(3)) % 100 + 2000) if m.group(3) else (ANO if mes >= 6 else ANO + 1)
                data = f"{ano}-{mes:02d}-{dia:02d}"
                corpo = m.group(4)
            else:  # linha sem data: usa a data definida em config.json para o item, senão SEM_DATA
                data, corpo = (datas_sem_data or {}).get(f"{cod}-{num(atual)}", SEM_DATA), t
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

    cad = ler_cadernos(a.cadernos, cfg.get("datas_linhas_sem_data"))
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
                           "cards": [cartao_material(c) for c in b["c"]],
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
                card = {"q": c["q"], "a": c["a"], "s": c.get("x", "seu caderno"), "e": 1, "o": "c"}
                card.update(alternativas(c))
                if c.get("w"): card["w"] = c["w"]
                if c.get("chave"): card["chave"] = c["chave"]
                b["cards"].append(card)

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
                b["cards"].append({**provisoria(titulo, data, corpo), "e": 1, "o": "c"})
                novas += 1

    # 4) Planilha: revisões já feitas e estudos ainda sem cartões
    regs = ler_planilha(a.planilha)
    por_id = {}
    for b in blocos.values():
        for i in b["ids"]:
            por_id[i] = b
    # O que conta é o que foi estudado: a caixa REVISA da planilha não é usada (o usuário às vezes
    # marca FINALIZADO e esquece de marcar REVISA). Todo ESTUDO precisa de bloco de material;
    # "cobertos_pelo_caderno" só vale para registros que não são ESTUDO (questões).
    estudo = {r["id"] for r in regs if r["cat"] == "ESTUDO"}
    cobertos = (set(por_id) | {i for i in cfg["cobertos_pelo_caderno"] if i not in estudo}
                | set(cfg.get("ignorar", [])))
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

    for bid in [k for k in blocos if k.startswith("c-")]:
        cb = blocos[bid]
        alvo = next((m for m in blocos.values() if m["origem"] == "material" and m["disc"] == cb["disc"]
                     and m["data"] == cb["data"] and num(m["topico"]) == num(cb["topico"])), None)
        if alvo and cb["cards"]:
            alvo["cards"] = cb["cards"] + alvo["cards"]
            alvo["erros"] = cb["pontos"]
            alvo["topico"] = cb["topico"]
            del blocos[bid]
    lista = sorted((b for b in blocos.values() if b["cards"]), key=lambda b: (b["data"], b["disc"], b["topico"]))
    for b in lista:
        vistos = set()
        for c in b["cards"]:
            k = c.pop("chave", None) or h(c["q"])[:8]  # "chave" mantém o progresso de cartão reescrito
            while k in vistos:
                k = h(k)[:8]
            vistos.add(k)
            c["k"] = k
        b["discNome"], b["bloco"] = DISC.get(b["disc"], (b["disc"], "b1"))
        b.pop("ids")
    agora = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3)))
    dados = {"gerado": agora.strftime("%Y-%m-%d %H:%M"), "intervalos": INTERVALOS, "intervalosErro": INTERVALOS_ERRO,
             "zerado": cfg.get("zerar_atrasos_em"), "blocos": lista}

    os.makedirs(a.saida, exist_ok=True)
    json.dump(dados, open(os.path.join(a.saida, "data.json"), "w"), ensure_ascii=False, separators=(",", ":"))

    # 5) index.html
    html = open(os.path.join(AQUI, "app.html"), encoding="utf-8").read()
    js = open(os.path.join(AQUI, "app.js"), encoding="utf-8").read()
    nucleo = open(os.path.join(AQUI, "estudo.js"), encoding="utf-8").read()
    html = html.replace("__ESTUDO_JS__", nucleo).replace("__APP_JS__", js)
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

    longos = [c["q"] for b in lista for c in b["cards"] if len(c["a"]) > 220]
    if len(longos) > 2:
        print(f"Aviso: {len(longos)} respostas com mais de 220 caracteres (divida em um fato por cartão):")
        for q in longos:
            print("  -", q[:90])
    tot = sum(len(b["cards"]) for b in lista)
    print(f"{len(lista)} blocos, {tot} cartões ({novas} provisórios). Pendentes na planilha: {len(pendentes)}. Versão {versao}.")


if __name__ == "__main__":
    main()
