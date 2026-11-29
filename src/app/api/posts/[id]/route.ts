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
      includePending: Boolean(actor),
      viewerId: actor?.profile.id,
      includeEditorialMetadata: Boolean(
        actor &&
          actor.authSource === "supabase" &&
          hasActorPermission(actor, "tip_review")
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
    if (
      !hasActorPermission(actor, "publish") &&
      !hasActorPermission(actor, "tip_review")
    ) {
      return NextResponse.json(
        { error: "Forbidden: editorial editing permission required." },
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
      .select("id, content_origin")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return serviceUnavailableResponse("posts.detail.lookup", lookupError);
    }
    if (!existing) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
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
    if ("verificationTier" in body) {
      return NextResponse.json(
        { error: "Verification tier can only be changed through the editorial verification workflow." },
        { status: 400 }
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
    if (
      body.contentLanguage === "en" ||
      body.contentLanguage === "kn" ||
      body.contentLanguage === "bilingual"
    ) {
      updates.content_language = body.contentLanguage;
    }
    if (
      body.editorialClassification === "REAL" ||
      body.editorialClassification === "SAMPLE" ||
      body.editorialClassification === "UNVERIFIED"
    ) {
      updates.editorial_classification =
        existing.content_origin === "sample"
          ? "SAMPLE"
          : body.editorialClassification;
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
    if (
      body.moderationStatus === "draft" ||
      body.moderationStatus === "pending" ||
      body.moderationStatus === "rejected" ||
      body.moderationStatus === "archived"
    ) {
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

    if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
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
