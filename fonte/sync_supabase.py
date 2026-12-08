#!/usr/bin/env python3
"""Gera o SQL que leva a planilha, o caderno de erros e os blocos do app para o Supabase.

Uso (depois do build.py):
  python3 -I fonte/sync_supabase.py --planilha CAMINHO.xlsm --cadernos PASTA --saida /tmp/sync.sql
  python3 -I fonte/sync_supabase.py ... --conferir --saida /tmp/conferir.sql

Projeto Supabase: revisao-estudos (id ypewcsybpezsrxoxxwne). Rode o .sql gerado com execute_sql.
O arquivo pode ter várias partes separadas pela linha "-- PARTE"; rode cada uma numa chamada.

O que o SQL faz (sempre para o dono do concurso "PMPE 2º Ten QOPM"):
- registros: cada linha da aba BD, por ID da planilha (origem 'planilha', origem_id = ID). Insere as novas
  e atualiza as que mudaram. revisa_ref não é mexido.
- topicos: marca concluido = true nos tópicos que têm registro FINALIZADO (nunca desmarca).
- erros: cada linha do caderno, pelo hash da linha (o mesmo h() do build.py). texto = linha sem a data;
  pista = o último parêntese da linha. Linhas apagadas ou reescritas no Word saem do banco
  (só nas disciplinas cujo caderno foi lido).
- blocos: cada bloco do data.json, ligado ao tópico pelo número do item.
Com --conferir, gera só consultas de leitura que listam o que está diferente no banco.
"""
import argparse, datetime as dt, importlib.util, json, os, re

AQUI = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("build", os.path.join(AQUI, "build.py"))
build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(build)

CONCURSO = "PMPE 2º Ten QOPM"
CAT = {"ESTUDO": "estudo", "REVISÃO": "revisao", "REVISAO": "revisao", "EXERCÍCIOS": "exercicios", "EXERCICIOS": "exercicios"}


def q(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(int(v))
    return "'" + str(v).replace("'", "''") + "'"


def numero(txt):
    m = re.match(r"\s*(\d+(?:\.\d+)?)", txt or "")
    return m.group(1) if m else None


def hora(v):
    if v is None:
        return None
    if isinstance(v, dt.datetime):
        v = v.time()
    if isinstance(v, dt.time):
        s = v.hour * 3600 + v.minute * 60 + v.second
    elif isinstance(v, dt.timedelta):
        s = int(v.total_seconds())
    else:
        return None
    s = (s + 30) // 60 * 60 % 86400  # arredonda para o minuto mais próximo, como na importação inicial
    return f"{s // 3600:02d}:{s // 60 % 60:02d}"


def minutos(v):
    if isinstance(v, dt.timedelta):
        return round(v.total_seconds() / 60)
    if isinstance(v, dt.time):
        return round((v.hour * 3600 + v.minute * 60 + v.second) / 60)
    if isinstance(v, (int, float)):
        return round(v * 24 * 60) if v < 2 else round(v)
    return 0


def ler_registros(arq):
    import openpyxl, warnings
    warnings.filterwarnings("ignore")
    ws = openpyxl.load_workbook(arq, data_only=True, read_only=True)["BD"]
    out = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r[5] is None or r[6] is None or not r[9]:
            continue
        data = r[6].date().isoformat() if hasattr(r[6], "date") else str(r[6])[:10]
        out.append({
            "origem_id": str(int(r[5])), "data": data, "hora": hora(r[7]),
            "categoria": CAT.get(str(r[10] or "").strip().upper(), "estudo"),
            "atividade": r[12], "pag_ini": r[13] if isinstance(r[13], (int, float)) else None,
            "pag_fim": r[14] if isinstance(r[14], (int, float)) else None,
            "video_ini": None if r[24] is None else str(r[24]), "video_fim": None if r[25] is None else str(r[25]),
            "minutos": minutos(r[15]), "acertos": int(r[17] or 0), "erros": int(r[18] or 0),
            "comentario": str(r[19] or "").strip() or None, "finalizado": bool(r[23]),
            "sigla": r[9], "numero": numero(r[11]),
        })
    return out


def ler_erros(pasta, cfg):
    cad = build.ler_cadernos(pasta, cfg.get("datas_linhas_sem_data"))
    out = []
    for sigla, info in cad.items():
        for titulo, data, corpo, bruto in info["linhas"]:
            texto = corpo.strip()
            m = re.search(r"\(([^()]*)\)\.?\s*$", texto)
            out.append({"hash": build.h(bruto), "sigla": sigla, "numero": build.num(titulo), "data": data,
                        "texto": texto, "pista": m.group(1).strip() if m else None})
    return out, sorted(cad)


def ler_blocos(arq):
    d = json.load(open(arq, encoding="utf-8"))
    return [{"bloco": b["id"], "sigla": b["disc"], "numero": build.num(b["topico"]), "data": b["data"]} for b in d["blocos"]]


def valores(linhas, campos):
    return ",\n".join("(" + ", ".join(q(l[c]) for c in campos) + ")" for l in linhas)


U = f"u as (select user_id, id concurso_id from concursos where nome = {q(CONCURSO)} limit 1)"
DISC = "join disciplinas d on d.concurso_id = u.concurso_id and d.sigla = v.sigla"
TOP = "left join topicos t on t.disciplina_id = d.id and t.numero = v.numero"

R_CAMPOS = ["origem_id", "data", "hora", "categoria", "atividade", "pag_ini", "pag_fim", "video_ini", "video_fim",
            "minutos", "acertos", "erros", "comentario", "finalizado", "sigla", "numero"]
R_TIPOS = ("v(origem_id, data, hora, categoria, atividade, pag_ini, pag_fim, video_ini, video_fim, minutos, acertos, erros,"
           " comentario, finalizado, sigla, numero)")
R_SEL = ("v.data::date, v.hora::time, v.categoria::categoria_registro, v.atividade, v.pag_ini::int, v.pag_fim::int,"
         " v.video_ini, v.video_fim, v.minutos::int, v.acertos::int, v.erros::int, v.comentario, v.finalizado::boolean")
R_COLS = "data, hora, categoria, atividade, pag_ini, pag_fim, video_ini, video_fim, minutos, acertos, erros, comentario, finalizado"


def sql_registros(regs, conferir):
    vals = valores(regs, R_CAMPOS)
    if conferir:
        return (f"with {U}, v as (select * from (values\n{vals}\n) {R_TIPOS})\n"
                f"select 'registro' tipo, v.origem_id chave from v join u on true {DISC} {TOP}\n"
                f"left join registros r on r.user_id = u.user_id and r.origem = 'planilha' and r.origem_id = v.origem_id\n"
                f"where r.id is null or r.topico_id is distinct from t.id or r.disciplina_id <> d.id or\n"
                f"  ({R_COLS.replace(', ', ', r.').join(['(r.', ')'])}) is distinct from ({R_SEL});")
    sets = ", ".join(f"{c} = excluded.{c}" for c in R_COLS.split(", "))
    return (f"with {U}, v as (select * from (values\n{vals}\n) {R_TIPOS})\n"
            f"insert into registros (user_id, concurso_id, disciplina_id, topico_id, {R_COLS}, origem, origem_id)\n"
            f"select u.user_id, u.concurso_id, d.id, t.id, {R_SEL}, 'planilha', v.origem_id\n"
            f"from v join u on true {DISC} {TOP}\n"
            f"on conflict (user_id, origem, origem_id) do update set disciplina_id = excluded.disciplina_id,"
            f" topico_id = excluded.topico_id, {sets}, atualizado_em = now()\n"
            f"where (registros.topico_id, registros.{R_COLS.replace(', ', ', registros.')}) is distinct from"
            f" (excluded.topico_id, excluded.{R_COLS.replace(', ', ', excluded.')});\n"
            f"update topicos set concluido = true where not concluido and id in"
            f" (select topico_id from registros where finalizado and origem = 'planilha');")


def sql_erros(erros, siglas, conferir):
    vals = valores(erros, ["hash", "sigla", "numero", "data", "texto", "pista"])
    cte = f"with {U}, v as (select * from (values\n{vals}\n) v(hash, sigla, numero, data, texto, pista))\n"
    lidas = ", ".join(q(s) for s in siglas)
    if conferir:
        return (cte + f"select 'erro' tipo, v.hash chave from v join u on true {DISC} {TOP}\n"
                f"left join erros e on e.user_id = u.user_id and e.hash = v.hash\n"
                f"where e.id is null or (e.disciplina_id, e.topico_id, e.data, e.texto, e.pista) is distinct from"
                f" (d.id, t.id, v.data::date, v.texto, v.pista)\n"
                f"union all select 'erro a remover', e.hash from erros e join u on e.user_id = u.user_id"
                f" join disciplinas d on d.id = e.disciplina_id\n"
                f"where e.origem = 'caderno' and d.sigla in ({lidas}) and e.hash not in (select hash from v);")
    return (cte + f"insert into erros (user_id, disciplina_id, topico_id, data, texto, pista, origem, hash)\n"
            f"select u.user_id, d.id, t.id, v.data::date, v.texto, v.pista, 'caderno', v.hash from v join u on true {DISC} {TOP}\n"
            f"on conflict (user_id, hash) do update set disciplina_id = excluded.disciplina_id, topico_id = excluded.topico_id,"
            f" data = excluded.data, texto = excluded.texto, pista = excluded.pista\n"
            f"where (erros.disciplina_id, erros.topico_id, erros.data, erros.texto, erros.pista) is distinct from"
            f" (excluded.disciplina_id, excluded.topico_id, excluded.data, excluded.texto, excluded.pista);\n"
            f"-- PARTE\n"
            f"with {U}, v(hash) as (values {', '.join('(' + q(e['hash']) + ')' for e in erros) or '(null)'})\n"
            f"delete from erros e using u, disciplinas d where e.user_id = u.user_id and d.id = e.disciplina_id"
            f" and e.origem = 'caderno' and d.sigla in ({lidas}) and e.hash not in (select hash from v where hash is not null)"
            f" and not exists (select 1 from cartoes c where c.erro_id = e.id);")


def sql_blocos(blocos, conferir):
    vals = valores(blocos, ["bloco", "sigla", "numero", "data"])
    cte = f"with {U}, v as (select * from (values\n{vals}\n) v(bloco, sigla, numero, data))\n"
    if conferir:
        return (cte + f"select 'bloco' tipo, v.bloco chave from v join u on true {DISC} {TOP}\n"
                f"left join blocos b on b.user_id = u.user_id and b.bloco = v.bloco\n"
                f"where b.bloco is null or (b.topico_id, b.data_estudo) is distinct from (t.id, v.data::date);")
    return (cte + f"insert into blocos (user_id, bloco, topico_id, data_estudo)\n"
            f"select u.user_id, v.bloco, t.id, v.data::date from v join u on true {DISC} {TOP}\n"
            f"on conflict (user_id, bloco) do update set topico_id = excluded.topico_id, data_estudo = excluded.data_estudo\n"
            f"where (blocos.topico_id, blocos.data_estudo) is distinct from (excluded.topico_id, excluded.data_estudo);")


def sql_resumo():
    return ("select 'registros' t, count(*) n, max(origem_id::int)::text ultimo from registros where origem = 'planilha'\n"
            "union all select 'registros sem tópico', count(*), string_agg(origem_id, ',') from registros where topico_id is null\n"
            "union all select 'erros', count(*), max(data)::text from erros\n"
            "union all select 'erros sem tópico', count(*), string_agg(hash, ',') from erros where topico_id is null\n"
            "union all select 'blocos', count(*), max(data_estudo)::text from blocos\n"
            "union all select 'blocos sem tópico', count(*), string_agg(bloco, ',') from blocos where topico_id is null;")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--planilha", required=True)
    ap.add_argument("--cadernos", required=True)
    ap.add_argument("--data", default=os.path.join(AQUI, "..", "data.json"))
    ap.add_argument("--saida", required=True)
    ap.add_argument("--conferir", action="store_true", help="só consultas de leitura: lista o que está diferente")
    a = ap.parse_args()
    cfg = json.load(open(os.path.join(AQUI, "config.json"), encoding="utf-8"))
    regs = ler_registros(a.planilha)
    erros, siglas = ler_erros(a.cadernos, cfg)
    blocos = ler_blocos(a.data)
    if a.conferir:
        partes = [sql_registros(regs, True), sql_erros(erros, siglas, True), sql_blocos(blocos, True)]
    else:
        partes = [sql_registros(regs, False), sql_erros(erros, siglas, False), sql_blocos(blocos, False), sql_resumo()]
    open(a.saida, "w", encoding="utf-8").write("\n-- PARTE\n".join(partes) + "\n")
    print(f"{len(regs)} registros, {len(erros)} linhas do caderno ({len(siglas)} cadernos lidos), {len(blocos)} blocos → {a.saida}")


if __name__ == "__main__":
    main()
