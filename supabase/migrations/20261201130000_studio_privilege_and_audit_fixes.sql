-- Follow-up fixes for the Studio workflow migration.
-- Apply after 20261201120000_studio_workflow_and_modules.sql.

-- The post_media INSERT policy reads posts.author_id as authenticated.
grant select (author_id) on table public.posts to authenticated;
grant select (bucket_name) on table public.media_assets to authenticated;

-- Keep post creation column-scoped if Supabase default privileges granted
-- table-wide INSERT previously. Existing column-level grants remain in place.
revoke insert on table public.posts from public, anon, authenticated;

-- Verification writes protected post columns. Keep authorization checks in the
-- RPC and run its update as the table owner instead of granting those columns.
alter function public.verify_post_source(uuid, text, text, boolean)
  owner to postgres;
alter function public.verify_post_source(uuid, text, text, boolean)
  security definer;
alter function public.verify_post_source(uuid, text, text, boolean)
  set search_path = pg_catalog, public, pg_temp;
revoke all on function public.verify_post_source(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.verify_post_source(uuid, text, text, boolean)
  to authenticated;

alter function public.verify_post_source(uuid, text, text, boolean, text, jsonb)
  owner to postgres;
alter function public.verify_post_source(uuid, text, text, boolean, text, jsonb)
  security definer;
alter function public.verify_post_source(uuid, text, text, boolean, text, jsonb)
  set search_path = pg_catalog, public, pg_temp;
revoke all on function public.verify_post_source(uuid, text, text, boolean, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.verify_post_source(uuid, text, text, boolean, text, jsonb)
  to authenticated;

alter function public.can_verify_editorial_sources(uuid)
  owner to postgres;
alter function public.can_verify_editorial_sources(uuid)
  security definer;
alter function public.can_verify_editorial_sources(uuid)
  set search_path = pg_catalog, public, pg_temp;
revoke all on function public.can_verify_editorial_sources(uuid)
  from public, anon, authenticated;

create or replace function public.current_user_can_verify_editorial_sources()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select public.can_verify_editorial_sources(auth.uid());
$$;
alter function public.current_user_can_verify_editorial_sources()
  owner to postgres;
revoke all on function public.current_user_can_verify_editorial_sources()
  from public, anon;
grant execute on function public.current_user_can_verify_editorial_sources()
  to authenticated;

-- Let an authorised uploader clean up their own failed public-media uploads.
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "Staff delete official editorial media" on storage.objects';
    execute $policy$
      create policy "Staff delete official editorial media"
        on storage.objects for delete
        using (
          bucket_id = 'public-editorial-media'
          and (
            public.is_website_manager(auth.uid())
            or (
              owner::text = auth.uid()::text
              and public.has_reporter_permission(auth.uid(), 'media')
            )
          )
        )
    $policy$;
  end if;
end $$;

-- The trigger calls the permission helper during verification and publication.
alter function public.enforce_editorial_verification_workflow()
  owner to postgres;
alter function public.enforce_editorial_verification_workflow()
  security definer;
alter function public.enforce_editorial_verification_workflow()
  set search_path = pg_catalog, public, pg_temp;
revoke all on function public.enforce_editorial_verification_workflow()
  from public, anon, authenticated;

-- Match the API's audit visibility check; the prior policy also exposed audit
-- rows to every newsroom role.
do $$
begin
  if to_regclass('public.audit_logs') is not null then
    drop policy if exists "Audit logs editorial read" on public.audit_logs;
    create policy "Audit logs editorial read"
      on public.audit_logs for select to authenticated
      using (
        public.is_website_manager(auth.uid())
        or public.has_reporter_permission(auth.uid(), 'publish')
        or public.current_user_can_verify_editorial_sources()
      );
  end if;
end $$;
