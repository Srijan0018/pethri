-- =============================================================================
-- Pethri: Least-Privilege Column-Level INSERT Grants on public.posts
-- =============================================================================
-- Fixes PostgreSQL 42501 ("permission denied for table posts") for signed-in
-- `authenticated` users calling POST /api/posts.
--
-- Security guarantees:
-- - Grants INSERT only to role `authenticated` on the exact 26 columns sent by
--   createPostRepository (`extendedInsert` / `baseInsert` in src/lib/repositories/posts.ts).
-- - Grants minimal SELECT (id) to satisfy `.insert(...).select("id").single()`
--   (RETURNING id) and the `post_media` INSERT policy lookup.
-- - Does NOT grant table-wide INSERT on public.posts.
-- - Does NOT grant INSERT or SELECT on verified_by, verified_at,
--   source_evidence_note, verified_content_hash, reviewed_by, reviewed_at,
--   archived_at, likes_count, comments_count, or shares_count.
-- - Does NOT grant any INSERT access to `anon` or `PUBLIC`.
-- - Preserves all existing RLS policies and triggers intact.
-- =============================================================================

grant insert (
  author_id,
  locality_id,
  category,
  format,
  source_kind,
  headline,
  headline_kn,
  body,
  body_kn,
  is_breaking,
  is_moment,
  verification_tier,
  moderation_status,
  content_origin,
  source_attribution,
  tags,
  approx_landmark,
  share_precise_location,
  precise_lat,
  precise_lng,
  source_url,
  publisher_name,
  original_published_at,
  needs_url_verification,
  content_language,
  editorial_classification
) on table public.posts to authenticated;

grant select (id) on table public.posts to authenticated;
