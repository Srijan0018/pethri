-- Pethri.com Pre-Launch Sample Content Seed (Idempotent & Safe for Production)
-- Populates 30 sample articles, 15 sample local events, and 20 sample business listings.
-- All records are marked content_origin = 'sample' and use deterministic UUIDs with ON CONFLICT DO NOTHING.
-- Never creates fake auth.users/profiles and never overwrites or deletes real editorial content.

-- Requires supabase/seed.sql (7 Karavali localities) to be run first.

-- ============================================================================
-- 1. 30 SAMPLE NEWS ARTICLES (content_origin = 'sample', author_id = NULL)
-- ============================================================================
insert into public.posts (
  id, author_id, locality_id, category, format, source_kind,
  headline, body, is_breaking, is_moment, verification_tier, moderation_status,
  content_origin, source_attribution, tags, approx_landmark, created_at
) values
  ('40000000-0000-4000-8000-000000000001', null, '10000000-0000-4000-8000-000000000001', 'news', 'article', 'citizen',
   'Sample: Morning Feeder Bus Schedule Preview for Pethri–Brahmavar Corridor',
   'Sample pre-launch editorial preview illustrating how hyperlocal transit updates appear for Pethri commuters. Editors can replace this entry with verified local timings.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['transit','pethri','sample'], 'Pethri Junction', now() - interval '2 hours'),

  ('40000000-0000-4000-8000-000000000002', null, '10000000-0000-4000-8000-000000000002', 'civic', 'article', 'citizen',
   'Sample: Hampankatta Pedestrian Crossing & Monsoon Drain Layout Preview',
   'Sample civic report preview demonstrating how Mangaluru urban infrastructure notes and neighbourhood feedback are organized before launch.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['mangaluru','civic','sample'], 'Hampankatta Circle', now() - interval '4 hours'),

  ('40000000-0000-4000-8000-000000000003', null, '10000000-0000-4000-8000-000000000003', 'news', 'article', 'citizen',
   'Sample: Malpe Harbour Morning Catch & Coastal Weather Note',
   'Sample coastal desk preview for Udupi and Malpe fisheries coverage. Designed to test article layout, locality filtering, and Kannada/English UI switching.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['udupi','malpe','sample'], 'Malpe Harbour', now() - interval '6 hours'),

  ('40000000-0000-4000-8000-000000000004', null, '10000000-0000-4000-8000-000000000004', 'celebrations', 'article', 'citizen',
   'Sample: Manipal Campus Cultural Week & Evening Walk Preview',
   'Sample lifestyle and campus preview for Manipal readers. Replace with verified student and community announcements through Pethri Studio.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['manipal','culture','sample'], 'End Point Road', now() - interval '8 hours'),

  ('40000000-0000-4000-8000-000000000005', null, '10000000-0000-4000-8000-000000000005', 'agriculture', 'article', 'citizen',
   'Sample: Kundapura Market Seasonal Produce & Arecanut Drying Guide',
   'Sample agricultural feature for Kundapura and Gangolli growers, illustrating how seasonal market notes render across the Karavali Wire.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['kundapura','agriculture','sample'], 'Kundapura Market', now() - interval '10 hours'),

  ('40000000-0000-4000-8000-000000000006', null, '10000000-0000-4000-8000-000000000006', 'sports', 'article', 'citizen',
   'Sample: Brahmavar Floodlit Kabaddi Ground Preparation Preview',
   'Sample sports coverage preview showcasing tournament announcements and local team spotlights in Brahmavar taluk.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['brahmavar','kabaddi','sample'], 'Brahmavar Sports Ground', now() - interval '12 hours'),

  ('40000000-0000-4000-8000-000000000007', null, '10000000-0000-4000-8000-000000000007', 'church', 'article', 'citizen',
   'Sample: Barkur Heritage Walk & Parish Choir Evening Preview',
   'Sample heritage and faith preview for Barkur and the Sita river belt. Marked SAMPLE for pre-launch editorial testing.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['barkur','heritage','sample'], 'Barkur Fort Road', now() - interval '14 hours'),

  ('40000000-0000-4000-8000-000000000008', null, '10000000-0000-4000-8000-000000000001', 'agriculture', 'article', 'citizen',
   'Sample: Cherkady–Pethri Paddy Nursery & Rainwater Bund Check',
   'Sample farming update demonstrating agricultural beat filtering and rural locality tagging in Pethri.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['pethri','paddy','sample'], 'Cherkady Fields', now() - interval '16 hours'),

  ('40000000-0000-4000-8000-000000000009', null, '10000000-0000-4000-8000-000000000002', 'news', 'article', 'citizen',
   'Sample: Kadri Park Morning Track & Neighbourhood Maintenance Preview',
   'Sample Mangaluru community dispatch for testing article reader typography, comments, and bookmarking.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['mangaluru','kadri','sample'], 'Kadri Park', now() - interval '18 hours'),

  ('40000000-0000-4000-8000-000000000010', null, '10000000-0000-4000-8000-000000000003', 'celebrations', 'article', 'citizen',
   'Sample: Udupi Car Street Evening Lights & Yakshagana Schedule Preview',
   'Sample cultural calendar story for Udupi readers. Replace with verified event schedules before public launch.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['udupi','yakshagana','sample'], 'Car Street, Udupi', now() - interval '20 hours'),

  ('40000000-0000-4000-8000-000000000011', null, '10000000-0000-4000-8000-000000000004', 'civic', 'article', 'citizen',
   'Sample: Tiger Circle Streetlight & Bus Shelter Upkeep Preview',
   'Sample civic reporting entry for Manipal showing how location landmarks appear without exposing private submitter coordinates.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['manipal','civic','sample'], 'Tiger Circle', now() - interval '22 hours'),

  ('40000000-0000-4000-8000-000000000012', null, '10000000-0000-4000-8000-000000000005', 'news', 'article', 'citizen',
   'Sample: NH-66 Kundapura Flyover Service Road Signage Preview',
   'Sample highway corridor update for northern Udupi commuters. Intended strictly for pre-launch layout and feed testing.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['kundapura','nh66','sample'], 'Shastri Circle', now() - interval '1 day'),

  ('40000000-0000-4000-8000-000000000013', null, '10000000-0000-4000-8000-000000000006', 'weddings', 'article', 'citizen',
   'Sample: Brahmavar Jasmine & Traditional Coastal Mandap Craft',
   'Sample celebrations feature highlighting coastal floral traditions and community gatherings in Brahmavar.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['brahmavar','weddings','sample'], 'Brahmavar Town Hall', now() - interval '1 day 2 hours'),

  ('40000000-0000-4000-8000-000000000014', null, '10000000-0000-4000-8000-000000000007', 'civic', 'article', 'citizen',
   'Sample: Sita River Footbridge Approach & Rural Connectivity Note',
   'Sample rural infrastructure preview for Barkur and neighbouring panchayats.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['barkur','civic','sample'], 'Sita River Bridge', now() - interval '1 day 4 hours'),

  ('40000000-0000-4000-8000-000000000015', null, '10000000-0000-4000-8000-000000000001', 'church', 'article', 'citizen',
   'Sample: Pethri Parish Feast Choir Practice & Courtyard Lighting',
   'Sample parish community note demonstrating religion & faith beat coverage in Pethri.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['pethri','parish','sample'], 'Pethri Church Road', now() - interval '1 day 6 hours'),

  ('40000000-0000-4000-8000-000000000016', null, '10000000-0000-4000-8000-000000000002', 'sports', 'article', 'citizen',
   'Sample: Mangala Stadium Inter-Taluk Athletics Trials Preview',
   'Sample sports preview for Mangaluru youth athletics and coastal clubs.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['mangaluru','sports','sample'], 'Mangala Stadium', now() - interval '1 day 8 hours'),

  ('40000000-0000-4000-8000-000000000017', null, '10000000-0000-4000-8000-000000000003', 'agriculture', 'article', 'citizen',
   'Sample: Udupi Mattu Gulla & Local Farmers Market Spotlight',
   'Sample agricultural profile showcasing coastal produce varieties and farmer cooperatives.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['udupi','agriculture','sample'], 'Udupi Rythu Bazaar', now() - interval '1 day 10 hours'),

  ('40000000-0000-4000-8000-000000000018', null, '10000000-0000-4000-8000-000000000004', 'news', 'article', 'citizen',
   'Sample: Manipal Lake Morning Birding & Trail Maintenance Note',
   'Sample community nature story for Manipal residents.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['manipal','nature','sample'], 'Manipal Lake', now() - interval '1 day 12 hours'),

  ('40000000-0000-4000-8000-000000000019', null, '10000000-0000-4000-8000-000000000005', 'celebrations', 'article', 'citizen',
   'Sample: Maravanthe Sunset Promenade & Weekend Coastal Fair Preview',
   'Sample weekend feature for Kundapura and Maravanthe coastal visitors.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['kundapura','maravanthe','sample'], 'Maravanthe Beach Road', now() - interval '1 day 14 hours'),

  ('40000000-0000-4000-8000-000000000020', null, '10000000-0000-4000-8000-000000000006', 'news', 'article', 'citizen',
   'Sample: Brahmavar Cooperative Milk Collection & Morning Route Preview',
   'Sample rural economy story illustrating how cooperative updates appear in the feed.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['brahmavar','dairy','sample'], 'Brahmavar Cross', now() - interval '1 day 16 hours'),

  ('40000000-0000-4000-8000-000000000021', null, '10000000-0000-4000-8000-000000000002', 'celebrations', 'article', 'citizen',
   'Sample: Panambur Beach Kite & Lantern Evening Preview',
   'Sample coastal festival preview for Mangaluru families.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['mangaluru','panambur','sample'], 'Panambur Beach', now() - interval '2 days'),

  ('40000000-0000-4000-8000-000000000022', null, '10000000-0000-4000-8000-000000000003', 'civic', 'article', 'citizen',
   'Sample: Kaup Lighthouse Approach Road & Weekend Parking Plan',
   'Sample tourism & civic planning preview for Udupi district.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['udupi','kaup','sample'], 'Kaup Beach', now() - interval '2 days 3 hours'),

  ('40000000-0000-4000-8000-000000000023', null, '10000000-0000-4000-8000-000000000004', 'sports', 'article', 'citizen',
   'Sample: Manipal Evening Badminton & Community Fitness League',
   'Sample neighbourhood sports note for Manipal.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['manipal','sports','sample'], 'Marena Complex', now() - interval '2 days 6 hours'),

  ('40000000-0000-4000-8000-000000000024', null, '10000000-0000-4000-8000-000000000001', 'civic', 'article', 'citizen',
   'Sample: Pethri Panchayat Library Reading Room Hours Preview',
   'Sample community facility update for students and senior readers in Pethri.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['pethri','education','sample'], 'Pethri Grama Panchayat', now() - interval '2 days 9 hours'),

  ('40000000-0000-4000-8000-000000000025', null, '10000000-0000-4000-8000-000000000005', 'church', 'article', 'citizen',
   'Sample: Kundapura Holy Rosary Parish Youth Service Day Preview',
   'Sample faith & community service preview for Kundapura.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['kundapura','church','sample'], 'Church Road, Kundapura', now() - interval '2 days 12 hours'),

  ('40000000-0000-4000-8000-000000000026', null, '10000000-0000-4000-8000-000000000006', 'civic', 'article', 'citizen',
   'Sample: Sugar Factory Road Culvert & Drainage Inspection Note',
   'Sample civic maintenance preview for Brahmavar.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['brahmavar','civic','sample'], 'Sugar Factory Road', now() - interval '2 days 15 hours'),

  ('40000000-0000-4000-8000-000000000027', null, '10000000-0000-4000-8000-000000000007', 'agriculture', 'article', 'citizen',
   'Sample: Barkur Backwater Coconut Nursery & Mulching Workshop',
   'Sample agriculture extension preview for Barkur growers.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['barkur','agriculture','sample'], 'Barkur Junction', now() - interval '2 days 18 hours'),

  ('40000000-0000-4000-8000-000000000028', null, '10000000-0000-4000-8000-000000000002', 'weddings', 'article', 'citizen',
   'Sample: Mangaluru Heritage Brass Band & Festive Procession Traditions',
   'Sample cultural wedding feature for Dakshina Kannada readers.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['mangaluru','weddings','sample'], 'Balmatta Road', now() - interval '3 days'),

  ('40000000-0000-4000-8000-000000000029', null, '10000000-0000-4000-8000-000000000003', 'news', 'article', 'citizen',
   'Sample: Adi Udupi Vegetable Wholesale Yard Morning Hours Preview',
   'Sample market timing note for Udupi vendors and households.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['udupi','market','sample'], 'Adi Udupi', now() - interval '3 days 4 hours'),

  ('40000000-0000-4000-8000-000000000030', null, '10000000-0000-4000-8000-000000000004', 'celebrations', 'article', 'citizen',
   'Sample: Manipal Book Swap & Coastal Storytelling Evening Preview',
   'Sample weekend community gathering preview for Manipal.',
   false, false, 'community', 'approved', 'sample', 'Pethri Sample Desk (Pre-launch Preview)', array['manipal','books','sample'], 'Syndicate Circle', now() - interval '3 days 8 hours')
on conflict (id) do nothing;

-- ============================================================================
-- 2. SAMPLE POST MEDIA (linked to the 30 sample articles)
-- ============================================================================
insert into public.post_media (
  id, post_id, media_type, storage_path, public_url, aspect_ratio, sort_order
) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'image', '/images/photos/pethri-town.jpg', '/images/photos/pethri-town.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'image', '/images/photos/civic-road.jpg', '/images/photos/civic-road.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'image', '/images/coastal/maravanthe-coast.jpg', '/images/coastal/maravanthe-coast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'image', '/images/photos/coastal-wedding.jpg', '/images/photos/coastal-wedding.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'image', '/images/photos/paddy-harvest.jpg', '/images/photos/paddy-harvest.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000006', 'image', '/images/photos/local-sports.jpg', '/images/photos/local-sports.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000007', 'image', '/images/photos/church-feast.jpg', '/images/photos/church-feast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000008', 'image', '/images/photos/paddy-harvest.jpg', '/images/photos/paddy-harvest.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000009', '40000000-0000-4000-8000-000000000009', 'image', '/images/photos/pethri-town.jpg', '/images/photos/pethri-town.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000010', '40000000-0000-4000-8000-000000000010', 'image', '/images/photos/church-feast.jpg', '/images/photos/church-feast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000011', '40000000-0000-4000-8000-000000000011', 'image', '/images/photos/civic-road.jpg', '/images/photos/civic-road.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000012', '40000000-0000-4000-8000-000000000012', 'image', '/images/photos/civic-road.jpg', '/images/photos/civic-road.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000013', '40000000-0000-4000-8000-000000000013', 'image', '/images/photos/coastal-wedding.jpg', '/images/photos/coastal-wedding.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000014', '40000000-0000-4000-8000-000000000014', 'image', '/images/photos/civic-road.jpg', '/images/photos/civic-road.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000015', '40000000-0000-4000-8000-000000000015', 'image', '/images/photos/church-feast.jpg', '/images/photos/church-feast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000016', '40000000-0000-4000-8000-000000000016', 'image', '/images/photos/local-sports.jpg', '/images/photos/local-sports.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000017', '40000000-0000-4000-8000-000000000017', 'image', '/images/photos/paddy-harvest.jpg', '/images/photos/paddy-harvest.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000018', '40000000-0000-4000-8000-000000000018', 'image', '/images/coastal/backwater-spit.jpg', '/images/coastal/backwater-spit.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000019', '40000000-0000-4000-8000-000000000019', 'image', '/images/coastal/maravanthe-coast.jpg', '/images/coastal/maravanthe-coast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000020', '40000000-0000-4000-8000-000000000020', 'image', '/images/photos/paddy-harvest.jpg', '/images/photos/paddy-harvest.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000021', '40000000-0000-4000-8000-000000000021', 'image', '/images/coastal/malpe-header.jpg', '/images/coastal/malpe-header.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000022', '40000000-0000-4000-8000-000000000022', 'image', '/images/coastal/kaup-lighthouse.jpg', '/images/coastal/kaup-lighthouse.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000023', '40000000-0000-4000-8000-000000000023', 'image', '/images/photos/local-sports.jpg', '/images/photos/local-sports.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000024', '40000000-0000-4000-8000-000000000024', 'image', '/images/photos/pethri-town.jpg', '/images/photos/pethri-town.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000025', '40000000-0000-4000-8000-000000000025', 'image', '/images/photos/church-feast.jpg', '/images/photos/church-feast.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000026', '40000000-0000-4000-8000-000000000026', 'image', '/images/photos/civic-road.jpg', '/images/photos/civic-road.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000027', '40000000-0000-4000-8000-000000000027', 'image', '/images/photos/paddy-harvest.jpg', '/images/photos/paddy-harvest.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000028', '40000000-0000-4000-8000-000000000028', 'image', '/images/photos/coastal-wedding.jpg', '/images/photos/coastal-wedding.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000029', '40000000-0000-4000-8000-000000000029', 'image', '/images/photos/pethri-town.jpg', '/images/photos/pethri-town.jpg', '16:9', 0),
  ('50000000-0000-4000-8000-000000000030', '40000000-0000-4000-8000-000000000030', 'image', '/images/photos/coastal-wedding.jpg', '/images/photos/coastal-wedding.jpg', '16:9', 0)
on conflict (id) do nothing;

-- ============================================================================
-- 3. 15 SAMPLE LOCAL EVENTS (content_origin = 'sample')
-- ============================================================================
insert into public.local_events (
  id, locality_id, title, description, category, starts_at, venue, organizer, image_url, status, content_origin
) values
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Sample: Pethri Sunday Farmers & Handicrafts Meet', 'Sample pre-launch event listing for Pethri community calendar testing.', 'agriculture', now() + interval '2 days', 'Pethri Market Square', 'Pethri Sample Organizers', '/images/photos/paddy-harvest.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Sample: Kadri Evening Classical & Yakshagana Showcase', 'Sample cultural event preview for Mangaluru.', 'celebrations', now() + interval '3 days', 'Kadri Park Amphitheatre', 'Karavali Sample Arts', '/images/photos/church-feast.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', 'Sample: Malpe Coastal Cleanup & Morning Walk', 'Sample community civic event for Udupi.', 'civic', now() + interval '4 days', 'Malpe Beach Promenade', 'Udupi Sample Volunteers', '/images/coastal/malpe-header.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', 'Sample: Manipal Book Swap & Photography Walk', 'Sample campus & community meetup for Manipal.', 'celebrations', now() + interval '5 days', 'End Point Park', 'Manipal Sample Club', '/images/photos/pethri-town.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000005', 'Sample: Kundapura Floodlit Kabaddi Friendly Cup', 'Sample local sports tournament preview.', 'sports', now() + interval '6 days', 'Kundapura Taluk Ground', 'Kundapura Sample Sports', '/images/photos/local-sports.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000006', 'Sample: Brahmavar Krishi Seed & Soil Health Workshop', 'Sample agricultural workshop preview.', 'agriculture', now() + interval '7 days', 'Brahmavar Krishi Bhavan', 'Brahmavar Sample Guild', '/images/photos/paddy-harvest.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000007', 'Sample: Barkur Heritage Trail & Sita River Walk', 'Sample heritage tour preview for Barkur.', 'celebrations', now() + interval '8 days', 'Barkur Fort Courtyard', 'Barkur Sample Heritage', '/images/photos/church-feast.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000002', 'Sample: Panambur Beach Kite & Sunset Gathering', 'Sample family beach event preview.', 'celebrations', now() + interval '9 days', 'Panambur Beachfront', 'Mangaluru Sample Events', '/images/coastal/maravanthe-coast.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000003', 'Sample: Udupi Parish Choir & Evening Hymns', 'Sample parish gathering preview.', 'church', now() + interval '10 days', 'Udupi Parish Hall', 'Udupi Sample Choir', '/images/photos/church-feast.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000004', 'Sample: Manipal Inter-College Badminton Open', 'Sample sports event preview.', 'sports', now() + interval '11 days', 'Marena Indoor Arena', 'Manipal Sample Athletics', '/images/photos/local-sports.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001', 'Sample: Pethri Youth Civic & Road Safety Forum', 'Sample civic discussion meetup.', 'civic', now() + interval '12 days', 'Pethri Community Hall', 'Pethri Sample Forum', '/images/photos/civic-road.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000005', 'Sample: Gangolli Harbour Boatmens Safety Briefing', 'Sample coastal community meetup.', 'news', now() + interval '13 days', 'Gangolli Jetty', 'Kundapura Sample Marine', '/images/coastal/backwater-spit.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000006', 'Sample: Brahmavar Jasmine & Wedding Craft Expo', 'Sample local artisans exhibition.', 'weddings', now() + interval '14 days', 'Brahmavar Town Hall', 'Brahmavar Sample Artisans', '/images/photos/coastal-wedding.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000002', 'Sample: Mangaluru Coastal Food & Filter Coffee Pop-up', 'Sample weekend market preview.', 'celebrations', now() + interval '15 days', 'Balmatta Grounds', 'Mangaluru Sample Guild', '/images/photos/pethri-town.jpg', 'published', 'sample'),
  ('60000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000003', 'Sample: Kaup Lighthouse Sunset Photography Meet', 'Sample weekend coastal walk.', 'celebrations', now() + interval '16 days', 'Kaup Beach', 'Udupi Sample Lens Club', '/images/coastal/kaup-lighthouse.jpg', 'published', 'sample')
on conflict (id) do nothing;

-- ============================================================================
-- 4. 20 SAMPLE BUSINESS DIRECTORY LISTINGS (content_origin = 'sample')
-- ============================================================================
insert into public.businesses (
  id, locality_id, name, category, description, phone, address, hours, is_verified, featured_image_url, content_origin
) values
  ('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Sample: Pethri Agro & Hardware Mart', 'Agriculture & Supplies', 'Sample directory listing for seeds, tools, and farm supplies.', '+91 820 000 0001', 'Main Junction, Pethri', '7:30 AM – 8:00 PM', false, '/images/photos/paddy-harvest.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Sample: Cherkady Heritage Tiffin House', 'Food & Bakery', 'Sample local eatery listing for Pethri & Cherkady.', '+91 820 000 0002', 'Near Bus Stand, Pethri', '6:30 AM – 9:00 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Sample: Pethri Community Pharmacy', 'Healthcare', 'Sample neighbourhood pharmacy and medical store.', '+91 820 000 0003', 'Church Road, Pethri', '8:00 AM – 9:30 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Sample: Hampankatta Coastal Books & Print', 'Books & Stationery', 'Sample Mangaluru bookstore and print shop.', '+91 824 000 0004', 'Hampankatta Circle, Mangaluru', '9:30 AM – 8:30 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Sample: Kadri Spice & Coffee Roasters', 'Groceries & Spices', 'Sample coastal spice and filter coffee roastery.', '+91 824 000 0005', 'Kadri Temple Road, Mangaluru', '8:30 AM – 8:30 PM', false, '/images/photos/paddy-harvest.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000002', 'Sample: Balmatta Floral & Mandap Decor', 'Weddings & Events', 'Sample event decor and jasmine garland studio.', '+91 824 000 0006', 'Balmatta Road, Mangaluru', '9:00 AM – 8:00 PM', false, '/images/photos/coastal-wedding.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000002', 'Sample: Panambur Cycle & Surf Rentals', 'Sports & Outdoors', 'Sample coastal recreation and cycle rental shop.', '+91 824 000 0007', 'Panambur Approach, Mangaluru', '6:00 AM – 7:00 PM', false, '/images/coastal/malpe-header.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000003', 'Sample: Udupi Car Street Handloom Emporium', 'Textiles & Craft', 'Sample Udupi cotton sarees and handloom store.', '+91 820 000 0008', 'Car Street, Udupi', '9:30 AM – 8:30 PM', false, '/images/photos/coastal-wedding.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000003', 'Sample: Malpe Marine & Boat Hardware', 'Marine Supplies', 'Sample harbour hardware and rope supplier.', '+91 820 000 0009', 'Malpe Harbour Road, Udupi', '6:00 AM – 6:30 PM', false, '/images/coastal/maravanthe-coast.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000003', 'Sample: Adi Udupi Fresh Farm Co-op', 'Groceries & Produce', 'Sample cooperative produce outlet.', '+91 820 000 0010', 'Adi Udupi Market', '7:00 AM – 8:00 PM', false, '/images/photos/paddy-harvest.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000004', 'Sample: Manipal Tiger Circle Study Cafe', 'Food & Cafe', 'Sample coffee and reading lounge near Manipal.', '+91 820 000 0011', 'Tiger Circle, Manipal', '8:00 AM – 11:00 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000004', 'Sample: Manipal Tech & Laptop Care', 'Electronics & Repair', 'Sample student device repair and accessories.', '+91 820 000 0012', 'Syndicate Circle, Manipal', '10:00 AM – 8:30 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000004', 'Sample: End Point Sports & Running Gear', 'Sports & Outdoors', 'Sample athletic footwear and gear shop.', '+91 820 000 0013', 'End Point Road, Manipal', '9:00 AM – 9:00 PM', false, '/images/photos/local-sports.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000005', 'Sample: Kundapura Shastri Circle Sweets', 'Food & Bakery', 'Sample traditional Karavali sweets and snacks.', '+91 8254 000 014', 'Shastri Circle, Kundapura', '7:30 AM – 9:30 PM', false, '/images/photos/pethri-town.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000005', 'Sample: Gangolli Coastal Solar & Pump Works', 'Home & Utilities', 'Sample solar lighting and agricultural pump service.', '+91 8254 000 015', 'NH-66 Service Road, Kundapura', '9:00 AM – 7:00 PM', false, '/images/photos/civic-road.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000006', 'Sample: Brahmavar Farmers Dairy & Cold Storage', 'Agriculture & Supplies', 'Sample dairy collection and chilled milk outlet.', '+91 820 000 0016', 'Brahmavar Cross', '6:00 AM – 8:00 PM', false, '/images/photos/paddy-harvest.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000006', 'Sample: Brahmavar Kabaddi & Trophy House', 'Sports & Events', 'Sample sports trophies, jerseys, and awards shop.', '+91 820 000 0017', 'Sugar Factory Road, Brahmavar', '9:30 AM – 8:00 PM', false, '/images/photos/local-sports.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000007', 'Sample: Barkur Sita River Pottery & Crafts', 'Textiles & Craft', 'Sample traditional clayware and coastal craft studio.', '+91 820 000 0018', 'Barkur Fort Road', '9:00 AM – 6:30 PM', false, '/images/photos/church-feast.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000019', '10000000-0000-4000-8000-000000000007', 'Sample: Barkur Coconut & Copra Trading Co.', 'Agriculture & Supplies', 'Sample coconut oil and copra processing unit.', '+91 820 000 0019', 'Barkur Junction', '8:00 AM – 7:00 PM', false, '/images/photos/paddy-harvest.jpg', 'sample'),
  ('70000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000003', 'Sample: Kaup Coastal Homestay & Cafe', 'Hospitality', 'Sample coastal guest stay and cafe listing.', '+91 820 000 0020', 'Kaup Lighthouse Road, Udupi', '7:00 AM – 10:00 PM', false, '/images/coastal/kaup-lighthouse.jpg', 'sample')
on conflict (id) do nothing;
