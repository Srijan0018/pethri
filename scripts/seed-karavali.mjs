#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath, { override = false } = {}) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (override || !process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env"));
loadEnvFile(path.resolve(process.cwd(), ".env.local"), { override: true });

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
)?.trim();
const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();

if (!supabaseUrl) {
  console.error(
    "Local seeding stopped: set NEXT_PUBLIC_SUPABASE_URL in .env or .env.local."
  );
  process.exit(1);
}

if (!publishableKey) {
  console.error(
    "Local seeding stopped: set NEXT_PUBLIC_SUPABASE_ANON_KEY in .env or .env.local."
  );
  process.exit(1);
}

if (!secretKey) {
  console.error(
    "Local seeding stopped: SUPABASE_SECRET_KEY is missing.\n" +
      "Add SUPABASE_SECRET_KEY to a local .env or .env.local file only.\n" +
      "Do not add it to NEXT_PUBLIC_* variables or deploy it to Vercel."
  );
  process.exit(1);
}

const seedPath = path.resolve(
  process.cwd(),
  "supabase",
  "data",
  "karavali-research-seed.json"
);

if (!fs.existsSync(seedPath)) {
  console.error(`Local seeding stopped: seed file not found at ${seedPath}`);
  process.exit(1);
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));

const privilegedClient = createClient(supabaseUrl, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const publicClient = createClient(supabaseUrl, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const report = {
  eligibleRealArticles: 0,
  inserted: 0,
  updated: 0,
  skippedExistingProtected: 0,
  skippedDuplicate: 0,
  skippedUnverified: 0,
  leftDraftPending: 0,
  privilegedVerifiedSeedPosts: 0,
  privilegedPersistenceVerification: "not run",
  publiclyVisibleSeedDrafts: 0,
  publicApprovedControlVerified: false,
  publicRlsVerification: "not run",
};
const affectedSeedPostIds = new Set();

async function run() {
  // Schema validation: confirm the privileged client can read every field used below.
  const { data: localities, error: localityError } = await privilegedClient
    .from("localities")
    .select("id, slug, name");
  if (localityError) {
    if (
      localityError.message.toLowerCase().includes("permission denied") ||
      localityError.message.toLowerCase().includes("forbidden")
    ) {
      throw new Error(
        "Supabase rejected the local secret key or it lacks privileged access. " +
          "Set SUPABASE_SECRET_KEY to the matching project's server secret key in .env.local."
      );
    }
    throw new Error(`Could not inspect public.localities: ${localityError.message}`);
  }

  const { error: postSchemaError } = await privilegedClient
    .from("posts")
    .select(
      "id, headline, publisher_name, locality_id, author_id, moderation_status, reviewed_by, reviewed_at, content_origin"
    )
    .limit(1);
  if (postSchemaError) {
    throw new Error(`Could not inspect public.posts: ${postSchemaError.message}`);
  }

  const { data: staffProfiles, error: staffError } = await privilegedClient
    .from("profiles")
    .select("id, role")
    .in("role", ["editor", "admin", "journalist", "correspondent"])
    .eq("is_suspended", false)
    .limit(1);
  if (staffError) {
    throw new Error(`Could not find an editorial staff author: ${staffError.message}`);
  }

  const staffAuthorId = staffProfiles?.[0]?.id ?? null;
  if (!staffAuthorId) {
    throw new Error(
      "Could not seed real records: no active editorial staff profile exists."
    );
  }

  const localityBySlug = new Map(
    (localities ?? []).map((row) => [String(row.slug).toLowerCase(), row])
  );

  const { data: allPosts, error: allPostsError } = await privilegedClient
    .from("posts")
    .select(
      "id, headline, publisher_name, moderation_status, reviewed_by, reviewed_at"
    );
  if (allPostsError) {
    throw new Error(`Could not inspect existing posts: ${allPostsError.message}`);
  }

  const postById = new Map((allPosts ?? []).map((post) => [post.id, post]));
  const duplicateKeys = new Set(
    (allPosts ?? []).map(
      (post) =>
        `${String(post.publisher_name ?? "").trim().toLowerCase()}::${String(
          post.headline ?? ""
        )
          .trim()
          .toLowerCase()}`
    )
  );

  for (const item of seed.articles) {
    if (item.editorialClassification !== "REAL") {
      report.skippedUnverified += 1;
      continue;
    }
    if (!item.sourceUrl || !item.sourceAttribution) {
      report.skippedUnverified += 1;
      continue;
    }

    report.eligibleRealArticles += 1;

    const locality = localityBySlug.get(String(item.localitySlug).toLowerCase());
    if (!locality) {
      throw new Error(`Missing required locality slug '${item.localitySlug}'.`);
    }

    const existing = postById.get(item.id);
    if (existing) {
      if (
        existing.reviewed_by ||
        existing.reviewed_at ||
        existing.moderation_status === "approved" ||
        existing.moderation_status === "rejected" ||
        existing.moderation_status === "archived"
      ) {
        report.skippedExistingProtected += 1;
        continue;
      }

      const { error: updateError } = await privilegedClient
        .from("posts")
        .update({
          locality_id: locality.id,
          category: item.category,
          headline: item.headline,
          headline_kn: item.headlineKn,
          body: item.body,
          body_kn: item.bodyKn,
          source_attribution: item.sourceAttribution,
          source_url: item.sourceUrl,
          publisher_name: item.publisherName,
          original_published_at: item.originalPublishedAt,
          content_language: item.contentLanguage,
          editorial_classification: "REAL",
          needs_url_verification: false,
          source_lookup_query: item.sourceLookupQuery,
          tags: item.tags ?? [],
          moderation_status: "draft",
          is_breaking: false,
          content_origin: "real",
        })
        .eq("id", item.id);
      if (updateError) {
        throw new Error(`Could not update draft article '${item.headline}': ${updateError.message}`);
      }
      affectedSeedPostIds.add(item.id);
      report.updated += 1;
      report.leftDraftPending += 1;
      continue;
    }

    const duplicateKey =
      `${String(item.publisherName).trim().toLowerCase()}::` +
      `${item.headline.trim().toLowerCase()}`;
    if (duplicateKeys.has(duplicateKey)) {
      report.skippedDuplicate += 1;
      continue;
    }

    const { error: insertError } = await privilegedClient.from("posts").insert({
      id: item.id,
      author_id: staffAuthorId,
      locality_id: locality.id,
      category: item.category,
      format: item.imageUrl ? "photo" : "dispatch",
      source_kind: "newsroom",
      headline: item.headline,
      headline_kn: item.headlineKn,
      body: item.body,
      body_kn: item.bodyKn,
      is_breaking: false,
      is_moment: false,
      verification_tier: "reviewed",
      moderation_status: "draft",
      content_origin: "real",
      source_attribution: item.sourceAttribution,
      source_url: item.sourceUrl,
      publisher_name: item.publisherName,
      original_published_at: item.originalPublishedAt,
      content_language: item.contentLanguage,
      editorial_classification: "REAL",
      needs_url_verification: false,
      source_lookup_query: item.sourceLookupQuery,
      tags: item.tags ?? [],
      approx_landmark: locality.name,
      share_precise_location: false,
    });
    if (insertError) {
      throw new Error(`Could not insert draft article '${item.headline}': ${insertError.message}`);
    }
    affectedSeedPostIds.add(item.id);

    if (item.imageUrl) {
      const mediaId = item.id.replace(
        /^20000000-/,
        "21000000-"
      );
      const { error: mediaError } = await privilegedClient
        .from("post_media")
        .upsert(
          {
            id: mediaId,
            post_id: item.id,
            media_type: "image",
            storage_path: item.imageUrl,
            public_url: item.imageUrl,
            aspect_ratio: "16:9",
            sort_order: 0,
          },
          { onConflict: "id" }
        );
      if (mediaError) {
        throw new Error(`Could not attach media to '${item.headline}': ${mediaError.message}`);
      }
    }

    duplicateKeys.add(duplicateKey);
    postById.set(item.id, { ...item, moderation_status: "draft" });
    report.inserted += 1;
    report.leftDraftPending += 1;
  }

  const affectedIds = [...affectedSeedPostIds];
  report.privilegedPersistenceVerification = "failed";
  const { data: persistedPosts, error: persistenceError } = affectedIds.length
    ? await privilegedClient
        .from("posts")
        .select("id, moderation_status, content_origin")
        .in("id", affectedIds)
    : { data: [], error: null };
  if (persistenceError) {
    throw new Error(
      `Could not verify seeded posts with the privileged client: ${persistenceError.message}`
    );
  }

  const persistedById = new Map(
    (persistedPosts ?? []).map((post) => [post.id, post])
  );
  const invalidPersistedIds = affectedIds.filter((id) => {
    const post = persistedById.get(id);
    return (
      !post ||
      post.content_origin !== "real" ||
      !["draft", "pending"].includes(post.moderation_status)
    );
  });
  if (invalidPersistedIds.length > 0) {
    throw new Error(
      `Privileged persistence verification failed for ${invalidPersistedIds.length} seeded post(s): missing, non-real, or outside draft/pending status.`
    );
  }
  report.privilegedVerifiedSeedPosts = persistedById.size;
  report.privilegedPersistenceVerification = "passed";

  report.publicRlsVerification = "failed";
  const { data: visibleSeedPosts, error: publicSeedError } = affectedIds.length
    ? await publicClient
        .from("posts")
        .select("id, moderation_status, content_origin")
        .in("id", affectedIds)
    : { data: [], error: null };
  if (publicSeedError) {
    throw new Error(
      `Could not verify anonymous draft visibility: ${publicSeedError.message}`
    );
  }

  report.publiclyVisibleSeedDrafts = visibleSeedPosts?.length ?? 0;
  if (report.publiclyVisibleSeedDrafts > 0) {
    throw new Error(
      "Public RLS verification failed: one or more seeded draft/pending posts are anonymously visible."
    );
  }

  report.publicRlsVerification = "inconclusive";
  const { data: approvedControlPosts, error: approvedControlError } =
    await privilegedClient
      .from("posts")
      .select("id, moderation_status")
      .eq("moderation_status", "approved")
      .limit(1);
  if (approvedControlError) {
    report.publicRlsVerification = "failed";
    throw new Error(
      `Could not find an approved control post: ${approvedControlError.message}`
    );
  }

  const approvedControlPost = approvedControlPosts?.[0];
  if (!approvedControlPost) {
    throw new Error(
      "Public RLS verification is inconclusive: no approved post is available as a control."
    );
  }

  const { data: visibleControlPost, error: publicControlError } =
    await publicClient
      .from("posts")
      .select("id, moderation_status")
      .eq("id", approvedControlPost.id)
      .maybeSingle();
  if (publicControlError) {
    report.publicRlsVerification = "failed";
    throw new Error(
      `Could not verify the approved control post publicly: ${publicControlError.message}`
    );
  }

  if (
    !visibleControlPost ||
    visibleControlPost.moderation_status !== "approved"
  ) {
    report.publicRlsVerification = "failed";
    throw new Error(
      "Public RLS verification failed: the approved control post was not visible to the anonymous client."
    );
  }

  report.publicApprovedControlVerified = true;
  report.publicRlsVerification = "passed";

  console.log("=== PETHRI LOCAL REAL-NEWS SEED REPORT ===");
  console.log(`Eligible REAL articles : ${report.eligibleRealArticles}`);
  console.log(`Inserted                : ${report.inserted}`);
  console.log(`Updated (still draft)   : ${report.updated}`);
  console.log(`Skipped protected       : ${report.skippedExistingProtected}`);
  console.log(`Skipped duplicate       : ${report.skippedDuplicate}`);
  console.log(`Skipped UNVERIFIED      : ${report.skippedUnverified}`);
  console.log(`Draft/Pending records   : ${report.leftDraftPending}`);
  console.log(
    `Privileged persistence  : ${report.privilegedPersistenceVerification} (${report.privilegedVerifiedSeedPosts}/${affectedSeedPostIds.size})`
  );
  console.log(`Public draft exposure   : ${report.publiclyVisibleSeedDrafts}`);
  console.log(
    `Approved control public : ${report.publicApprovedControlVerified ? "verified" : "not verified"}`
  );
  console.log(`Public RLS verification : ${report.publicRlsVerification}`);
  console.log("Published records       : 0");
}

run().catch((error) => {
  const message =
    error instanceof Error ? error.message : "Unknown seeding failure";
  console.error(`Seed workflow failed or verification is incomplete: ${message}`);
  console.error(
    `Privileged persistence verification: ${report.privilegedPersistenceVerification} (${report.privilegedVerifiedSeedPosts}/${affectedSeedPostIds.size})`
  );
  console.error(`Public RLS verification: ${report.publicRlsVerification}`);
  process.exit(1);
});
