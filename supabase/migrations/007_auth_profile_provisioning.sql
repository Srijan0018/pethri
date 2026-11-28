-- Pethri.com Migration 007: Automatic Auth User -> Public Profile Provisioning
-- Additive & idempotent: never drops tables, never modifies existing rows,
-- and strictly enforces the default 'citizen' role on registration.

-- Ensure role_slug defaults to 'citizen' to match 006 RLS self-insert policy
alter table public.profiles
  alter column role_slug set default 'citizen';

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_base text;
  clean_base text;
  candidate_username text;
  display_name text;
begin
  -- Derive a safe username; never trust metadata for roles or privileges
  raw_base := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'member'
  );

  clean_base := regexp_replace(lower(raw_base), '[^a-z0-9_]+', '_', 'g');
  clean_base := trim(both '_' from clean_base);
  if clean_base = '' then
    clean_base := 'member';
  end if;
  clean_base := left(clean_base, 24);

  -- Guarantee uniqueness if the base username is already taken
  if exists (select 1 from public.profiles where username = clean_base) then
    candidate_username := clean_base || '_' || left(replace(new.id::text, '-', ''), 6);
  else
    candidate_username := clean_base;
  end if;

  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Pethri Member'
  );

  insert into public.profiles (
    id,
    username,
    full_name,
    email,
    role,
    role_slug,
    is_verified_reporter,
    is_suspended
  )
  values (
    new.id,
    candidate_username,
    left(display_name, 120),
    new.email,
    'citizen'::public.user_role,
    'citizen',
    false,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

do $$
begin
  if to_regclass('auth.users') is not null then
    execute 'drop trigger if exists trg_on_auth_user_created on auth.users';
    execute 'create trigger trg_on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user()';
  end if;
end $$;
