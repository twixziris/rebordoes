-- FC Rebordões · Gestão: disponibilidade das jogadoras e notificações.
-- Correr DEPOIS do supabase-setup.sql. No Supabase: SQL Editor -> New query -> colar tudo -> Run.
-- Pode correr-se mais do que uma vez: não apaga dados.

-- 1) Cada conta pode ficar ligada a uma jogadora do plantel (o admin liga em "Contas da equipa")
alter table public.members add column if not exists jogadora text
  check (jogadora is null or jogadora ~ '^[A-Za-z0-9_-]{1,60}$');

-- jogadora ligada à conta que está a usar a app
create or replace function public.minha_jogadora() returns text
language sql stable security definer set search_path = public as $$
  select jogadora from public.members where user_id = auth.uid()
$$;
revoke all on function public.minha_jogadora() from public;
grant execute on function public.minha_jogadora() to authenticated;

-- 2) Disponibilidade: "Vou", "Não vou" ou "Talvez" em cada jogo e treino
create table if not exists public.disponibilidade (
  evento text not null check (evento ~ '^[A-Za-z0-9_-]{1,60}$'),
  jogadora text not null check (jogadora ~ '^[A-Za-z0-9_-]{1,60}$'),
  resposta text not null check (resposta in ('vou','nao','talvez')),
  user_id uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (evento, jogadora)
);
alter table public.disponibilidade enable row level security;
revoke all on public.disponibilidade from anon;
grant select, insert, update, delete on public.disponibilidade to authenticated;

drop policy if exists "disp ler" on public.disponibilidade;
drop policy if exists "disp inserir" on public.disponibilidade;
drop policy if exists "disp atualizar" on public.disponibilidade;
drop policy if exists "disp apagar" on public.disponibilidade;
-- todas as contas da equipa veem as respostas
create policy "disp ler" on public.disponibilidade for select to authenticated
  using (public.my_role() is not null);
-- cada jogadora só responde por si; a equipa técnica pode responder por qualquer uma
create policy "disp inserir" on public.disponibilidade for insert to authenticated
  with check (public.my_role() in ('admin','tecnica') or (public.my_role() = 'jogadora' and jogadora = public.minha_jogadora()));
create policy "disp atualizar" on public.disponibilidade for update to authenticated
  using (public.my_role() in ('admin','tecnica') or (public.my_role() = 'jogadora' and jogadora = public.minha_jogadora()))
  with check (public.my_role() in ('admin','tecnica') or (public.my_role() = 'jogadora' and jogadora = public.minha_jogadora()));
create policy "disp apagar" on public.disponibilidade for delete to authenticated
  using (public.my_role() in ('admin','tecnica') or (public.my_role() = 'jogadora' and jogadora = public.minha_jogadora()));

create or replace function public.disp_carimbo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid(); new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.disponibilidade) >= 20000 then
    raise exception 'Limite de respostas atingido';
  end if;
  return new;
end $$;
drop trigger if exists disp_carimbo on public.disponibilidade;
create trigger disp_carimbo before insert or update on public.disponibilidade
  for each row execute function public.disp_carimbo();

-- 3) Notificações: cada telemóvel que as ativa fica registado aqui
create table if not exists public.push_subs (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 1000),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sub jsonb not null check (octet_length(sub::text) < 4000),
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon;
grant select, insert, update, delete on public.push_subs to authenticated;
drop policy if exists "push meu" on public.push_subs;
create policy "push meu" on public.push_subs for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.my_role() is not null);

create or replace function public.push_limite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.push_subs where user_id = auth.uid()) >= 10 then
    delete from public.push_subs where endpoint in
      (select endpoint from public.push_subs where user_id = auth.uid() order by created_at limit 1);
  end if;
  return new;
end $$;
drop trigger if exists push_limite on public.push_subs;
create trigger push_limite before insert on public.push_subs
  for each row execute function public.push_limite();

-- 4) O administrador pode ligar a sua própria conta a uma ficha do plantel (ex.: é delegado)
drop policy if exists "membros ligar a minha ficha" on public.members;
create policy "membros ligar a minha ficha" on public.members for update to authenticated
  using (user_id = auth.uid() and public.my_role() = 'admin')
  with check (user_id = auth.uid() and role = 'admin');

-- 5) A função "notificar" usa a chave de serviço: precisa de ler as inscrições, os membros e o estado da app
grant usage on schema public to service_role;
grant select, delete on public.push_subs to service_role;
grant select on public.members to service_role;
grant select on public.docs to service_role;

-- 6) Mais administradores (ex.: o presidente): o admin pode criar contas de administrador e promover alguém a administrador
alter table public.invites drop constraint if exists invites_role_check;
alter table public.invites add constraint invites_role_check check (role in ('admin','tecnica','jogadora'));
drop policy if exists "membros alterar" on public.members;
create policy "membros alterar" on public.members for update to authenticated
  using (public.my_role() = 'admin' and role <> 'admin')
  with check (public.my_role() = 'admin' and role in ('admin','tecnica','jogadora'));
