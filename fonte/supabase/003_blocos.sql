-- Blocos de cartões do app: ligam cada resposta (chave "<bloco>|<k>") ao tópico do edital.
create table blocos (
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  bloco     text not null,
  topico_id uuid references topicos,
  data_estudo date,
  primary key (user_id, bloco)
);
create index on blocos (topico_id);
alter table blocos enable row level security;
create policy dono on blocos for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- A visão diagnostico_topico passa a achar o tópico da resposta pelo cartão ou pelo bloco (ver o projeto no Supabase).
