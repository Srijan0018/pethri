import { NextRequest, NextResponse } from "next/server";
import { hasActorPermission, resolveRequestActor } from "@/lib/server-auth";
import { getPostsRepository } from "@/lib/repositories/posts";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { isValidCategory, sanitizeText } from "@/lib/repositories/validation";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await resolveRequestActor(req);

    const { posts } = await getPostsRepository({
      postId: id,
      includePending: Boolean(actor),
      viewerId: actor?.profile.id,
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load article." },
      { status: 503 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await resolveRequestActor(req);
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
      return NextResponse.json({ error: lookupError.message }, { status: 400 });
    }
    if (!existing) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }

    const body = await req.json();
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
      body.verificationTier === "community" ||
      body.verificationTier === "reviewed" ||
      body.verificationTier === "verified"
    ) {
      // Never allow sample articles to be marked verified journalism
      updates.verification_tier =
        existing.content_origin === "sample" &&
        body.verificationTier === "verified"
          ? "community"
          : body.verificationTier;
    }
    if (
      body.moderationStatus === "draft" ||
      body.moderationStatus === "pending" ||
      body.moderationStatus === "approved" ||
      body.moderationStatus === "archived"
    ) {
      updates.moderation_status = body.moderationStatus;
      updates.archived_at =
        body.moderationStatus === "archived" ? new Date().toISOString() : null;
    }

    const { error: updateError } = await supabase
      .from("posts")
      .update(updates)
      .eq("id", id);
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 400 });
    }

    if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
      const cleanUrl = body.imageUrl.trim();
      await supabase.from("post_media").delete().eq("post_id", id);
      await supabase.from("post_media").insert({
        post_id: id,
        media_type: "image",
        storage_path: cleanUrl,
        public_url: cleanUrl,
        aspect_ratio: "16:9",
        sort_order: 0,
      });
    }

    const refreshed = await getPostsRepository({
      postId: id,
      includePending: true,
      viewerId: actor.profile.id,
      limit: 1,
    });

    return NextResponse.json({ post: refreshed.posts[0] });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update article." },
      { status: 400 }
    );
  }
}
