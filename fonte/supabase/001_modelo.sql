-- Modelo de dados do sistema de estudos (base da PRF, testado com a PMPE).
-- Cada linha pertence a um usuário (user_id = auth.uid()); as regras de acesso (RLS)
-- garantem que só o dono lê e grava. A chave pública do site não abre nada sem login.

create extension if not exists pgcrypto;

-- ---------- Tipos ----------
create type categoria_registro as enum ('estudo', 'revisao', 'exercicios');
create type resultado_cartao   as enum ('lembrei', 'duvida', 'errei');
create type contexto_resposta  as enum ('revisao', 'lote', 'treino', 'foco');

-- ---------- Concurso e edital ----------
create table concursos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  nome        text not null,                 -- "PMPE 2º Ten QOPM", "PRF"
  banca       text,                          -- "AOCP", "Cebraspe"
  data_prova  date,
  ativo       boolean not null default true,
  -- regras de revisão por diagnóstico: escada inicial e quando os cartões aposentados voltam
  escada_material int[] not null default '{1,7}',
  escada_erro     int[] not null default '{1,3,7}',
  reta_final      date,
  criado_em   timestamptz not null default now()
);

create table disciplinas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  concurso_id uuid not null references concursos on delete cascade,
  sigla       text not null,                 -- "DPM", "ADM"
  nome        text not null,
  ordem       int  not null default 0,
  peso        numeric,                       -- peso na prova
  unique (concurso_id, sigla)
);

create table topicos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  disciplina_id uuid not null references disciplinas on delete cascade,
  numero        text,                        -- número do item no edital: "3", "2.1"
  nome          text not null,
  ordem         int  not null default 0,
  concluido     boolean not null default false,
  comentario    text,
  unique (disciplina_id, numero, nome)
);

-- ---------- Registro de estudo (o que hoje é a aba BD da planilha) ----------
create table registros (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  concurso_id   uuid not null references concursos on delete cascade,
  disciplina_id uuid not null references disciplinas,
  topico_id     uuid references topicos,
  data          date not null,
  hora          time,
  categoria     categoria_registro not null,
  atividade     text,                        -- "Aula 02", "Questões AOCP"
  pag_ini int, pag_fim int,
  video_ini text, video_fim text,
  minutos       int not null default 0,
  acertos       int not null default 0,
  erros         int not null default 0,
  comentario    text,
  finalizado    boolean not null default false,  -- marca o tópico como visto
  revisa_ref    uuid references registros,       -- registro de revisão: qual estudo ele revisa
  origem        text not null default 'programa',-- 'planilha' (importado) ou 'programa'
  origem_id     text,                             -- ID da planilha, para importar sem duplicar
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, origem, origem_id)
);
create index on registros (user_id, data);
create index on registros (topico_id);

-- ---------- Caderno de erros ----------
create table erros (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  disciplina_id uuid not null references disciplinas,
  topico_id     uuid references topicos,
  data          date not null,
  texto         text not null,               -- a regra anotada
  pista         text,                        -- "(Aula 02, Q6 · AOCP)"
  causa         text,                        -- falta de conteúdo, pegadinha, desatenção, confusão de conceitos
  origem        text not null default 'caderno', -- 'caderno' (Word) ou 'app'
  hash          text not null,               -- identifica a linha do caderno, para importar sem duplicar
  unique (user_id, hash)
);
create index on erros (topico_id);

-- ---------- Cartões e respostas ----------
create table cartoes (
  chave         text not null,               -- "<bloco>|<k>", a mesma do app
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  topico_id     uuid references topicos,
  disciplina_id uuid references disciplinas,
  data_estudo   date not null,               -- base do calendário
  pergunta      text not null,
  resposta      text not null,
  porque        text,
  fonte         text,
  de_erro       boolean not null default false,
  erro_id       uuid references erros,       -- linha do caderno que originou o cartão
  ativo         boolean not null default true,
  primary key (user_id, chave)
);

-- Cada resposta é um evento: é daqui que sai o diagnóstico.
create table respostas (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  chave      text not null,
  em         timestamptz not null default now(),
  resultado  resultado_cartao not null,
  contexto   contexto_resposta not null,
  repeticao  boolean not null default false,  -- volta na mesma sessão (não conta no placar)
  dispositivo text
);
create index on respostas (user_id, chave);
create index on respostas (user_id, em);

-- Estado atual de cada cartão no calendário (o app recalcula; guardado para sincronizar aparelhos)
create table estado_cartao (
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  chave    text not null,
  base     date not null,
  etapa    int  not null default 0,
  ultima   date,
  ok       int  not null default 0,
  er       int  not null default 0,
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);

create table reportes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  chave       text not null,
  motivo      text not null,
  pergunta    text not null,                 -- texto reportado; o cartão volta quando a pergunta mudar
  resposta    text,
  em          timestamptz not null default now(),
  resolvido_em timestamptz
);

-- ---------- Foco da semana ----------
create table foco (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  topico_id  uuid references topicos,
  tema_chave text not null,                  -- "DPM|1" (disciplina|item), usado pelo app
  desde      date not null default current_date,
  saiu_em    date
);
create table foco_sessoes (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  foco_id  uuid not null references foco on delete cascade,
  data     date not null default current_date,
  pct      int  not null
);

-- ---------- Simulados (fase 2, já com lugar no modelo) ----------
create table simulados (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  concurso_id uuid not null references concursos on delete cascade,
  data        date not null,
  nome        text not null,
  regra       text not null default 'simples'  -- 'simples' ou 'cebraspe' (um errado anula um certo)
);
create table simulado_itens (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  simulado_id   uuid not null references simulados on delete cascade,
  disciplina_id uuid not null references disciplinas,
  questoes int not null, certas int not null default 0, erradas int not null default 0, brancas int not null default 0,
  peso numeric not null default 1
);

-- ---------- Regras de acesso: só o dono ----------
do $$
declare t text;
begin
  foreach t in array array['concursos','disciplinas','topicos','registros','erros','cartoes','respostas',
                           'estado_cartao','reportes','foco','foco_sessoes','simulados','simulado_itens'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy dono on %I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------- Diagnóstico por tópico: o desempenho decide a revisão ----------
-- Junta questões (planilha), cartões (app) e linhas do caderno, e classifica o tópico.
create view diagnostico_topico with (security_invoker = true) as
with q as (
  select topico_id, sum(acertos) ac, sum(erros) er, max(data) ultima_questao
  from registros where categoria in ('exercicios', 'estudo') group by topico_id
), c as (
  select ca.topico_id,
         count(*) filter (where r.resultado = 'lembrei') ok,
         count(*) filter (where r.resultado <> 'lembrei') er
  from respostas r join cartoes ca on ca.user_id = r.user_id and ca.chave = r.chave
  where not r.repeticao group by ca.topico_id
), e as (
  select topico_id, count(*) linhas, max(data) ultimo_erro from erros group by topico_id
)
select t.id topico_id, t.user_id, d.sigla, d.nome disciplina, t.numero, t.nome topico,
       coalesce(q.ac, 0) q_acertos, coalesce(q.er, 0) q_erros,
       round(100.0 * q.ac / nullif(q.ac + q.er, 0)) q_pct,
       coalesce(c.ok, 0) c_ok, coalesce(c.er, 0) c_er,
       round(100.0 * c.ok / nullif(c.ok + c.er, 0)) c_pct,
       coalesce(e.linhas, 0) erros_caderno, e.ultimo_erro, q.ultima_questao,
       case
         when coalesce(q.ac + q.er, 0) + coalesce(c.ok + c.er, 0) = 0 then 'sem dados'
         when (q.ac + q.er >= 10 and 100.0 * q.ac / (q.ac + q.er) < 70)
           or (c.ok + c.er >= 5 and 100.0 * c.ok / (c.ok + c.er) < 70) then 'critico'
         when (q.ac + q.er >= 10 and 100.0 * q.ac / (q.ac + q.er) < 85)
           or (c.ok + c.er >= 5 and 100.0 * c.ok / (c.ok + c.er) < 85) then 'atencao'
         else 'dominado'
       end situacao
from topicos t
join disciplinas d on d.id = t.disciplina_id
left join q on q.topico_id = t.id
left join c on c.topico_id = t.id
left join e on e.topico_id = t.id;
