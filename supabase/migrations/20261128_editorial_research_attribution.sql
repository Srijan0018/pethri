-- =============================================================================
-- Pethri Editorial Research, Source Attribution & Bilingual Schema Migration
-- =============================================================================
-- Safe, non-destructive, idempotent SQL migration.
-- Adds verified source attribution, publication dates, bilingual language tags,
-- editorial classification (REAL / SAMPLE / UNVERIFIED), and nullable editorial
-- desk authorship for researched Karavali dispatches.
-- =============================================================================

-- 1. Localities additive columns (preserve existing 7 localities & UUIDs)
alter table public.localities
  add column if not exists name_kn text,
  add column if not exists is_primary boolean not null default false;

-- 2. Posts: allow researched draft posts without a bound user account
alter table public.posts
  alter column author_id drop not null;

-- 3. Posts: bilingual, origin & source-attribution fields
alter table public.posts
  add column if not exists headline_kn text,
  add column if not exists body_kn text,
  add column if not exists content_origin text not null default 'real',
  add column if not exists source_attribution text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists archived_at timestamptz,
  add column if not exists source_url text,
  add column if not exists publisher_name text,
  add column if not exists original_published_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists content_language text not null default 'en',
  add column if not exists editorial_classification text not null default 'REAL',
  add column if not exists needs_url_verification boolean not null default false,
  add column if not exists source_lookup_query text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'posts_content_language_check'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_content_language_check
      check (content_language in ('en', 'kn', 'bilingual'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'posts_editorial_classification_check'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_editorial_classification_check
      check (editorial_classification in ('REAL', 'SAMPLE', 'UNVERIFIED'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'posts_content_origin_check'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_content_origin_check
      check (content_origin in ('real', 'sample'));
  end if;
end $$;

create index if not exists idx_posts_editorial_classification
  on public.posts(editorial_classification, moderation_status);

create index if not exists idx_posts_source_url
  on public.posts(source_url)
  where source_url is not null;

create index if not exists idx_posts_publisher_published
  on public.posts(publisher_name, original_published_at desc);

-- 4. Businesses: verified website & source provenance
alter table public.businesses
  add column if not exists website_url text,
  add column if not exists source_url text,
  add column if not exists verified_at timestamptz,
  add column if not exists content_origin text not null default 'real';

-- 5. Local Events: full schedule & official source URL
alter table public.local_events
  add column if not exists description text,
  add column if not exists ends_at timestamptz,
  add column if not exists image_url text,
  add column if not exists status text not null default 'published',
  add column if not exists source_url text,
  add column if not exists publisher_name text,
  add column if not exists content_origin text not null default 'real';

-- 6. Announcements / Civic Advisories: official bulletin attribution
alter table public.announcements
  add column if not exists source_url text,
  add column if not exists published_at timestamptz,
  add column if not exists content_origin text not null default 'real';

-- 7. Keep strict citizen/staff trust-tier trigger, while permitting trusted
--    service_role / postgres migrations and CLI seed scripts to create
--    curated draft records cleanly.
create or replace function public.enforce_submission_trust_tier()
returns trigger
language plpgsql
security definer
as $$
begin
  if auth.uid() is null and (
    current_setting('request.jwt.claim.role', true) = 'service_role'
    or current_user in ('postgres', 'supabase_admin')
  ) then
    if new.share_precise_location = false then
      new.precise_lat := null;
      new.precise_lng := null;
    end if;
    return new;
  end if;

  if not public.is_editorial_staff(auth.uid()) then
    new.source_kind := 'citizen';
    new.verification_tier := 'community';
    new.moderation_status := 'pending';
    new.is_breaking := false;
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.verified_at := null;
  end if;

  if new.share_precise_location = false then
    new.precise_lat := null;
    new.precise_lng := null;
  end if;
  return new;
end;
$$;
