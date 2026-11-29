-- Depends on migrations 001-008, 20261128_editorial_research_attribution,
-- 20261129_two_stage_editorial_workflow, 20261130_profiles_permissions, and
-- 20261130180000_post_media_select_access. Apply only after 005 and 006 finish.
-- Deploy the code that omits post_media.storage_path before applying this
-- migration, because this migration revokes that column's SELECT privilege.

alter table public.local_events enable row level security;
alter table public.event_media enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.comments enable row level security;
alter table public.post_corrections enable row level security;
alter table public.post_likes enable row level security;
alter table public.reactions enable row level security;
alter table public.user_follows enable row level security;
alter table public.topic_follows enable row level security;

grant select (
  id, slug, name, name_kn, taluk, district, pincode, center_lat, center_lng,
  description, active_reporters, is_primary, created_at
) on table public.localities to anon, authenticated;

-- Replace legacy permissive policies. PostgreSQL combines permissive policies
-- with OR, so retaining the old names would keep unpublished rows visible.
drop policy if exists "Events public read" on public.local_events;
drop policy if exists "Events published read" on public.local_events;
create policy "Events published read"
  on public.local_events for select
  using (
    status = 'published'
    or public.has_reporter_permission(auth.uid(), 'events')
  );

drop policy if exists "Events editorial write" on public.local_events;
drop policy if exists "Events authorised manage" on public.local_events;
create policy "Events authorised manage"
  on public.local_events for all
  using (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'events')
  )
  with check (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'events')
  );

drop policy if exists "Event media public read" on public.event_media;
drop policy if exists "Event media published read" on public.event_media;
create policy "Event media published read"
  on public.event_media for select
  using (
    exists (
      select 1
      from public.local_events e
      where e.id = event_id and e.status = 'published'
    )
    or public.has_reporter_permission(auth.uid(), 'events')
  );

drop policy if exists "Event media staff manage" on public.event_media;
drop policy if exists "Event media authorised manage" on public.event_media;
create policy "Event media authorised manage"
  on public.event_media for all
  using (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'events')
  )
  with check (
    public.is_website_manager(auth.uid())
    or public.has_reporter_permission(auth.uid(), 'events')
  );

drop policy if exists "Comments read" on public.comments;
create policy "Comments read" on public.comments for select
  using (
    auth.uid() = author_id
    or public.is_editorial_staff(auth.uid())
    or (
      is_hidden = false
      and exists (
        select 1
        from public.posts p
        where p.id = post_id
          and p.moderation_status = 'approved'
      )
    )
  );

drop policy if exists "Corrections public read" on public.post_corrections;
create policy "Corrections public read" on public.post_corrections for select
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and (
          p.moderation_status = 'approved'
          or p.author_id = auth.uid()
          or public.is_editorial_staff(auth.uid())
        )
    )
  );

drop policy if exists "Likes read" on public.post_likes;

drop policy if exists "Reactions public read" on public.reactions;

drop policy if exists "Event RSVPs read" on public.event_rsvps;
drop policy if exists "Event RSVPs read self" on public.event_rsvps;

drop policy if exists "Follows read" on public.user_follows;
drop policy if exists "Follows read self" on public.user_follows;

drop policy if exists "Topic follows public read" on public.topic_follows;
drop policy if exists "Topic follows read self" on public.topic_follows;

drop policy if exists "Civic reports read" on public.civic_reports;
drop policy if exists "Civic reports private read" on public.civic_reports;
create policy "Civic reports private read" on public.civic_reports for select
  using (
    auth.uid() = reporter_id
    or public.has_reporter_permission(auth.uid(), 'tip_review')
  );

grant select (
  id, locality_id, title, description, category, starts_at, ends_at, venue,
  organizer, image_url, status, rsvp_count, content_origin, created_at, source_url
) on table public.local_events to anon, authenticated;
grant insert (
  locality_id, title, description, category, starts_at, ends_at, venue,
  organizer, image_url, status, created_by
) on table public.local_events to authenticated;
grant update (
  locality_id, title, description, category, starts_at, ends_at, venue,
  organizer, image_url, status, updated_at
) on table public.local_events to authenticated;

-- Remove inherited table-wide access and the no-longer-needed storage path
-- projection; RLS still controls which media rows are visible.
revoke select on table public.post_media from public, anon, authenticated;
revoke select (storage_path)
  on table public.post_media from public, anon, authenticated;
grant select (
  id, post_id, media_type, public_url, poster_url, aspect_ratio,
  duration_seconds, sort_order
) on table public.post_media to anon, authenticated;

grant insert (
  post_id, media_type, storage_path, public_url, poster_url, aspect_ratio,
  duration_seconds, sort_order
) on table public.post_media to authenticated;
grant delete on table public.post_media to authenticated;
drop policy if exists "Post media insert" on public.post_media;
create policy "Post media insert"
  on public.post_media for insert
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and (
          p.author_id = auth.uid()
          or public.has_reporter_permission(auth.uid(), 'publish')
          or public.has_reporter_permission(auth.uid(), 'tip_review')
        )
    )
  );
drop policy if exists "Post media delete owner or editor" on public.post_media;
create policy "Post media delete owner or editor" on public.post_media for delete
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and (
          p.author_id = auth.uid()
          or public.has_reporter_permission(auth.uid(), 'publish')
          or public.has_reporter_permission(auth.uid(), 'tip_review')
        )
    )
  );

grant select (id, post_id, summary, corrected_by, created_at)
  on table public.post_corrections to anon, authenticated;
grant insert (post_id, summary, corrected_by)
  on table public.post_corrections to authenticated;

grant select (id, post_id, author_id, content, created_at)
  on table public.comments to anon, authenticated;
grant insert (post_id, author_id, content)
  on table public.comments to authenticated;

grant select (post_id, user_id) on table public.post_likes to authenticated;
grant insert (post_id, user_id) on table public.post_likes to authenticated;
grant delete on table public.post_likes to authenticated;
grant select (post_id, user_id) on table public.bookmarks to authenticated;
grant insert (post_id, user_id) on table public.bookmarks to authenticated;
grant delete on table public.bookmarks to authenticated;

grant select (user_id, primary_locality_id, preferred_language)
  on table public.user_locality_preferences to authenticated;
grant insert (user_id, primary_locality_id, preferred_language, updated_at)
  on table public.user_locality_preferences to authenticated;
grant update (primary_locality_id, preferred_language, updated_at)
  on table public.user_locality_preferences to authenticated;
grant select (locality_id, user_id) on table public.locality_follows to authenticated;
grant insert (locality_id, user_id) on table public.locality_follows to authenticated;
grant delete on table public.locality_follows to authenticated;
grant select (category_slug, user_id) on table public.topic_follows to authenticated;
grant insert (category_slug, user_id) on table public.topic_follows to authenticated;
grant delete on table public.topic_follows to authenticated;
grant select (follower_id, target_profile_id)
  on table public.user_follows to authenticated;
grant insert (follower_id, target_profile_id)
  on table public.user_follows to authenticated;
grant delete on table public.user_follows to authenticated;

grant select (
  id, user_id, locality_id, title, message, href, is_read, created_at
) on table public.notifications to authenticated;
grant update (is_read) on table public.notifications to authenticated;
grant select (event_id, user_id, status) on table public.event_rsvps to authenticated;
grant insert (event_id, user_id, status) on table public.event_rsvps to authenticated;
grant delete on table public.event_rsvps to authenticated;

grant select (
  id, title, summary, channel_name, locality_id, host_id, is_live, viewer_count,
  reactions_count, poster_url, started_at, ended_at
) on table public.live_broadcasts to anon, authenticated;
grant insert (
  title, summary, locality_id, host_id, is_live, ended_at
) on table public.live_broadcasts to authenticated;
grant select (id, slug, title, description, cover_url, subscribers_count)
  on table public.playlists to anon, authenticated;
grant insert (broadcast_id, sender_id, message_text)
  on table public.live_chat_messages to authenticated;
grant select (playlist_id, user_id)
  on table public.playlist_subscriptions to authenticated;
grant insert (playlist_id, user_id)
  on table public.playlist_subscriptions to authenticated;
grant delete on table public.playlist_subscriptions to authenticated;

grant select (
  profile_id, can_publish_articles, can_upload_official_media,
  can_start_broadcasts, can_publish_breaking, can_moderate_comments,
  can_manage_events, can_review_tips
) on table public.reporter_permissions to authenticated;
grant insert (
  profile_id, granted_by, can_publish_articles, can_upload_official_media,
  can_start_broadcasts, can_publish_breaking, can_moderate_comments,
  can_manage_events, can_review_tips
) on table public.reporter_permissions to authenticated;
grant update (
  granted_by, can_publish_articles, can_upload_official_media,
  can_start_broadcasts, can_publish_breaking, can_moderate_comments,
  can_manage_events, can_review_tips
) on table public.reporter_permissions to authenticated;

grant select (
  id, reporter_id, locality_id, assigned_to, title, description, severity,
  status, is_public_verified, verified_by, verified_at,
  official_acknowledged_at, authority_name, official_reference,
  resolution_notes, created_at, updated_at
) on table public.civic_reports to authenticated;
grant insert (
  reporter_id, locality_id, category_slug, title, description, severity,
  approx_landmark, share_precise_location, precise_lat, precise_lng, status
) on table public.civic_reports to authenticated;
grant update (
  status, updated_at, resolution_notes, is_public_verified, verified_by,
  verified_at, assigned_to, official_acknowledged_at, authority_name,
  official_reference
) on table public.civic_reports to authenticated;
grant select (id, report_id, previous_status, new_status, resolution_notes, created_at)
  on table public.civic_report_history to authenticated;
grant select (
  id, report_id, uploaded_by, file_name, mime_type, file_size_bytes, storage_path
) on table public.civic_report_attachments to authenticated;
grant insert (
  report_id, uploaded_by, storage_path, file_name, mime_type, file_size_bytes
) on table public.civic_report_attachments to authenticated;
grant insert (
  submitter_id, locality_id, category_slug, headline, details, approx_landmark,
  share_precise_location, precise_lat, precise_lng, status
) on table public.news_tips to authenticated;
grant select (id, submitter_id, headline, status)
  on table public.news_tips to authenticated;
grant insert (
  tip_id, uploaded_by, file_name, file_size_bytes, mime_type, storage_path,
  is_confidential
) on table public.news_tip_attachments to authenticated;

grant select (id, post_id, reporter_id, reason, details, status, created_at)
  on table public.content_reports to authenticated;
grant insert (post_id, reporter_id, reason, details, status)
  on table public.content_reports to authenticated;
grant update (status, resolved_by, resolved_at)
  on table public.content_reports to authenticated;

grant insert (
  owner_id, locality_id, bucket_name, storage_path, public_url, mime_type,
  media_type, visibility, is_official, caption
) on table public.media_assets to authenticated;

-- Staging verification (run separately after applying this migration):
-- SELECT c.relname, c.relrowsecurity
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relname IN
--   ('local_events','event_media','post_media','comments','post_corrections',
--    'event_rsvps','user_follows','topic_follows','civic_reports');
-- SELECT tablename, policyname, roles, cmd, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public' AND tablename IN
--   ('local_events','event_media','post_media','comments','post_corrections',
--    'event_rsvps','user_follows','topic_follows','civic_reports',
--    'user_locality_preferences','notifications');
-- SELECT grantee, table_name, privilege_type
-- FROM information_schema.table_privileges
-- WHERE table_schema = 'public'
--   AND upper(grantee) IN ('PUBLIC','ANON','AUTHENTICATED')
--   AND table_name IN
--     ('posts','post_media','post_corrections','comments','local_events',
--      'user_locality_preferences','notifications')
-- ORDER BY table_name, grantee, privilege_type;
-- SELECT grantee, table_name, column_name, privilege_type
-- FROM information_schema.column_privileges
-- WHERE table_schema = 'public'
--   AND upper(grantee) IN ('PUBLIC','ANON','AUTHENTICATED')
--   AND table_name IN
--     ('local_events','post_media','post_corrections','comments',
--      'user_locality_preferences','notifications','profiles','reporter_permissions')
-- ORDER BY table_name, grantee, column_name, privilege_type;
-- SELECT id, role, role_slug
-- FROM public.profiles
-- WHERE role_slug IS DISTINCT FROM role::text;
-- SELECT id
-- FROM public.posts
-- WHERE share_precise_location = false
--   AND (precise_lat IS NOT NULL OR precise_lng IS NOT NULL);
