-- Depends on 20261129_two_stage_editorial_workflow.sql,
-- 20261130_profiles_permissions.sql, and
-- 20261201090000_api_privileges_and_policy_hardening.sql.
-- Replaces the profile policy's caller-privileged comments subquery with a
-- boolean-only helper. No comments column grants or comments RLS policies change.

do $$
declare
  profile_policy text;
  comments_policy text;
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.comments') is null
     or to_regclass('public.posts') is null then
    raise exception 'Profile/comment visibility migration prerequisites are missing.';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'posts'
      and column_name = 'editorial_classification'
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'posts'
      and column_name = 'needs_url_verification'
  ) then
    raise exception 'Two-stage editorial workflow columns are missing; apply that migration first.';
  end if;

  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    raise exception 'Expected controlled function owner role "postgres" is missing.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('profiles', 'comments')
      and c.relrowsecurity
    group by n.nspname
    having count(*) = 2
  ) then
    raise exception 'RLS must already be enabled on public.profiles and public.comments.';
  end if;

  select pg_catalog.pg_get_expr(p.polqual, p.polrelid)
    into profile_policy
  from pg_catalog.pg_policy p
  where p.polrelid = 'public.profiles'::regclass
    and p.polname = 'Profiles scoped read'
    and p.polcmd = 'r';

  if profile_policy is null then
    raise exception 'Required SELECT policy "Profiles scoped read" is missing; apply its prerequisite migration first.';
  end if;

  if not (
    (
      position('comments' in profile_policy) > 0
      and position('is_hidden' in profile_policy) > 0
    )
    or position('profile_has_public_comment' in profile_policy) > 0
  ) then
    raise exception 'The profile policy does not contain the expected comments-visibility dependency.';
  end if;

  select pg_catalog.pg_get_expr(p.polqual, p.polrelid)
    into comments_policy
  from pg_catalog.pg_policy p
  where p.polrelid = 'public.comments'::regclass
    and p.polname = 'Comments read'
    and p.polcmd = 'r';

  if comments_policy is null
     or position('is_hidden' in comments_policy) = 0
     or position('moderation_status' in comments_policy) = 0 then
    raise exception 'The secured "Comments read" policy from 20261201090000 is missing; apply and verify that prerequisite first.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policy p
    where p.polrelid = 'public.posts'::regclass
      and p.polname = 'Posts publication source guard'
      and p.polcmd = 'r'
      and not p.polpermissive
  ) then
    raise exception 'The restrictive Posts publication source guard is missing; apply the two-stage editorial workflow first.';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policy p
    where p.polrelid = 'public.profiles'::regclass
      and p.polpermissive
      and p.polcmd in ('r', '*')
      and p.polname not in ('Profiles public read', 'Profiles scoped read')
  ) then
    raise exception 'Unexpected permissive SELECT policy on profiles; audit it before applying this migration.';
  end if;

  if not has_column_privilege('anon', 'public.posts', 'id', 'SELECT')
     or not has_column_privilege('anon', 'public.posts', 'moderation_status', 'SELECT')
     or not has_column_privilege('authenticated', 'public.posts', 'id', 'SELECT')
     or not has_column_privilege('authenticated', 'public.posts', 'moderation_status', 'SELECT') then
    raise exception 'The existing Comments read policy requires SELECT on posts.id and posts.moderation_status for anon and authenticated.';
  end if;
end
$$;

create or replace function public.profile_has_public_comment(candidate_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.comments as c
    join public.posts as p on p.id = c.post_id
    join public.profiles as candidate on candidate.id = c.author_id
    where c.author_id = candidate_profile_id
      and c.is_hidden = false
      and p.moderation_status = 'approved'
      and coalesce(p.editorial_classification, 'UNVERIFIED')
        not in ('UNVERIFIED', 'SAMPLE')
      and coalesce(p.needs_url_verification, true) = false
      and candidate.is_suspended = false
  );
$$;

-- Supabase's postgres owner intentionally bypasses RLS inside this narrowly
-- scoped boolean check, preventing policy recursion without exposing rows.
alter function public.profile_has_public_comment(uuid) owner to postgres;
revoke all on function public.profile_has_public_comment(uuid) from public;
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if not exists (
      select 1 from pg_catalog.pg_roles where rolname = role_name
    ) then
      raise exception 'Required Supabase API role "%" is missing.', role_name;
    end if;

    execute format(
      'revoke all on function public.profile_has_public_comment(uuid) from %I',
      role_name
    );
    execute format(
      'grant execute on function public.profile_has_public_comment(uuid) to %I',
      role_name
    );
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
        or public.profile_has_public_comment(profiles.id)
      )
    )
  );
