-- FC Rebordões · Gestão: base de dados com contas e papéis.
-- No Supabase: SQL Editor -> New query -> colar tudo -> Run.
-- Pode correr-se mais do que uma vez: não apaga os dados da app.
--
-- Papéis:
--   admin    -> vê e altera tudo e gere as contas (a primeira conta criada fica admin)
--   tecnica  -> equipa técnica: vê e altera
--   jogadora -> só vê

-- 1) Dados da app (já existia)
create table if not exists public.docs (
  path text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2) Quem tem acesso e com que papel
create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null check (role in ('admin','tecnica','jogadora')),
  created_at timestamptz not null default now()
);

-- 3) Contas criadas pelo admin que ainda não entraram na app
create table if not exists public.invites (
  email text primary key,
  name text not null default '',
  role text not null check (role in ('admin','tecnica','jogadora')),
  created_at timestamptz not null default now()
);

-- Papel da conta que está a usar a app
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid()
$$;

-- Já existe um admin? (o ecrã de entrada usa isto para mostrar "Criar a conta de administrador")
create or replace function public.has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where role = 'admin')
$$;

-- Chamada sempre que alguém entra: devolve o papel.
-- Se ainda não houver admin, a conta fica admin. Se o admin criou esta conta, recebe o papel escolhido.
create or replace function public.entrar() returns text
language plpgsql security definer set search_path = public as $$
declare
  r text;
  em text;
  inv public.invites%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select role into r from public.members where user_id = auth.uid();
  if r is not null then return r; end if;
  select lower(email) into em from auth.users where id = auth.uid();
  perform pg_advisory_xact_lock(hashtext('fcr-entrar'));
  if not exists (select 1 from public.members where role = 'admin') then
    insert into public.members (user_id, email, name, role)
    values (auth.uid(), em, coalesce((select raw_user_meta_data->>'name' from auth.users where id = auth.uid()), ''), 'admin');
    return 'admin';
  end if;
  select * into inv from public.invites where email = em;
  if not found then return null; end if;
  insert into public.members (user_id, email, name, role) values (auth.uid(), em, inv.name, inv.role);
  delete from public.invites where email = em;
  return inv.role;
end
$$;

revoke all on function public.my_role() from public;
revoke all on function public.entrar() from public;
grant execute on function public.my_role() to authenticated;
grant execute on function public.entrar() to authenticated;
grant execute on function public.has_admin() to anon, authenticated;

-- 4) Permissões das tabelas (alguns projetos Supabase não as dão sozinhos)
--    e regras de acesso, que decidem o que cada papel pode fazer
grant usage on schema public to anon, authenticated;
revoke all on public.docs, public.members, public.invites from anon;
grant select, insert, update, delete on public.docs to authenticated;
grant select, update, delete on public.members to authenticated;
grant select, insert, update, delete on public.invites to authenticated;

alter table public.docs enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;

-- tirar as regras antigas (qualquer pessoa podia ler e alterar)
drop policy if exists "app ler" on public.docs;
drop policy if exists "app inserir" on public.docs;
drop policy if exists "app atualizar" on public.docs;
drop policy if exists "app apagar" on public.docs;
drop policy if exists "docs ler" on public.docs;
drop policy if exists "docs inserir" on public.docs;
drop policy if exists "docs atualizar" on public.docs;
drop policy if exists "docs apagar" on public.docs;

create policy "docs ler" on public.docs for select to authenticated
  using (public.my_role() is not null);
create policy "docs inserir" on public.docs for insert to authenticated
  with check (public.my_role() in ('admin','tecnica'));
create policy "docs atualizar" on public.docs for update to authenticated
  using (public.my_role() in ('admin','tecnica')) with check (public.my_role() in ('admin','tecnica'));
create policy "docs apagar" on public.docs for delete to authenticated
  using (public.my_role() in ('admin','tecnica'));

drop policy if exists "membros ler" on public.members;
drop policy if exists "membros alterar" on public.members;
drop policy if exists "membros apagar" on public.members;
create policy "membros ler" on public.members for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin');
-- o admin muda papéis e remove acessos, mas não mexe em admins (nem em si próprio)
create policy "membros alterar" on public.members for update to authenticated
  using (public.my_role() = 'admin' and role <> 'admin')
  with check (public.my_role() = 'admin' and role in ('admin','tecnica','jogadora'));
create policy "membros apagar" on public.members for delete to authenticated
  using (public.my_role() = 'admin' and role <> 'admin');

drop policy if exists "convites admin" on public.invites;
create policy "convites admin" on public.invites for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- 5) Só se pode criar conta com um email que o administrador adicionou em "Gerir contas"
--    (exceto a primeira conta, que fica administrador).
--    Depois de correr, ligar em Authentication -> Auth Hooks -> Before User Created -> hook_so_convidados.
create or replace function public.hook_so_convidados(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare em text := lower(event->'user'->>'email');
begin
  if not exists (select 1 from public.members where role = 'admin') then return '{}'::jsonb; end if;
  if exists (select 1 from public.invites where email = em) then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object('message', 'Só o administrador pode criar contas.', 'http_code', 403));
end $$;
do $$ begin
  grant execute on function public.hook_so_convidados(jsonb) to supabase_auth_admin;
exception when undefined_object then null; end $$;
revoke execute on function public.hook_so_convidados(jsonb) from authenticated, anon, public;

-- 6) Proteções extra
-- 6a) A conta de administrador só se cria uma vez (mesmo que um dia seja apagada)
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config (key, value)
  select 'admin_criado', '1' where exists (select 1 from public.members where role = 'admin')
  on conflict (key) do nothing;

create or replace function public.has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_config where key = 'admin_criado')
      or exists (select 1 from public.members where role = 'admin')
$$;

create or replace function public.entrar() returns text
language plpgsql security definer set search_path = public as $$
declare
  r text;
  em text;
  inv public.invites%rowtype;
begin
  if auth.uid() is null then return null; end if;
  select role into r from public.members where user_id = auth.uid();
  if r is not null then return r; end if;
  select lower(email) into em from auth.users where id = auth.uid();
  perform pg_advisory_xact_lock(hashtext('fcr-entrar'));
  if not exists (select 1 from public.app_config where key = 'admin_criado')
     and not exists (select 1 from public.members where role = 'admin') then
    insert into public.members (user_id, email, name, role)
    values (auth.uid(), em, coalesce((select raw_user_meta_data->>'name' from auth.users where id = auth.uid()), ''), 'admin');
    insert into public.app_config (key, value) values ('admin_criado', '1') on conflict (key) do nothing;
    return 'admin';
  end if;
  select * into inv from public.invites where email = em;
  if not found then return null; end if;
  insert into public.members (user_id, email, name, role) values (auth.uid(), em, inv.name, inv.role);
  delete from public.invites where email = em;
  return inv.role;
end
$$;

create or replace function public.hook_so_convidados(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare em text := lower(event->'user'->>'email');
begin
  if not exists (select 1 from public.app_config where key = 'admin_criado')
     and not exists (select 1 from public.members where role = 'admin') then return '{}'::jsonb; end if;
  if exists (select 1 from public.invites where email = em) then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object('message', 'Só o administrador pode criar contas.', 'http_code', 403));
end $$;
revoke all on function public.entrar() from public;
grant execute on function public.entrar() to authenticated;
grant execute on function public.has_admin() to anon, authenticated;
revoke execute on function public.hook_so_convidados(jsonb) from authenticated, anon, public;

-- 6b) Limites: só os caminhos que a app usa, no máximo 1,5 MB por registo e 300 registos
alter table public.docs add column if not exists updated_by uuid default auth.uid();
do $$ begin
  alter table public.docs add constraint docs_caminho check (path ~ '^(app/state|brand/logo|photos/[A-Za-z0-9_-]{1,60})$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.docs add constraint docs_tamanho check (octet_length(data::text) <= 1500000);
exception when duplicate_object then null; end $$;
create or replace function public.docs_limite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.docs) >= 300 then
    raise exception 'Limite de registos atingido';
  end if;
  return new;
end $$;
drop trigger if exists docs_limite on public.docs;
create trigger docs_limite before insert on public.docs for each row execute function public.docs_limite();

-- 6c) Histórico: guarda a versão anterior antes de cada alteração (uma por sessão de edição de 10 min),
--     com quem a substituiu. Só o administrador vê e repõe.
create table if not exists public.docs_history (
  id bigserial primary key,
  path text not null,
  data jsonb not null,
  saved_at timestamptz,
  saved_by uuid,
  replaced_at timestamptz not null default now(),
  replaced_by uuid,
  replaced_by_email text
);
create index if not exists docs_history_path on public.docs_history (path, id desc);
alter table public.docs_history enable row level security;
revoke all on public.docs_history from anon, authenticated;
grant select on public.docs_history to authenticated;
drop policy if exists "historico admin" on public.docs_history;
create policy "historico admin" on public.docs_history for select to authenticated
  using (public.my_role() = 'admin');

create or replace function public.docs_guardar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := auth.uid();
    if new.data is not distinct from old.data then return new; end if;
  end if;
  if not exists (select 1 from public.docs_history
                 where path = old.path and replaced_at > now() - interval '10 minutes'
                   and replaced_by is not distinct from auth.uid()) then
    insert into public.docs_history (path, data, saved_at, saved_by, replaced_by, replaced_by_email)
    values (old.path, old.data, old.updated_at, old.updated_by, auth.uid(),
            (select email from public.members where user_id = auth.uid()));
    delete from public.docs_history
     where path = old.path
       and id not in (select id from public.docs_history where path = old.path order by id desc
                      limit case when old.path = 'app/state' then 60 else 5 end);
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists docs_historico on public.docs;
create trigger docs_historico before update or delete on public.docs
  for each row execute function public.docs_guardar_historico();
