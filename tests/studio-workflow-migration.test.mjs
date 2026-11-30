import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(
  new URL(
    "../supabase/migrations/20261201130000_studio_privilege_and_audit_fixes.sql",
    import.meta.url
  ),
  "utf8"
);
const workflowMigration = await readFile(
  new URL(
    "../supabase/migrations/20261201120000_studio_workflow_and_modules.sql",
    import.meta.url
  ),
  "utf8"
);

test("grants only the post column required by the post-media policy", () => {
  assert.match(migration, /grant select \(author_id\).*public\.posts to authenticated/i);
  assert.match(migration, /revoke insert on table public\.posts from public, anon, authenticated/i);
});

test("runs verification RPCs as the owner while preserving authenticated-only execution", () => {
  assert.match(migration, /verify_post_source\(uuid, text, text, boolean, text, jsonb\)[\s\S]*?security definer/i);
  assert.match(migration, /revoke all on function public\.verify_post_source\(uuid, text, text, boolean, text, jsonb\)[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.verify_post_source\(uuid, text, text, boolean, text, jsonb\)[\s\S]*?to authenticated/i);
});

test("narrows audit log visibility to managers, publishers, and source verifiers", () => {
  assert.match(migration, /is_website_manager\(auth\.uid\(\)\)[\s\S]*?has_reporter_permission\(auth\.uid\(\), 'publish'\)[\s\S]*?current_user_can_verify_editorial_sources\(\)/i);
  assert.doesNotMatch(migration, /or public\.is_editorial_staff\(auth\.uid\(\)\)/i);
  assert.match(migration, /revoke all on function public\.can_verify_editorial_sources\(uuid\)[\s\S]*?from public, anon, authenticated/i);
});

test("adds the audit summary column before granting it", () => {
  assert.match(
    workflowMigration,
    /alter table public\.audit_logs[\s\S]*?add column if not exists summary text[\s\S]*?grant select[\s\S]*?summary[\s\S]*?on table public\.audit_logs/i
  );
});

test("allows only managers or authorised uploaders to remove official media", () => {
  assert.match(migration, /bucket_id = 'public-editorial-media'[\s\S]*?owner::text = auth\.uid\(\)::text[\s\S]*?has_reporter_permission\(auth\.uid\(\), 'media'\)/i);
});
