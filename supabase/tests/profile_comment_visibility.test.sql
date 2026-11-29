-- Run only against a disposable/staging Supabase database after all migrations.
-- Every fixture is inside this transaction and is rolled back at the end.
begin;

select plan(13);

do $$
declare
  setting_name text;
begin
  foreach setting_name in array array[
    'visible_author',
    'hidden_author',
    'unapproved_author',
    'suspended_author',
    'post_author',
    'ordinary_viewer',
    'reporter_viewer',
    'editor_viewer',
    'locality',
    'approved_post',
    'unapproved_post',
    'visible_comment',
    'hidden_comment',
    'unapproved_comment'
  ] loop
    perform pg_catalog.set_config(
      'pethri_test.' || setting_name,
      gen_random_uuid()::text,
      true
    );
  end loop;
end
$$;

do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
end
$$;

insert into public.localities (id, slug, name, center_lat, center_lng)
values (
  current_setting('pethri_test.locality')::uuid,
  'rls-' || left(replace(gen_random_uuid()::text, '-', ''), 20),
  'RLS test locality',
  0,
  0
);

insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
select fixture.user_id,
       '00000000-0000-0000-0000-000000000000'::uuid,
       'authenticated',
       'authenticated',
       fixture.user_id::text || '@rls-test.invalid',
       '',
       now(),
       '{}'::jsonb,
       '{}'::jsonb,
       now(),
       now()
from (
  values
    (current_setting('pethri_test.visible_author')::uuid),
    (current_setting('pethri_test.hidden_author')::uuid),
    (current_setting('pethri_test.unapproved_author')::uuid),
    (current_setting('pethri_test.suspended_author')::uuid),
    (current_setting('pethri_test.post_author')::uuid),
    (current_setting('pethri_test.ordinary_viewer')::uuid),
    (current_setting('pethri_test.reporter_viewer')::uuid),
    (current_setting('pethri_test.editor_viewer')::uuid)
) as fixture(user_id);

update public.profiles
set role = 'correspondent'
where id = current_setting('pethri_test.reporter_viewer')::uuid;

update public.profiles
set role = 'editor'
where id = current_setting('pethri_test.editor_viewer')::uuid;

update public.profiles
set is_suspended = true
where id = current_setting('pethri_test.suspended_author')::uuid;

insert into public.posts (
  id, author_id, locality_id, category, headline, body, moderation_status
)
values
  (
    current_setting('pethri_test.approved_post')::uuid,
    current_setting('pethri_test.post_author')::uuid,
    current_setting('pethri_test.locality')::uuid,
    'news',
    'Approved RLS test post',
    'Fixture content',
    'pending'
  ),
  (
    current_setting('pethri_test.unapproved_post')::uuid,
    current_setting('pethri_test.post_author')::uuid,
    current_setting('pethri_test.locality')::uuid,
    'news',
    'Pending RLS test post',
    'Fixture content',
    'pending'
  );

do $$
begin
  perform pg_catalog.set_config(
    'request.jwt.claim.sub',
    current_setting('pethri_test.editor_viewer'),
    true
  );
  perform public.verify_post_source(
    current_setting('pethri_test.approved_post')::uuid,
    'https://news.example.com/story/pethri-approved-test',
    'Reviewed primary source and corroborating details.',
    true
  );
  update public.posts
  set moderation_status = 'approved'
  where id = current_setting('pethri_test.approved_post')::uuid;
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
end
$$;

insert into public.comments (id, post_id, author_id, content, is_hidden)
values
  (
    current_setting('pethri_test.visible_comment')::uuid,
    current_setting('pethri_test.approved_post')::uuid,
    current_setting('pethri_test.visible_author')::uuid,
    'Visible fixture comment',
    false
  ),
  (
    current_setting('pethri_test.hidden_comment')::uuid,
    current_setting('pethri_test.approved_post')::uuid,
    current_setting('pethri_test.hidden_author')::uuid,
    'Hidden fixture comment',
    true
  ),
  (
    current_setting('pethri_test.unapproved_comment')::uuid,
    current_setting('pethri_test.unapproved_post')::uuid,
    current_setting('pethri_test.unapproved_author')::uuid,
    'Comment on pending fixture post',
    false
  ),
  (
    gen_random_uuid(),
    current_setting('pethri_test.approved_post')::uuid,
    current_setting('pethri_test.suspended_author')::uuid,
    'Comment by suspended fixture author',
    false
  );

select ok(
  not has_column_privilege('anon', 'public.comments', 'is_hidden', 'SELECT')
  and not has_column_privilege('anon', 'public.comments', 'moderated_by', 'SELECT')
  and not has_column_privilege('anon', 'public.comments', 'moderated_at', 'SELECT')
  and not has_column_privilege('anon', 'public.comments', 'updated_at', 'SELECT')
  and not has_column_privilege('anon', 'public.comments', 'parent_comment_id', 'SELECT')
  and not has_column_privilege('authenticated', 'public.comments', 'is_hidden', 'SELECT')
  and not has_column_privilege('authenticated', 'public.comments', 'moderated_by', 'SELECT')
  and not has_column_privilege('authenticated', 'public.comments', 'moderated_at', 'SELECT')
  and not has_column_privilege('authenticated', 'public.comments', 'updated_at', 'SELECT')
  and not has_column_privilege('authenticated', 'public.comments', 'parent_comment_id', 'SELECT'),
  'API roles cannot select moderation or reply metadata'
);

do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
end
$$;
set local role anon;

select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.visible_comment')::uuid),
  1,
  'anon can read a visible comment on an approved post'
);
select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.hidden_comment')::uuid),
  0,
  'anon cannot read a hidden comment'
);
select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.unapproved_comment')::uuid),
  0,
  'anon cannot read a comment on an unapproved post'
);
select is(
  (select count(*)::integer from public.profiles
   where id = current_setting('pethri_test.visible_author')::uuid),
  1,
  'anon can read an author profile with a visible approved comment'
);
select is(
  (select count(*)::integer from public.profiles
   where id = current_setting('pethri_test.hidden_author')::uuid),
  0,
  'anon cannot discover a profile solely through a hidden comment'
);
select is(
  (select count(*)::integer from public.profiles
   where id = current_setting('pethri_test.unapproved_author')::uuid),
  0,
  'anon cannot discover a profile solely through an unapproved-post comment'
);
select is(
  (select count(*)::integer from public.profiles
   where id = current_setting('pethri_test.suspended_author')::uuid),
  0,
  'anon cannot discover a suspended comment author profile'
);

reset role;
do $$
begin
  perform pg_catalog.set_config(
    'request.jwt.claim.sub',
    current_setting('pethri_test.ordinary_viewer'),
    true
  );
end
$$;
set local role authenticated;

select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.visible_comment')::uuid),
  1,
  'ordinary authenticated user can read a visible comment'
);
select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.hidden_comment')::uuid),
  0,
  'ordinary authenticated user cannot read another user hidden comment'
);

reset role;
do $$
begin
  perform pg_catalog.set_config(
    'request.jwt.claim.sub',
    current_setting('pethri_test.reporter_viewer'),
    true
  );
end
$$;
set local role authenticated;

select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.hidden_comment')::uuid),
  1,
  'authorized reporter retains existing editorial comment visibility'
);

reset role;
do $$
begin
  perform pg_catalog.set_config(
    'request.jwt.claim.sub',
    current_setting('pethri_test.editor_viewer'),
    true
  );
end
$$;
set local role authenticated;

select is(
  (select count(*)::integer from public.comments
   where id = current_setting('pethri_test.hidden_comment')::uuid),
  1,
  'editor retains existing editorial comment visibility'
);

reset role;
select ok(
  (
    select p.prosecdef
      and r.rolname = 'postgres'
      and p.proconfig @> array['search_path=pg_catalog, public']
    from pg_catalog.pg_proc p
    join pg_catalog.pg_roles r on r.oid = p.proowner
    where p.oid = 'public.profile_has_public_comment(uuid)'::regprocedure
  )
  and has_function_privilege(
    'anon',
    'public.profile_has_public_comment(uuid)',
    'EXECUTE'
  )
  and has_function_privilege(
    'authenticated',
    'public.profile_has_public_comment(uuid)',
    'EXECUTE'
  )
  and not exists (
    select 1
    from pg_catalog.pg_proc p,
         lateral pg_catalog.aclexplode(
           coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
         ) acl
    where p.oid = 'public.profile_has_public_comment(uuid)'::regprocedure
      and acl.grantee = 0
      and acl.privilege_type = 'EXECUTE'
  ),
  'visibility helper is postgres-owned, fixed-path, and not executable by PUBLIC'
);
select * from finish();
rollback;
