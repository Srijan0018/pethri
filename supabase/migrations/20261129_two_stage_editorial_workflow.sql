-- Additive two-stage source verification and publication controls.
-- Existing post statuses and editorial verification values are not backfilled.

alter table public.posts
  add column if not exists verified_by uuid references public.profiles(id),
  add column if not exists source_evidence_note text,
  add column if not exists verified_content_hash text;

alter table public.moderation_logs
  add column if not exists moderator_role public.user_role,
  add column if not exists source_url text,
  add column if not exists evidence_note text;

create or replace function public.log_post_audit_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  act text;
begin
  if tg_op = 'INSERT' then
    act := case
      when new.moderation_status = 'approved' then 'article_published'
      when new.source_kind in ('newsroom', 'sponsored')
        and new.moderation_status = 'draft' then 'article_draft_created'
      when new.source_kind in ('newsroom', 'sponsored') then 'article_submitted_for_review'
      else 'citizen_post_submitted'
    end;
    insert into public.audit_logs (actor_id, action, entity_table, entity_id, metadata)
    values (
      coalesce(auth.uid(), new.author_id),
      act,
      'posts',
      new.id::text,
      jsonb_build_object(
        'source_kind', new.source_kind,
        'moderation_status', new.moderation_status,
        'verification_tier', new.verification_tier,
        'is_breaking', new.is_breaking,
        'locality_id', new.locality_id
      )
    );
    return new;
  elsif tg_op = 'UPDATE' then
    if new.moderation_status is distinct from old.moderation_status
      or new.verification_tier is distinct from old.verification_tier
      or new.is_breaking is distinct from old.is_breaking then
      act := case
        when new.moderation_status = 'approved' then 'article_published'
        when new.moderation_status = 'rejected' then 'article_rejected'
        when new.moderation_status = 'archived' then 'article_archived'
        when old.moderation_status = 'approved'
          and new.moderation_status in ('draft', 'pending') then 'article_unpublished'
        else 'article_editorial_update'
      end;
      insert into public.audit_logs (actor_id, action, entity_table, entity_id, metadata)
      values (
        auth.uid(),
        act,
        'posts',
        new.id::text,
        jsonb_build_object(
          'prev_status', old.moderation_status,
          'new_status', new.moderation_status,
          'prev_tier', old.verification_tier,
          'new_tier', new.verification_tier,
          'is_breaking', new.is_breaking
        )
      );
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_logs (actor_id, action, entity_table, entity_id, metadata)
    values (
      auth.uid(),
      'article_deleted',
      'posts',
      old.id::text,
      jsonb_build_object('headline', old.headline)
    );
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.is_direct_editorial_source_url(source_url text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(
    length(source_url) <= 2048
      and source_url ~* '^https://([a-z0-9-]+\.)+[a-z0-9-]{2,}(:443)?/[^[:space:]?#][^[:space:]]*$'
      and source_url !~* '^https://([0-9]{1,3}\.){3}[0-9]{1,3}/',
    false
  );
$$;

create or replace function public.verify_post_source(
  p_post_id uuid,
  p_source_url text,
  p_evidence_note text,
  p_confirmed boolean
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  actor_role public.user_role;
  post_status public.moderation_status;
  post_origin text;
  previous_flag text;
begin
  if auth.uid() is null then
    raise exception 'An authenticated editorial session is required.';
  end if;
  select p.role into actor_role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_suspended = false;
  if actor_role is null or actor_role not in ('editor', 'admin') then
    raise exception 'Only an active editor or admin may verify a source.';
  end if;
  if p_confirmed is not true then
    raise exception 'Confirm that you reviewed the source and checked its key claims.';
  end if;
  if not public.is_direct_editorial_source_url(p_source_url) then
    raise exception 'A direct HTTPS article permalink is required.';
  end if;
  if length(btrim(coalesce(p_evidence_note, ''))) < 20
    or length(btrim(coalesce(p_evidence_note, ''))) > 2000 then
    raise exception 'A substantive evidence note between 20 and 2000 characters is required.';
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
  set source_url = btrim(p_source_url),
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

revoke all on function public.verify_post_source(uuid, text, text, boolean) from public, anon;
grant execute on function public.verify_post_source(uuid, text, text, boolean) to authenticated;

create or replace function public.enforce_editorial_verification_workflow()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  actor_role public.user_role;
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
    or new.verification_tier is distinct from old.verification_tier;

  content_changed :=
    new.headline is distinct from old.headline
    or new.headline_kn is distinct from old.headline_kn
    or new.body is distinct from old.body
    or new.body_kn is distinct from old.body_kn
    or new.locality_id is distinct from old.locality_id
    or new.category is distinct from old.category
    or new.category_slug is distinct from old.category_slug
    or new.is_breaking is distinct from old.is_breaking
    or new.editorial_classification is distinct from old.editorial_classification
    or new.source_attribution is distinct from old.source_attribution
    or new.publisher_name is distinct from old.publisher_name
    or new.original_published_at is distinct from old.original_published_at;

  if verification_changed then
    if current_setting('app.pethri_source_verification_action', true)
      is distinct from 'on' then
      raise exception 'Use the explicit Verify Source action to change verification fields.';
    end if;
    if auth.uid() is null then
      raise exception 'Source verification requires an authenticated editorial session.';
    end if;

    select p.role into actor_role
    from public.profiles p
    where p.id = auth.uid()
      and p.is_suspended = false;

    if actor_role is null or actor_role not in ('editor', 'admin') then
      raise exception 'Only an active editor or admin may verify a source.';
    end if;
    if new.moderation_status not in ('draft', 'pending') then
      raise exception 'Sources can only be verified while an article is draft or pending review.';
    end if;
    if new.verified_by is distinct from auth.uid() or new.verified_at is null then
      raise exception 'Verified identity and timestamp must come from the authenticated editorial action.';
    end if;
    if coalesce(new.editorial_classification, 'UNVERIFIED') in ('UNVERIFIED', 'SAMPLE')
      or coalesce(new.needs_url_verification, true)
      or not public.is_direct_editorial_source_url(new.source_url)
      or length(btrim(coalesce(new.source_evidence_note, ''))) < 20
      or length(btrim(coalesce(new.source_evidence_note, ''))) > 2000
      or new.content_origin = 'sample' then
      raise exception 'A direct HTTPS article URL and substantive source evidence are required.';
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
      new.source_url,
      new.source_evidence_note,
      new.editorial_classification,
      new.source_attribution,
      new.publisher_name,
      extract(epoch from new.original_published_at),
      new.is_breaking
    )::text);
    new.verified_content_hash := current_hash;
    new.verification_tier := 'verified';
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
      or not public.is_direct_editorial_source_url(new.source_url)
      or length(btrim(coalesce(new.source_evidence_note, ''))) < 20
      or length(btrim(coalesce(new.source_evidence_note, ''))) > 2000
      or new.content_origin = 'sample' then
      raise exception 'A source-verified, non-sample article is required before publishing.';
    end if;

    select p.role into actor_role
    from public.profiles p
    where p.id = new.verified_by
      and p.is_suspended = false;
    if actor_role is null or actor_role not in ('editor', 'admin') then
      raise exception 'The source must be verified by an active editor or admin.';
    end if;

    current_hash := md5(jsonb_build_array(
      new.headline,
      new.headline_kn,
      new.body,
      new.body_kn,
      new.locality_id,
      new.category,
      new.category_slug,
      new.source_url,
      new.source_evidence_note,
      new.editorial_classification,
      new.source_attribution,
      new.publisher_name,
      extract(epoch from new.original_published_at),
      new.is_breaking
    )::text);
    if new.verified_content_hash is distinct from current_hash then
      raise exception 'Article content changed after source verification; verify it again before publishing.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_editorial_verification_workflow on public.posts;
create trigger trg_enforce_editorial_verification_workflow
  before insert or update on public.posts
  for each row execute function public.enforce_editorial_verification_workflow();

drop policy if exists "Posts publication source guard" on public.posts;
create policy "Posts publication source guard"
  on public.posts as restrictive
  for select to anon, authenticated
  using (
    public.is_editorial_staff(auth.uid())
    or auth.uid() = author_id
    or moderation_status <> 'approved'
    or (
      coalesce(editorial_classification, 'UNVERIFIED') not in ('UNVERIFIED', 'SAMPLE')
      and coalesce(needs_url_verification, true) = false
    )
  );

create or replace function public.log_editorial_workflow_action()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  action_name text;
  actor_role public.user_role;
  previous_audit_flag text;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  if new.verified_at is distinct from old.verified_at and new.verified_at is not null then
    action_name := 'source_verified';
  elsif new.moderation_status is distinct from old.moderation_status then
    action_name := case
      when new.moderation_status = 'approved' then 'published'
      when new.moderation_status = 'rejected' then 'rejected'
      when new.moderation_status = 'archived' then 'archived'
      when old.moderation_status = 'approved'
        and new.moderation_status in ('draft', 'pending') then 'unpublished'
      else null
    end;
  end if;

  if action_name is null then
    return new;
  end if;
  if auth.uid() is null or not public.is_editorial_staff(auth.uid()) then
    raise exception 'Editorial audit events require an authenticated editorial actor.';
  end if;

  select p.role into actor_role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_suspended = false;

  previous_audit_flag := current_setting('app.pethri_editorial_audit_trigger', true);
  perform set_config('app.pethri_editorial_audit_trigger', 'on', true);

  if old.moderation_status = 'approved'
    and new.moderation_status in ('rejected', 'archived') then
    insert into public.moderation_logs (
      target_type, target_id, action, previous_status, new_status, notes,
      moderator_id, moderator_role
    )
    values (
      'post', new.id, 'unpublished', old.moderation_status::text,
      new.moderation_status::text, 'Article removed from public visibility.',
      auth.uid(), actor_role
    );
  end if;

  insert into public.moderation_logs (
    target_type,
    target_id,
    action,
    previous_status,
    new_status,
    notes,
    moderator_id,
    moderator_role,
    source_url,
    evidence_note
  )
  values (
    'post',
    new.id,
    action_name,
    old.moderation_status::text,
    new.moderation_status::text,
    case
      when action_name = 'source_verified' then 'Source verification recorded by explicit editorial action.'
      else coalesce(new.moderation_notes, '')
    end,
    auth.uid(),
    actor_role,
    case when action_name = 'source_verified' then new.source_url else null end,
    case when action_name = 'source_verified' then new.source_evidence_note else null end
  );

  perform set_config(
    'app.pethri_editorial_audit_trigger',
    coalesce(previous_audit_flag, ''),
    true
  );
  return new;
end;
$$;

drop trigger if exists trg_log_editorial_workflow_action on public.posts;
create trigger trg_log_editorial_workflow_action
  after update on public.posts
  for each row execute function public.log_editorial_workflow_action();

create or replace function public.bind_post_moderation_log_actor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  actor_role public.user_role;
begin
  if new.target_type = 'post' then
    if current_setting('app.pethri_editorial_audit_trigger', true)
      is distinct from 'on' then
      raise exception 'Post editorial audit records can only be written by the workflow trigger.';
    end if;
    if auth.uid() is null or not public.is_editorial_staff(auth.uid()) then
      raise exception 'Post editorial audit records require an authenticated editorial actor.';
    end if;
    new.moderator_id := auth.uid();
    select p.role into actor_role
    from public.profiles p
    where p.id = auth.uid()
      and p.is_suspended = false;
    new.moderator_role := actor_role;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bind_post_moderation_log_actor on public.moderation_logs;
create trigger trg_bind_post_moderation_log_actor
  before insert on public.moderation_logs
  for each row execute function public.bind_post_moderation_log_actor();

revoke update, delete, truncate on public.moderation_logs from anon, authenticated;
grant select, insert on public.moderation_logs to authenticated;
