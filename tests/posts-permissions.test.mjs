import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  authorizePostCreateRequest,
  insertPostWithClient,
} from "../src/lib/repositories/post-create.ts";

const VALID_BODY = {
  headline: "Mangaluru Port Freight Update",
  body: "Verified local dispatch on cargo throughput.",
  localityId: "10000000-0000-4000-8000-000000000002",
  category: "news",
  moderationStatus: "draft",
  publishMode: "newsroom",
};

const MANAGER_ACTOR = {
  profile: {
    id: "00000000-0000-4000-8000-000000000001",
    role: "admin",
    isSuspended: false,
  },
  authSource: "supabase",
  permissions: {
    publish: true,
    breaking: true,
  },
};

const CITIZEN_ACTOR = {
  profile: {
    id: "00000000-0000-4000-8000-000000000002",
    role: "citizen",
    isSuspended: false,
  },
  authSource: "supabase",
  permissions: {
    publish: false,
    breaking: false,
  },
};

test("authenticated Website Manager can authorize and create a draft post with minimal id projection", async () => {
  const decision = authorizePostCreateRequest(MANAGER_ACTOR, VALID_BODY, true);
  assert.deepEqual(decision, { ok: true });

  const calls = [];
  const fakeClient = {
    from(table) {
      return {
        insert(values) {
          calls.push({ table, values });
          if (table === "posts") {
            return {
              select(columns) {
                calls.push({ table, select: columns });
                return {
                  async single() {
                    return { data: { id: "post-uuid-123" }, error: null };
                  },
                };
              },
            };
          }
          return Promise.resolve({ error: null });
        },
      };
    },
  };

  const result = await insertPostWithClient(fakeClient, {
    authorId: MANAGER_ACTOR.profile.id,
    localityId: VALID_BODY.localityId,
    category: "news",
    headline: VALID_BODY.headline,
    body: VALID_BODY.body,
    publishMode: "newsroom",
    moderationStatus: "draft",
    media: [
      {
        mediaType: "image",
        url: "/images/photos/pethri-town.jpg",
        aspectRatio: "16:9",
      },
    ],
  });

  assert.deepEqual(result, {
    post: { id: "post-uuid-123" },
    isDatabaseConnected: true,
  });
  assert.equal(calls[0].table, "posts");
  assert.equal(calls[0].values.moderation_status, "draft");
  assert.equal(calls[0].values.editorial_classification, "UNVERIFIED");
  assert.equal(calls[0].values.needs_url_verification, true);
  assert.equal(calls[1].select, "id");
  assert.equal(calls[2].table, "post_media");
  assert.equal(calls[2].values[0].post_id, "post-uuid-123");
});

test("normal user cannot publish directly or submit newsroom/breaking posts", () => {
  const directPublishAttempt = authorizePostCreateRequest(
    CITIZEN_ACTOR,
    { ...VALID_BODY, publishMode: "citizen", moderationStatus: "approved" },
    true
  );
  assert.equal(directPublishAttempt.ok, false);
  assert.equal(directPublishAttempt.status, 400);

  const newsroomAttempt = authorizePostCreateRequest(
    CITIZEN_ACTOR,
    { ...VALID_BODY, publishMode: "newsroom", moderationStatus: "draft" },
    true
  );
  assert.equal(newsroomAttempt.ok, false);
  assert.equal(newsroomAttempt.status, 403);

  const sponsoredAttempt = authorizePostCreateRequest(
    CITIZEN_ACTOR,
    { ...VALID_BODY, publishMode: "sponsored", moderationStatus: "draft" },
    true
  );
  assert.equal(sponsoredAttempt.ok, false);
  assert.equal(sponsoredAttempt.status, 403);

  const breakingAttempt = authorizePostCreateRequest(
    CITIZEN_ACTOR,
    {
      ...VALID_BODY,
      publishMode: "citizen",
      moderationStatus: "pending",
      isBreaking: true,
    },
    true
  );
  assert.equal(breakingAttempt.ok, false);
  assert.equal(breakingAttempt.status, 403);
});

test("anonymous or suspended users cannot insert posts", () => {
  const anonDecision = authorizePostCreateRequest(null, VALID_BODY, true);
  assert.equal(anonDecision.ok, false);
  assert.equal(anonDecision.status, 401);

  const suspendedDecision = authorizePostCreateRequest(
    {
      ...MANAGER_ACTOR,
      profile: { ...MANAGER_ACTOR.profile, isSuspended: true },
    },
    VALID_BODY,
    true
  );
  assert.equal(suspendedDecision.ok, false);
  assert.equal(suspendedDecision.status, 403);
});

test("preserves original PostgreSQL 42501 error code from posts and post_media inserts", async () => {
  const pg42501 = { code: "42501", message: "permission denied for table posts" };
  const postFailClient = {
    from() {
      return {
        insert() {
          return {
            select() {
              return {
                async single() {
                  return { data: null, error: pg42501 };
                },
              };
            },
          };
        },
      };
    },
  };

  await assert.rejects(
    () =>
      insertPostWithClient(postFailClient, {
        authorId: MANAGER_ACTOR.profile.id,
        localityId: VALID_BODY.localityId,
        category: "news",
        headline: VALID_BODY.headline,
        body: VALID_BODY.body,
        publishMode: "newsroom",
      }),
    (err) => err && err.code === "42501"
  );

  const media42501 = {
    code: "42501",
    message: "permission denied for table post_media",
  };
  const mediaFailClient = {
    from(table) {
      return {
        insert() {
          if (table === "posts") {
            return {
              select() {
                return {
                  async single() {
                    return { data: { id: "post-uuid-123" }, error: null };
                  },
                };
              },
            };
          }
          return Promise.resolve({ error: media42501 });
        },
      };
    },
  };

  await assert.rejects(
    () =>
      insertPostWithClient(mediaFailClient, {
        authorId: MANAGER_ACTOR.profile.id,
        localityId: VALID_BODY.localityId,
        category: "news",
        headline: VALID_BODY.headline,
        body: VALID_BODY.body,
        publishMode: "newsroom",
        media: [{ mediaType: "image", url: "/images/photos/pethri-town.jpg" }],
      }),
    (err) => err && err.code === "42501"
  );
});

test("migration grants column-scoped INSERT only to authenticated and never disables RLS", () => {
  const migrationPath = path.resolve(
    process.cwd(),
    "supabase",
    "migrations",
    "20261130190000_posts_authenticated_insert_columns.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  const normalized = sql.toLowerCase();

  assert.match(normalized, /grant insert\s*\(/);
  assert.match(normalized, /on table public\.posts to authenticated;/);
  assert.match(normalized, /grant select \(id\) on table public\.posts to authenticated;/);
  assert.doesNotMatch(normalized, /grant insert on table public\.posts/);
  assert.doesNotMatch(normalized, /\bto\s+(anon|public)\b/);
  assert.doesNotMatch(normalized, /disable row level security/);
});
