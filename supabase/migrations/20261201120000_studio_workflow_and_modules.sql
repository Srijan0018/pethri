-- =============================================================================
-- Pethri Studio: Three Source Types, Granular RBAC, Tips Inbox, Media Library,
-- Comment Moderation, Verification Invalidation & Audit Visibility
-- =============================================================================
-- Additive, non-destructive migration. Review and apply after 20261129,
-- 20261130_profiles_permissions, 20261130190000, and 20261201090000.
-- Never disables RLS or weakens existing public read guards.
-- =============================================================================

-- 1. Three Source Types + Developing News on public.posts
alter table public.posts
  add column if not exists source_type text not null default 'external_article',
  add column if not exists source_details jsonb not null default '{}'::jsonb,
  add column if not exists is_developing boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'posts_source_type_check'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_source_type_check
      check (source_type in ('external_article', 'original_reporting', 'official_source'));
  end if;
end $$;

-- Column-scoped INSERT & UPDATE additions for authenticated staff workflows
grant insert (source_type, source_details, is_developing)
  on table public.posts to authenticated;

grant update (
  headline, headline_kn, body, body_kn, locality_id, category, category_slug,
  format, source_attribution, publisher_name, original_published_at,
  content_language, editorial_classification, tags, is_breaking, is_developing,
  source_type, source_details, moderation_status, moderation_notes,
  reviewed_by, reviewed_at, archived_at, updated_at
) on table public.posts to authenticated;

-- 2. Granular Reporter/Editor Permissions
alter table public.reporter_permissions
  add column if not exists can_verify_sources boolean not null default false,
  add column if not exists can_edit_all_articles boolean not null default false;

grant select (can_verify_sources, can_edit_all_articles)
  on table public.reporter_permissions to authenticated;
grant insert (can_verify_sources, can_edit_all_articles)
  on table public.reporter_permissions to authenticated;
grant update (can_verify_sources, can_edit_all_articles)
  on table public.reporter_permissions to authenticated;

-- Helper checking editorial verify permission (editor/admin or explicit grant)
create or replace function public.can_verify_editorial_sources(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid
      and p.is_suspended = false
      and (
        p.role in ('editor', 'admin')
        or exists (
          select 1 from public.reporter_permissions rp
          where rp.profile_id = p.id
            and rp.can_verify_sources = true
        )
      )
  );
$$;

-- Helper checking direct or HTTPS document URLs
create or replace function public.is_valid_https_url(candidate_url text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    length(candidate_url) <= 2048
      and candidate_url ~* '^https://([a-z0-9-]+\.)+[a-z0-9-]{2,}(:443)?(/[^\s]*)?$'
      and candidate_url !~* '^https://([0-9]{1,3}\.){3}[0-9]{1,3}(/|$)',
    false
  );
$$;

-- 3. Update verify_post_source() to support External Article, Original Reporting & Official Source
create or replace function public.verify_post_source(
  p_post_id uuid,
  p_source_url text,
  p_evidence_note text,
  p_confirmed boolean,
  p_source_type text default 'external_article',
  p_source_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  post_status public.moderation_status;
  post_origin text;
  previous_flag text;
  clean_type text;
  clean_url text;
  clean_details jsonb;
begin
  if auth.uid() is null then
    raise exception 'An authenticated editorial session is required.';
  end if;
  if not public.can_verify_editorial_sources(auth.uid()) then
    raise exception 'Active source verification permission is required.';
  end if;
  if p_confirmed is not true then
    raise exception 'Confirm that you reviewed the source and checked its key claims.';
  end if;

  clean_type := coalesce(nullif(btrim(p_source_type), ''), 'external_article');
  if clean_type not in ('external_article', 'original_reporting', 'official_source') then
    raise exception 'Source type must be external_article, original_reporting, or official_source.';
  end if;

  clean_url := nullif(btrim(coalesce(p_source_url, '')), '');
  clean_details := coalesce(p_source_details, '{}'::jsonb);

  if length(btrim(coalesce(p_evidence_note, ''))) < 20
     or length(btrim(coalesce(p_evidence_note, ''))) > 2000 then
    raise exception 'A substantive evidence note between 20 and 2000 characters is required.';
  end if;

  if clean_type = 'external_article' then
    if not public.is_direct_editorial_source_url(clean_url) then
      raise exception 'A direct HTTPS article permalink (not a homepage) is required for external articles.';
    end if;
  elsif clean_type = 'original_reporting' then
    if length(btrim(coalesce(clean_details->>'reporterName', ''))) < 2 then
      raise exception 'Reporter name is required for original Pethri reporting.';
    end if;
    if length(btrim(coalesce(clean_details->>'reportingNotes', '') || coalesce(clean_details->>'fieldObservations', '') || coalesce(clean_details->>'interviewDetails', ''))) < 10 then
      raise exception 'Reporting notes, field observations, or interview details are required for original reporting.';
    end if;
    if clean_url is not null and not public.is_valid_https_url(clean_url) then
      raise exception 'Optional reference URL must be a valid HTTPS link.';
    end if;
  elsif clean_type = 'official_source' then
    if length(btrim(coalesce(clean_details->>'issuingOrganisation', ''))) < 2 then
      raise exception 'Issuing organisation is required for official sources.';
    end if;
    if clean_url is not null and not public.is_valid_https_url(clean_url) then
      raise exception 'Official source URL must be a valid HTTPS link.';
    end if;
    if clean_url is null and length(btrim(coalesce(clean_details->>'documentUrl', ''))) = 0 then
      raise exception 'Provide an official HTTPS URL or attach an official notice document.';
    end if;
  end if;

  select p.moderation_status, p.content_origin
    into post_status, post_origin
  from public.posts p
  where p.id = p_post_id
  for update;
  if not found then
    raise exception 'Article not found.';
  end if;
  if post_status not in ('draft', 'pending') or post_origin = 'sample' then
    raise exception 'Only a non-sample draft or pending article can be verified.';
  end if;

  previous_flag := current_setting('app.pethri_source_verification_action', true);
  perform set_config('app.pethri_source_verification_action', 'on', true);
  update public.posts
  set source_type = clean_type,
      source_details = clean_details,
      source_url = clean_url,
      source_evidence_note = btrim(p_evidence_note),
      needs_url_verification = false,
      editorial_classification = 'REAL',
      verification_tier = 'verified',
      verified_by = auth.uid(),
      verified_at = now()
  where id = p_post_id;
  perform set_config(
    'app.pethri_source_verification_action',
    coalesce(previous_flag, ''),
    true
  );

  return p_post_id;
end;
$$;

revoke all on function public.verify_post_source(uuid, text, text, boolean, text, jsonb) from public, anon;
grant execute on function public.verify_post_source(uuid, text, text, boolean, text, jsonb) to authenticated;

-- 4. Update editorial workflow trigger to support 3 source types & auto-invalidate on edits
create or replace function public.enforce_editorial_verification_workflow()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  verification_changed boolean := false;
  content_changed boolean := false;
  current_hash text;
begin
  if tg_op = 'INSERT' then
    if new.moderation_status = 'approved' then
      raise exception 'Articles must be saved as drafts before the separate publish action.';
    end if;
    if new.verified_by is not null
      or new.verified_at is not null
      or new.source_evidence_note is not null
      or new.verified_content_hash is not null
      or new.verification_tier = 'verified' then
      raise exception 'New articles cannot be marked source-verified on creation.';
    end if;
    new.source_type := coalesce(nullif(new.source_type, ''), 'external_article');
    new.source_details := coalesce(new.source_details, '{}'::jsonb);
    new.editorial_classification := case
      when new.content_origin = 'sample' then 'SAMPLE'
      else 'UNVERIFIED'
    end;
    new.needs_url_verification := true;
    return new;
  end if;

  verification_changed :=
    new.source_url is distinct from old.source_url
    or new.source_evidence_note is distinct from old.source_evidence_note
    or new.verified_by is distinct from old.verified_by
    or new.verified_at is distinct from old.verified_at
    or new.verified_content_hash is distinct from old.verified_content_hash
    or new.needs_url_verification is distinct from old.needs_url_verification
    or new.verification_tier is distinct from old.verification_tier
    or new.source_type is distinct from old.source_type
    or new.source_details is distinct from old.source_details;

  content_changed :=
    new.headline is distinct from old.headline
    or new.headline_kn is distinct from old.headline_kn
    or new.body is distinct from old.body
    or new.body_kn is distinct from old.body_kn
    or new.locality_id is distinct from old.locality_id
    or new.category is distinct from old.category
    or new.category_slug is distinct from old.category_slug
    or new.is_breaking is distinct from old.is_breaking
    or new.is_developing is distinct from old.is_developing
    or new.editorial_classification is distinct from old.editorial_classification
    or new.source_attribution is distinct from old.source_attribution
    or new.publisher_name is distinct from old.publisher_name
    or new.original_published_at is distinct from old.original_published_at
    or new.source_type is distinct from old.source_type
    or new.source_details is distinct from old.source_details;

  if verification_changed then
    if current_setting('app.pethri_source_verification_action', true) is distinct from 'on' then
      if old.verified_at is not null and content_changed and new.moderation_status in ('draft', 'pending') then
        -- Editing important fields on an unpublished draft invalidates prior verification
        new.verified_by := null;
        new.verified_at := null;
        new.verified_content_hash := null;
        new.source_evidence_note := null;
        new.needs_url_verification := true;
        new.editorial_classification := 'UNVERIFIED';
        new.verification_tier := 'reviewed';
      else
        raise exception 'Use the explicit Verify Source action to change verification fields.';
      end if;
    else
      if auth.uid() is null or not public.can_verify_editorial_sources(auth.uid()) then
        raise exception 'Active source verification permission is required.';
      end if;
      if new.moderation_status not in ('draft', 'pending') then
        raise exception 'Sources can only be verified while an article is draft or pending review.';
      end if;
      if coalesce(new.editorial_classification, 'UNVERIFIED') in ('UNVERIFIED', 'SAMPLE')
         or coalesce(new.needs_url_verification, true)
         or length(btrim(coalesce(new.source_evidence_note, ''))) < 20
         or new.content_origin = 'sample' then
        raise exception 'Valid source verification classification and evidence are required.';
      end if;
      if new.source_type = 'external_article' and not public.is_direct_editorial_source_url(new.source_url) then
        raise exception 'A direct HTTPS article permalink is required for external articles.';
      end if;

      new.verified_by := auth.uid();
      new.verified_at := now();
      current_hash := md5(jsonb_build_array(
        new.headline,
        new.headline_kn,
        new.body,
        new.body_kn,
        new.locality_id,
        new.category,
        new.category_slug,
        new.source_type,
        new.source_details,
        new.source_url,
        new.source_evidence_note,
        new.editorial_classification,
        new.source_attribution,
        new.publisher_name,
        extract(epoch from new.original_published_at),
        new.is_breaking,
        new.is_developing
      )::text);
      new.verified_content_hash := current_hash;
      new.verification_tier := 'verified';
    end if;
  elsif content_changed and old.verified_at is not null and new.moderation_status in ('draft', 'pending') then
    -- Important content changed after verification: force re-verification
    new.verified_by := null;
    new.verified_at := null;
    new.verified_content_hash := null;
    new.source_evidence_note := null;
    new.needs_url_verification := true;
    new.editorial_classification := 'UNVERIFIED';
    new.verification_tier := 'reviewed';
  end if;

  if old.moderation_status = 'approved' and new.moderation_status = 'approved' then
    if coalesce(new.editorial_classification, 'UNVERIFIED') in ('UNVERIFIED', 'SAMPLE')
       or coalesce(new.needs_url_verification, true) then
      raise exception 'An unverified article cannot remain publicly approved.';
    end if;
    if content_changed or verification_changed then
      raise exception 'Unpublish the article before editing its published content or source verification.';
    end if;
  end if;

  if new.moderation_status = 'approved' and old.moderation_status <> 'approved' then
    if auth.uid() is null
       or public.is_user_suspended(auth.uid())
       or not public.has_reporter_permission(auth.uid(), 'publish') then
      raise exception 'An authenticated actor with active publishing permission is required.';
    end if;
    if coalesce(new.editorial_classification, 'UNVERIFIED') in ('UNVERIFIED', 'SAMPLE')
       or coalesce(new.needs_url_verification, true)
       or new.verified_by is null
       or new.verified_at is null
       or new.verified_content_hash is null
       or length(btrim(coalesce(new.source_evidence_note, ''))) < 20
       or new.content_origin = 'sample' then
      raise exception 'A source-verified, non-sample article is required before publishing.';
    end if;
    if new.source_type = 'external_article' and not public.is_direct_editorial_source_url(new.source_url) then
      raise exception 'A direct HTTPS source article URL is required before publishing external articles.';
    end if;
    if not public.can_verify_editorial_sources(new.verified_by) then
      raise exception 'The source must be verified by an active authorised editor or manager.';
    end if;

    current_hash := md5(jsonb_build_array(
      new.headline,
      new.headline_kn,
      new.body,
      new.body_kn,
      new.locality_id,
      new.category,
      new.category_slug,
      new.source_type,
      new.source_details,
      new.source_url,
      new.source_evidence_note,
      new.editorial_classification,
      new.source_attribution,
      new.publisher_name,
      extract(epoch from new.original_published_at),
      new.is_breaking,
      new.is_developing
    )::text);
    if new.verified_content_hash is distinct from current_hash then
      raise exception 'Article content changed after source verification; verify it again before publishing.';
    end if;
  end if;

  return new;
end;
$$;

-- 5. Media captions, attribution & Media Library read/delete policies (never exposing storage_path)
alter table public.post_media
  add column if not exists caption text,
  add column if not exists attribution text;

grant select (caption, attribution) on table public.post_media to anon, authenticated;
grant insert (caption, attribution) on table public.post_media to authenticated;

alter table public.media_assets
  add column if not exists attribution text,
  add column if not exists file_size_bytes integer;

alter table public.media_assets enable row level security;

drop policy if exists "Media assets staff read" on public.media_assets;
create policy "Media assets staff read"
  on public.media_assets for select to authenticated
  using (
    public.is_editorial_staff(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'media')
    or owner_id = auth.uid()
  );

drop policy if exists "Media assets staff insert" on public.media_assets;
create policy "Media assets staff insert"
  on public.media_assets for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (
      public.is_website_manager(auth.uid())
      or public.has_reporter_permission(auth.uid(), 'media')
    )
  );

drop policy if exists "Media assets staff delete" on public.media_assets;
create policy "Media assets staff delete"
  on public.media_assets for delete to authenticated
  using (
    public.is_website_manager(auth.uid())
    or (
      owner_id = auth.uid()
      and public.has_reporter_permission(auth.uid(), 'media')
    )
  );

grant select (
  id, owner_id, locality_id, public_url, mime_type, media_type,
  visibility, is_official, caption, attribution, file_size_bytes, created_at
) on table public.media_assets to authenticated;
grant insert (attribution, file_size_bytes) on table public.media_assets to authenticated;
grant delete on table public.media_assets to authenticated;

-- 6. News Tips Inbox columns & staff RLS
alter table public.news_tips
  add column if not exists assigned_to uuid references public.profiles(id) on delete set null,
  add column if not exists review_notes text,
  add column if not exists converted_post_id uuid references public.posts(id) on delete set null,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

alter table public.news_tips enable row level security;
alter table public.news_tip_attachments enable row level security;

drop policy if exists "News tips staff or owner read" on public.news_tips;
create policy "News tips staff or owner read"
  on public.news_tips for select to authenticated
  using (
    auth.uid() = submitter_id
    or public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'tip_review')
  );

drop policy if exists "News tips staff update" on public.news_tips;
create policy "News tips staff update"
  on public.news_tips for update to authenticated
  using (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'tip_review')
  )
  with check (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'tip_review')
  );

drop policy if exists "News tip attachments staff read" on public.news_tip_attachments;
create policy "News tip attachments staff read"
  on public.news_tip_attachments for select to authenticated
  using (
    auth.uid() = uploaded_by
    or public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'tip_review')
  );

grant select (
  id, submitter_id, locality_id, category_slug, headline, details,
  approx_landmark, status, assigned_to, review_notes, converted_post_id,
  reviewed_by, reviewed_at, created_at
) on table public.news_tips to authenticated;
grant update (status, assigned_to, review_notes, converted_post_id, reviewed_by, reviewed_at)
  on table public.news_tips to authenticated;
grant select (id, tip_id, file_name, mime_type, file_size_bytes, storage_path, is_confidential, created_at)
  on table public.news_tip_attachments to authenticated;

-- 7. Comment Moderation Persistence
alter table public.comments
  add column if not exists moderation_note text,
  add column if not exists moderated_by uuid references public.profiles(id) on delete set null,
  add column if not exists moderated_at timestamptz;

drop policy if exists "Comments staff moderate" on public.comments;
create policy "Comments staff moderate"
  on public.comments for update to authenticated
  using (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'moderate_comments')
  )
  with check (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'moderate_comments')
  );

grant select (is_hidden, moderation_note, moderated_by, moderated_at)
  on table public.comments to authenticated;
grant update (is_hidden, moderation_note, moderated_by, moderated_at)
  on table public.comments to authenticated;

-- 8. Staff locality assignment + Audit logs read access
grant update (home_locality_id) on table public.profiles to authenticated;

do $$
begin
  if to_regclass('public.audit_logs') is not null then
    alter table public.audit_logs
      add column if not exists summary text;
    alter table public.audit_logs enable row level security;
    drop policy if exists "Audit logs editorial read" on public.audit_logs;
    create policy "Audit logs editorial read"
      on public.audit_logs for select to authenticated
      using (
        public.is_website_manager(auth.uid())
        or public.is_editorial_staff(auth.uid())
      );
    grant select (id, actor_id, actor_role, action, entity_table, entity_id, summary, metadata, created_at)
      on table public.audit_logs to authenticated;
  end if;
end $$;
