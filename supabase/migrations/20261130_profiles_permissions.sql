-- Requires PostgreSQL 15+ for security_invoker views.
-- Supabase role-specific grants are applied only when those roles exist.
do $$
begin
  if current_setting('server_version_num')::integer < 150000 then
    raise exception '20261130_profiles_permissions.sql requires PostgreSQL 15 or newer.';
  end if;
end
$$;

alter table public.profiles enable row level security;

revoke all on table public.profiles from public;
revoke select (
  id,
  username,
  full_name,
  avatar_url,
  bio,
  role,
  home_locality_id,
  is_verified_reporter,
  is_suspended,
  followers_count,
  created_at,
  updated_at,
  email,
  role_slug
) on table public.profiles from public;
revoke update (
  id,
  username,
  full_name,
  avatar_url,
  bio,
  role,
  home_locality_id,
  is_verified_reporter,
  is_suspended,
  followers_count,
  created_at,
  updated_at,
  email,
  role_slug
) on table public.profiles from public;
revoke insert (
  id,
  username,
  full_name,
  avatar_url,
  bio,
  role,
  home_locality_id,
  is_verified_reporter,
  is_suspended,
  followers_count,
  created_at,
  updated_at,
  email,
  role_slug
) on table public.profiles from public;

-- The governance endpoint is the only application UPDATE operation on profiles.
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (
      select 1 from pg_catalog.pg_roles where rolname = role_name
    ) then
      execute format('revoke all on table public.profiles from %I', role_name);
      execute format(
        'revoke select (id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at, updated_at, email, role_slug) on table public.profiles from %I',
        role_name
      );
      execute format(
        'revoke update (id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at, updated_at, email, role_slug) on table public.profiles from %I',
        role_name
      );
      execute format(
        'revoke insert (id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at, updated_at, email, role_slug) on table public.profiles from %I',
        role_name
      );
      if role_name = 'anon' then
        execute format(
          'grant select (id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, followers_count, created_at) on table public.profiles to %I',
          role_name
        );
      else
        execute format(
          'grant select (id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at) on table public.profiles to %I',
          role_name
        );
        execute format(
          'grant update (role, is_verified_reporter, is_suspended) on table public.profiles to %I',
          role_name
        );
      end if;
    end if;
  end loop;
end
$$;

drop policy if exists "Profiles public read" on public.profiles;
drop policy if exists "Profiles scoped read" on public.profiles;
create policy "Profiles scoped read" on public.profiles
  for select
  using (
    auth.uid() = id
    or public.is_website_manager(auth.uid())
    or (
      is_suspended = false
      and (
        (
          public.is_editorial_staff(auth.uid())
          and role in ('correspondent', 'journalist', 'editor', 'admin')
        )
        or is_verified_reporter = true
        or exists (
          select 1
          from public.posts p
          where p.author_id = profiles.id
            and p.moderation_status = 'approved'
        )
        or exists (
          select 1
          from public.comments c
          join public.posts p on p.id = c.post_id
          where c.author_id = profiles.id
            and c.is_hidden = false
            and p.moderation_status = 'approved'
        )
      )
    )
  );

create or replace function public.is_public_reporter_profile(candidate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = candidate_id
      and p.is_verified_reporter = true
      and p.is_suspended = false
  );
$$;

-- Expose only public-directory eligibility, not the suspension field itself.
revoke all on function public.is_public_reporter_profile(uuid) from public;
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (
      select 1 from pg_catalog.pg_roles where rolname = role_name
    ) then
      execute format(
        'revoke all on function public.is_public_reporter_profile(uuid) from %I',
        role_name
      );
      execute format(
        'grant execute on function public.is_public_reporter_profile(uuid) to %I',
        role_name
      );
    end if;
  end loop;
end
$$;

create or replace view public.public_reporter_profiles
with (security_invoker = true)
as
select
  id,
  username,
  full_name,
  avatar_url,
  bio,
  role,
  home_locality_id,
  is_verified_reporter,
  followers_count,
  created_at
from public.profiles
where is_verified_reporter = true
  and public.is_public_reporter_profile(id);

revoke all on table public.public_reporter_profiles from public;
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (
      select 1 from pg_catalog.pg_roles where rolname = role_name
    ) then
      execute format(
        'revoke all on table public.public_reporter_profiles from %I',
        role_name
      );
      execute format(
        'grant select on table public.public_reporter_profiles to %I',
        role_name
      );
    end if;
  end loop;
end
$$;

drop policy if exists "Follows manage self" on public.user_follows;
create policy "Follows manage self" on public.user_follows
  for all
  using (auth.uid() = follower_id)
  with check (
    auth.uid() = follower_id
    and exists (
      select 1
      from public.profiles reporter
      where reporter.id = target_profile_id
        and reporter.is_verified_reporter = true
        and reporter.is_suspended = false
    )
  );
