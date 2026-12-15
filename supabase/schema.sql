-- ============================================================
-- CHESS ARENA — SISTEMA RANQUEADO (Supabase)
-- Execute este arquivo no SQL Editor do seu projeto Supabase.
-- Pontuação: vitória vs humano = 3 | vs bot = 2 | empate = 1
-- ============================================================

-- 1) Tabela de perfis / ranking
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text,
  points      integer not null default 0,
  wins        integer not null default 0,
  draws       integer not null default 0,
  losses      integer not null default 0,
  games       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 2) Row Level Security
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_all"   on public.profiles;
drop policy if exists "profiles_insert_own"   on public.profiles;
drop policy if exists "profiles_update_own"   on public.profiles;

-- Leitura liberada para usuários logados (leaderboard; contém só nome/pontos).
create policy "profiles_select_all"
  on public.profiles for select
  to authenticated
  using (true);

-- Cada usuário só cria o próprio perfil.
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

-- Cada usuário só altera o próprio perfil.
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2.1) Permissões de tabela para o PostgREST / supabase-js.
-- Sem estes GRANTs as consultas retornam "permission denied for table profiles"
-- (código 42501), mesmo com as políticas de RLS acima.
grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;

-- 2.2) Backfill: cria perfis para contas antigas que ainda não têm registro.
insert into public.profiles (id, username)
select
  u.id,
  btrim(coalesce(
    nullif(u.raw_user_meta_data ->> 'username', ''),
    split_part(coalesce(u.email, 'jogador'), '@', 1)
  ))
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- 2.3) Coluna normalizada do username (case-insensitive e sem espaços nas pontas).
alter table public.profiles
  add column if not exists username_norm text
  generated always as (lower(btrim(username))) stored;

-- 2.4) Índice único de username. Só é criado se não houver duplicados;
-- caso existam, o script avisa e você deve resolvê-los e reexecutar.
do $$
declare
  duplicados integer;
begin
  select count(*) into duplicados
  from (
    select username_norm
    from public.profiles
    where username_norm is not null
    group by username_norm
    having count(*) > 1
  ) d;

  if duplicados > 0 then
    raise notice 'Existem % username(s) duplicado(s). Resolva-os e reexecute este script para criar o indice unico.', duplicados;
  else
    create unique index if not exists profiles_username_norm_key
      on public.profiles (username_norm);
  end if;
end $$;

-- 3) Cria o perfil automaticamente no cadastro
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    btrim(coalesce(
      nullif(new.raw_user_meta_data ->> 'username', ''),
      split_part(coalesce(new.email, 'jogador'), '@', 1)
    ))
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4) Registra um resultado de forma atômica e devolve o perfil atualizado.
--    tipos aceitos: vitoria_humano | vitoria_bot | empate | derrota
create or replace function public.registrar_resultado(tipo text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  perfil  public.profiles;
  delta   integer;
  vitoria boolean := false;
  empate  boolean := false;
  derrota boolean := false;
begin
  if uid is null then
    raise exception 'Usuário não autenticado.';
  end if;

  case tipo
    when 'vitoria_humano' then delta := 3; vitoria := true;
    when 'vitoria_bot'    then delta := 2; vitoria := true;
    when 'empate'         then delta := 1; empate := true;
    when 'derrota'        then delta := 0; derrota := true;
    else
      raise exception 'Tipo de resultado inválido: %', tipo;
  end case;

  -- Garante que o perfil exista (caso a trigger não tenha rodado).
  insert into public.profiles (id, username)
  values (uid, 'Jogador-' || substr(uid::text, 1, 6))
  on conflict (id) do nothing;

  update public.profiles
     set points     = points + delta,
         wins       = wins   + case when vitoria then 1 else 0 end,
         draws      = draws  + case when empate  then 1 else 0 end,
         losses     = losses + case when derrota then 1 else 0 end,
         games      = games  + 1,
         updated_at = now()
   where id = uid
  returning * into perfil;

  return perfil;
end;
$$;

grant execute on function public.registrar_resultado(text) to authenticated;

-- ============================================================
-- Pronto! A partir daqui o app grava pontos automaticamente.
-- ============================================================
