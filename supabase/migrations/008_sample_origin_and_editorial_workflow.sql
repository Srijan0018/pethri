-- Pethri.com Migration 008: Sample Origin Tracking, Editorial Workflow & Directory Governance
-- Additive & idempotent: preserves all existing migrations, tables, triggers, and RLS policies.

-- 1. Extend moderation_status enum to support 'draft' (unpublished) and 'archived'
alter type public.moderation_status add value if not exists 'draft';
alter type public.moderation_status add value if not exists 'archived';

-- 2. Add content_origin ('sample' vs 'real') to public content tables
alter table public.posts
  add column if not exists content_origin text not null default 'real'
    check (content_origin in ('sample', 'real')),
  add column if not exists source_attribution text,
  add column if not exists tags text[] not null default '{}'::text[],
  add column if not exists archived_at timestamptz;

alter table public.local_events
  add column if not exists content_origin text not null default 'real'
    check (content_origin in ('sample', 'real'));

alter table public.businesses
  add column if not exists content_origin text not null default 'real'
    check (content_origin in ('sample', 'real'));

alter table public.announcements
  add column if not exists content_origin text not null default 'real'
    check (content_origin in ('sample', 'real'));

-- 3. Allow sample posts without creating fake auth.users accounts
alter table public.posts
  alter column author_id drop not null;

alter table public.posts
  drop constraint if exists posts_real_author_required;
alter table public.posts
  add constraint posts_real_author_required
  check (content_origin = 'sample' or author_id is not null);

-- 4. Guard against accidentally marking sample articles as verified journalism
create or replace function public.enforce_sample_content_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.content_origin = 'sample' and new.verification_tier = 'verified' then
    new.verification_tier := 'community';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_sample_content_guard on public.posts;
create trigger trg_enforce_sample_content_guard
  before insert or update on public.posts
  for each row execute function public.enforce_sample_content_guard();

-- 5. Indexes for fast filtering by content_origin and moderation_status
create index if not exists idx_posts_origin_status_created
  on public.posts(content_origin, moderation_status, created_at desc);
create index if not exists idx_local_events_origin_status
  on public.local_events(content_origin, status, starts_at);
create index if not exists idx_businesses_origin_locality
  on public.businesses(content_origin, locality_id);
create index if not exists idx_announcements_origin_created
  on public.announcements(content_origin, created_at desc);

-- 6. Ensure editorial staff can manage businesses & sample cleanup via RLS
drop policy if exists "Businesses editorial write" on public.businesses;
create policy "Businesses editorial write" on public.businesses
  for all using (public.is_editorial_staff(auth.uid()))
  with check (public.is_editorial_staff(auth.uid()));
