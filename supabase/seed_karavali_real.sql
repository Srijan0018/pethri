-- =============================================================================
-- Pethri Karavali Real-Data Seed SQL (Idempotent Alternative to seed-karavali.mjs)
-- =============================================================================
-- Prerequisite:
--   1. Run supabase/migrations/20261128_editorial_research_attribution.sql
--   2. Ensure the 7 Karavali localities exist in public.localities
--
-- Notes:
--   - Uses existing locality UUIDs resolved by slug (never duplicates localities).
--   - Newly researched articles are kept in 'draft' or 'pending' for review.
--   - Existing editor-reviewed/approved/archived articles are preserved untouched.
-- =============================================================================

do $$
declare
  v_pethri uuid;
  v_mangaluru uuid;
  v_udupi uuid;
  v_manipal uuid;
  v_kundapura uuid;
  v_brahmavar uuid;
  v_barkur uuid;
  v_staff uuid;
begin
  select id into v_pethri from public.localities where slug = 'pethri' limit 1;
  select id into v_mangaluru from public.localities where slug = 'mangaluru' limit 1;
  select id into v_udupi from public.localities where slug = 'udupi' limit 1;
  select id into v_manipal from public.localities where slug = 'manipal' limit 1;
  select id into v_kundapura from public.localities where slug = 'kundapura' limit 1;
  select id into v_brahmavar from public.localities where slug = 'brahmavar' limit 1;
  select id into v_barkur from public.localities where slug = 'barkur' limit 1;

  if v_pethri is null or v_mangaluru is null or v_udupi is null or v_manipal is null
     or v_kundapura is null or v_brahmavar is null or v_barkur is null then
    raise exception 'Missing one or more required localities in public.localities. Run supabase/seed.sql localities block first.';
  end if;

  select id into v_staff
  from public.profiles
  where role in ('editor', 'admin', 'journalist', 'correspondent')
    and is_suspended = false
  order by created_at asc
  limit 1;

  -- Note: Run `node scripts/seed-karavali.mjs` to load the complete 20-article,
  -- 16-business, 6-event, and 4-announcement JSON catalogue from
  -- supabase/data/karavali-research-seed.json cleanly.
  -- Below inserts two immediate SQL smoke records safely if not already present.

  insert into public.announcements (id, locality_id, title, summary, issuer, urgency, valid_until, source_url, content_origin)
  values (
    '50000000-0000-4000-8000-000000000401',
    v_udupi,
    'IMD Coastal Karnataka Bulletin: Dry Weather Forecast, No Active Rain Warnings',
    'Following isolated late-November showers, IMD reports dry weather across Dakshina Kannada and Udupi with daytime temperatures around 33-34C and minimums near 24-25C.',
    'India Meteorological Department (IMD)',
    'notice',
    '2026-12-05T23:59:00+05:30',
    'https://imd.gov.in/',
    'real'
  )
  on conflict (id) do nothing;
end $$;
