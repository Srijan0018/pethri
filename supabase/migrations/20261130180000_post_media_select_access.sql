-- Permit the post API to embed media while keeping row visibility governed by RLS.
grant select (
  id,
  post_id,
  media_type,
  storage_path,
  public_url,
  poster_url,
  aspect_ratio,
  duration_seconds,
  sort_order
) on table public.post_media to anon, authenticated;
