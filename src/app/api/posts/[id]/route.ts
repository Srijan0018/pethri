import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getPostsRepository } from "@/lib/repositories/posts";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  isMissingColumnError,
  isValidCategory,
  sanitizeText,
} from "@/lib/repositories/validation";
import type { EditorialSourceDetails } from "@/lib/editorial-verification";

function sanitizePatchSourceDetails(
  details: Record<string, unknown>
): EditorialSourceDetails {
  const clean: Record<string, string | null> = {};
  const allowed: Array<[keyof EditorialSourceDetails, number]> = [
    ["reporterName", 200],
    ["reportingLocation", 200],
    ["reportingNotes", 1500],
    ["fieldObservations", 1500],
    ["interviewDetails", 1500],
    ["evidenceReference", 500],
    ["issuingOrganisation", 200],
    ["referenceNumber", 160],
    ["documentDate", 64],
    ["pressReleaseTitle", 300],
    ["documentUrl", 1000],
  ];
  for (const [key, maxLen] of allowed) {
    const val = details[key];
    if (typeof val === "string" && val.trim()) {
      clean[key] = sanitizeText(val, maxLen);
    }
  }
  return clean;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;

    const { posts } = await getPostsRepository({
      postId: id,
      includePending: Boolean(
        actor &&
          !actor.profile.isSuspended &&
          actor.profile.role !== "citizen"
      ),
      viewerId: actor?.profile.id,
      includeEditorialMetadata: Boolean(
        actor &&
          !actor.profile.isSuspended &&
          actor.authSource === "supabase" &&
          actor.profile.role !== "citizen"
      ),
      limit: 1,
    });
    const post = posts[0];

    if (!post) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const { posts: localityPosts } = await getPostsRepository({
      locality: post.localityId,
      viewerId: actor?.profile.id,
      limit: 6,
    });

    const related = localityPosts
      .filter(
        (p) =>
          p.id !== post.id &&
          p.moderationStatus === "approved" &&
          (p.localityId === post.localityId || p.category === post.category)
      )
      .slice(0, 3);

    return NextResponse.json({ post, related });
  } catch (err: unknown) {
    return serviceUnavailableResponse("posts.detail.read", err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (actor.profile.isSuspended || actor.profile.role === "citizen") {
      return NextResponse.json(
        { error: "Forbidden: accredited editorial staff access required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Editorial database editing requires Supabase." },
        { status: 503 }
      );
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Editorial service unavailable." },
        { status: 503 }
      );
    }

    const { data: existing, error: lookupError } = await supabase
      .from("posts")
      .select("id, author_id, moderation_status, content_origin")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return serviceUnavailableResponse("posts.detail.lookup", lookupError);
    }
    if (!existing) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }

    const isOwner = existing.author_id === actor.profile.id;
    const canEditAll = hasActorPermission(actor, "edit_all");
    if (!isOwner && !canEditAll) {
      return NextResponse.json(
        { error: "Forbidden: you can only edit articles you authored unless granted edit-all permission." },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (body.moderationStatus === "approved") {
      return NextResponse.json(
        { error: "Publishing is a separate action. Use Approve & Publish after source verification." },
        { status: 400 }
      );
    }
    if ("sourceUrl" in body || "needsUrlVerification" in body) {
      return NextResponse.json(
        { error: "Source URL and verification status can only be changed through Verify Source." },
        { status: 400 }
      );
    }
    if ("verificationTier" in body || "verifiedBy" in body || "verifiedAt" in body) {
      return NextResponse.json(
        { error: "Verification tier can only be changed through the editorial verification workflow." },
        { status: 400 }
      );
    }

    const isUnpublishOnly =
      existing.moderation_status === "approved" &&
      (body.moderationStatus === "draft" || body.moderationStatus === "archived");

    if (isUnpublishOnly && !hasActorPermission(actor, "publish")) {
      return NextResponse.json(
        { error: "Forbidden: unpublishing a live article requires publishing permission." },
        { status: 403 }
      );
    }

    if (existing.moderation_status === "approved" && !isUnpublishOnly) {
      return NextResponse.json(
        { error: "Unpublish the article before editing its content or attach an official correction instead." },
        { status: 409 }
      );
    }

    const updates: Record<string, unknown> = {
      reviewed_by: actor.profile.id,
      reviewed_at: new Date().toISOString(),
    };

    if (typeof body.headline === "string" && body.headline.trim()) {
      updates.headline = sanitizeText(body.headline, 300);
    }
    if (typeof body.headlineKn === "string") {
      updates.headline_kn = body.headlineKn.trim()
        ? sanitizeText(body.headlineKn, 300)
        : null;
    }
    if (typeof body.body === "string" && body.body.trim()) {
      updates.body = sanitizeText(body.body, 10000);
    }
    if (typeof body.bodyKn === "string") {
      updates.body_kn = body.bodyKn.trim()
        ? sanitizeText(body.bodyKn, 10000)
        : null;
    }
    if (typeof body.localityId === "string" && body.localityId.trim()) {
      updates.locality_id = body.localityId.trim();
    }
    if (typeof body.category === "string" && isValidCategory(body.category)) {
      updates.category = body.category;
      updates.category_slug = body.category;
    }
    if (
      body.format === "article" ||
      body.format === "photo" ||
      body.format === "carousel" ||
      body.format === "moment_video" ||
      body.format === "dispatch"
    ) {
      updates.format = body.format;
    }
    if (
      body.sourceType === "external_article" ||
      body.sourceType === "original_reporting" ||
      body.sourceType === "official_source"
    ) {
      updates.source_type = body.sourceType;
    }
    if (body.sourceDetails && typeof body.sourceDetails === "object") {
      updates.source_details = sanitizePatchSourceDetails(
        body.sourceDetails as Record<string, unknown>
      );
    }
    if (typeof body.sourceAttribution === "string") {
      updates.source_attribution = body.sourceAttribution.trim()
        ? sanitizeText(body.sourceAttribution, 200)
        : null;
    }
    if (typeof body.publisherName === "string") {
      updates.publisher_name = body.publisherName.trim()
        ? sanitizeText(body.publisherName, 200)
        : null;
    }
    if (typeof body.originalPublishedAt === "string") {
      updates.original_published_at = body.originalPublishedAt.trim() || null;
    }
    if (typeof body.approxLandmark === "string") {
      updates.approx_landmark = sanitizeText(body.approxLandmark, 200);
    }
    if (
      body.contentLanguage === "en" ||
      body.contentLanguage === "kn" ||
      body.contentLanguage === "bilingual"
    ) {
      updates.content_language = body.contentLanguage;
    }
    if (Array.isArray(body.tags)) {
      updates.tags = body.tags
        .slice(0, 10)
        .map((t: unknown) => sanitizeText(String(t ?? ""), 40))
        .filter(Boolean);
    }
    if (typeof body.isBreaking === "boolean") {
      if (body.isBreaking && !hasActorPermission(actor, "breaking")) {
        return NextResponse.json(
          { error: "Forbidden: breaking news permission required." },
          { status: 403 }
        );
      }
      updates.is_breaking = body.isBreaking;
    }
    if (typeof body.isDeveloping === "boolean") {
      updates.is_developing = body.isDeveloping;
    }
    if (
      body.moderationStatus === "draft" ||
      body.moderationStatus === "pending" ||
      body.moderationStatus === "rejected" ||
      body.moderationStatus === "archived"
    ) {
      if (body.moderationStatus === "rejected" && !hasActorPermission(actor, "tip_review")) {
        return NextResponse.json(
          { error: "Forbidden: editorial review permission required to reject stories." },
          { status: 403 }
        );
      }
      updates.moderation_status = body.moderationStatus;
      updates.archived_at =
        body.moderationStatus === "archived" ? new Date().toISOString() : null;
    }

    let { error: updateError } = await supabase
      .from("posts")
      .update(updates)
      .eq("id", id);
    if (isMissingColumnError(updateError)) {
      const fallbackUpdates = { ...updates };
      delete fallbackUpdates.source_type;
      delete fallbackUpdates.source_details;
      delete fallbackUpdates.is_developing;
      delete fallbackUpdates.source_url;
      delete fallbackUpdates.publisher_name;
      delete fallbackUpdates.original_published_at;
      delete fallbackUpdates.verified_at;
      delete fallbackUpdates.content_language;
      delete fallbackUpdates.editorial_classification;
      delete fallbackUpdates.needs_url_verification;
      ({ error: updateError } = await supabase
        .from("posts")
        .update(fallbackUpdates)
        .eq("id", id));
    }
    if (updateError) {
      return serviceUnavailableResponse("posts.detail.update", updateError);
    }

    if (Array.isArray(body.media)) {
      const validMedia: Record<string, unknown>[] = body.media.filter(
        (m: unknown): m is Record<string, unknown> =>
          Boolean(m && typeof m === "object" && typeof (m as { url?: unknown }).url === "string" && (m as { url: string }).url.trim())
      );
      const { error: deleteMediaError } = await supabase
        .from("post_media")
        .delete()
        .eq("post_id", id);
      if (deleteMediaError) {
        return NextResponse.json(
          { error: "Article media could not be updated." },
          { status: 503 }
        );
      }
      if (validMedia.length > 0) {
        const baseRows = validMedia.map((m, idx) => ({
          post_id: id,
          media_type: m.mediaType === "video" ? "video" : "image",
          storage_path:
            typeof m.storagePath === "string" && m.storagePath.trim()
              ? m.storagePath.trim()
              : String(m.url).trim(),
          public_url: String(m.url).trim(),
          poster_url:
            typeof m.posterUrl === "string" && m.posterUrl.trim()
              ? m.posterUrl.trim()
              : null,
          aspect_ratio:
            m.aspectRatio === "4:5" ||
            m.aspectRatio === "1:1" ||
            m.aspectRatio === "9:16"
              ? m.aspectRatio
              : "16:9",
          sort_order: idx,
        }));
        const extRows = baseRows.map((row, idx) => {
          const media = validMedia[idx];
          return {
            ...row,
            caption:
              typeof media?.caption === "string" && media.caption.trim()
                ? sanitizeText(media.caption, 240)
                : null,
            attribution:
              typeof media?.attribution === "string" && media.attribution.trim()
                ? sanitizeText(media.attribution, 200)
                : null,
          };
        });
        let mediaInsert = await supabase.from("post_media").insert(extRows);
        if (isMissingColumnError(mediaInsert.error)) {
          mediaInsert = await supabase.from("post_media").insert(baseRows);
        }
        if (mediaInsert.error) {
          return NextResponse.json(
            { error: "Article media could not be saved." },
            { status: 503 }
          );
        }
      }
    } else if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
      const cleanUrl = body.imageUrl.trim();
      const { error: deleteMediaError } = await supabase
        .from("post_media")
        .delete()
        .eq("post_id", id);
      if (deleteMediaError) {
        return NextResponse.json(
          { error: "Article media could not be updated." },
          { status: 503 }
        );
      }
      const { error: insertMediaError } = await supabase.from("post_media").insert({
        post_id: id,
        media_type: "image",
        storage_path: cleanUrl,
        public_url: cleanUrl,
        aspect_ratio: "16:9",
        sort_order: 0,
      });
      if (insertMediaError) {
        return NextResponse.json(
          { error: "Article media could not be updated." },
          { status: 503 }
        );
      }
    }

    const refreshed = await getPostsRepository({
      postId: id,
      includePending: true,
      viewerId: actor.profile.id,
      includeEditorialMetadata: true,
      limit: 1,
    });

    return NextResponse.json({ post: refreshed.posts[0] });
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("posts.detail.patch", err);
  }
}
