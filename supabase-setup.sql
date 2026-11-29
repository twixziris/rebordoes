-- FC Rebordões · Gestão: base de dados segura.
-- No Supabase: SQL Editor -> New query -> colar tudo -> trocar O_TEU_EMAIL pelo teu email -> Run.
-- Pode ser corrido mais do que uma vez.

-- 1. Dados da app
create table if not exists public.docs (
  path text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2. Quem tem acesso: papel 'editor' (vê e altera) ou 'leitura' (só vê)
create table if not exists public.membros (
  email text primary key,
  papel text not null default 'leitura' check (papel in ('editor','leitura')),
  criado timestamptz not null default now()
);

-- 3. Papel de quem tem a sessão iniciada
create or replace function public.papel_atual() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.membros where lower(email) = lower(coalesce(auth.jwt() ->> 'email',''))
$$;
revoke all on function public.papel_atual() from public, anon;
grant execute on function public.papel_atual() to authenticated;

-- 4. Regras: sem sessão não se vê nada; membros veem; só editores alteram
alter table public.docs enable row level security;
alter table public.membros enable row level security;
revoke all on public.docs from anon;
revoke all on public.membros from anon;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.membros to authenticated;

drop policy if exists "app ler" on public.docs;
drop policy if exists "app inserir" on public.docs;
drop policy if exists "app atualizar" on public.docs;
drop policy if exists "app apagar" on public.docs;
drop policy if exists "membros leem" on public.docs;
drop policy if exists "editores inserem" on public.docs;
drop policy if exists "editores atualizam" on public.docs;
drop policy if exists "editores apagam" on public.docs;
drop policy if exists "ver o proprio papel" on public.membros;

create policy "membros leem" on public.docs for select to authenticated using (public.papel_atual() is not null);
create policy "editores inserem" on public.docs for insert to authenticated with check (public.papel_atual() = 'editor');
create policy "editores atualizam" on public.docs for update to authenticated using (public.papel_atual() = 'editor') with check (public.papel_atual() = 'editor');
create policy "editores apagam" on public.docs for delete to authenticated using (public.papel_atual() = 'editor');
create policy "ver o proprio papel" on public.membros for select to authenticated using (lower(email) = lower(coalesce(auth.jwt() ->> 'email','')));

-- 5. Limite de tamanho por registo (evita abusos)
alter table public.docs drop constraint if exists docs_tamanho;
alter table public.docs add constraint docs_tamanho check (pg_column_size(data) < 2000000);

-- 6. O primeiro editor (tu). Para juntar mais pessoas, repete esta linha com outro email e papel.
insert into public.membros (email, papel) values (lower('O_TEU_EMAIL'), 'editor')
on conflict (email) do update set papel = excluded.papel;
