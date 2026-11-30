import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { isMissingColumnError, sanitizeText } from "@/lib/repositories/validation";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (
      actor.profile.isSuspended ||
      !hasActorPermission(actor, "moderate_comments")
    ) {
      return NextResponse.json(
        { error: "Forbidden: comment moderation permission required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Comment moderation service requires Supabase." },
        { status: 503 }
      );
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Moderation service unavailable." },
        { status: 503 }
      );
    }

    const filter = req.nextUrl.searchParams.get("filter") ?? "all";
    let query = supabase
      .from("comments")
      .select(
        "id, post_id, author_id, content, is_hidden, moderation_note, moderated_by, moderated_at, created_at, author:profiles!comments_author_id_fkey(username, full_name, avatar_url), post:posts!comments_post_id_fkey(id, headline, moderation_status)"
      )
      .order("created_at", { ascending: false })
      .limit(120);

    if (filter === "hidden") query = query.eq("is_hidden", true);
    if (filter === "visible") query = query.eq("is_hidden", false);

    let { data, error } = await query;
    if (isMissingColumnError(error)) {
      let legacyQuery = supabase
        .from("comments")
        .select(
          "id, post_id, author_id, content, is_hidden, created_at, author:profiles!comments_author_id_fkey(username, full_name, avatar_url), post:posts!comments_post_id_fkey(id, headline, moderation_status)"
        )
        .order("created_at", { ascending: false })
        .limit(120);
      if (filter === "hidden") legacyQuery = legacyQuery.eq("is_hidden", true);
      if (filter === "visible") legacyQuery = legacyQuery.eq("is_hidden", false);
      ({ data, error } = await legacyQuery as unknown as {
        data: typeof data;
        error: typeof error;
      });
    }

    if (error) {
      return serviceUnavailableResponse("comments.list", error);
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    return NextResponse.json({
      comments: rows.map((row) => {
        const authorObj = Array.isArray(row.author) ? row.author[0] : row.author;
        const postObj = Array.isArray(row.post) ? row.post[0] : row.post;
        const a = (authorObj ?? {}) as Record<string, unknown>;
        const p = (postObj ?? {}) as Record<string, unknown>;
        return {
          id: String(row.id),
          postId: String(row.post_id),
          postHeadline: String(p.headline ?? "Untitled article"),
          postModerationStatus: String(p.moderation_status ?? "draft"),
          authorId: String(row.author_id),
          authorName: String(a.full_name ?? "Pethri Reader"),
          authorUsername: String(a.username ?? "reader"),
          authorAvatar: String(a.avatar_url ?? "/images/photos/pethri-town.jpg"),
          content: String(row.content ?? ""),
          isHidden: Boolean(row.is_hidden),
          moderationNote:
            typeof row.moderation_note === "string" ? row.moderation_note : null,
          moderatedBy:
            typeof row.moderated_by === "string" ? row.moderated_by : null,
          moderatedAt:
            typeof row.moderated_at === "string" ? row.moderated_at : null,
          createdAt: String(row.created_at),
        };
      }),
    });
  } catch (error) {
    return serviceUnavailableResponse("comments.list.exception", error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (
      actor.profile.isSuspended ||
      !hasActorPermission(actor, "moderate_comments")
    ) {
      return NextResponse.json(
        { error: "Forbidden: comment moderation permission required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Comment moderation requires Supabase." },
        { status: 503 }
      );
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Moderation service unavailable." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const commentId = sanitizeText(body.commentId, 80);
    if (!commentId || typeof body.isHidden !== "boolean") {
      return NextResponse.json(
        { error: "Comment ID and visibility toggle are required." },
        { status: 400 }
      );
    }

    const note = sanitizeText(body.moderationNote, 500);
    const fullUpdate = {
      is_hidden: body.isHidden,
      moderation_note: note || null,
      moderated_by: actor.profile.id,
      moderated_at: new Date().toISOString(),
    };

    let { data: updatedComment, error: updateError } = await supabase
      .from("comments")
      .update(fullUpdate)
      .eq("id", commentId)
      .select("id")
      .maybeSingle();
    if (isMissingColumnError(updateError)) {
      ({ data: updatedComment, error: updateError } = await supabase
        .from("comments")
        .update({ is_hidden: body.isHidden })
        .eq("id", commentId)
        .select("id")
        .maybeSingle());
    }

    if (updateError) {
      return serviceUnavailableResponse("comments.moderate", updateError);
    }
    if (!updatedComment) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    const { error: logError } = await supabase.from("moderation_logs").insert({
      target_type: "comment",
      target_id: commentId,
      action: body.isHidden ? "comment_hidden" : "comment_restored",
      previous_status: body.isHidden ? "visible" : "hidden",
      new_status: body.isHidden ? "hidden" : "visible",
      notes: note || (body.isHidden ? "Comment hidden by moderator." : "Comment restored."),
      moderator_id: actor.profile.id,
      moderator_role: actor.profile.role,
    });
    if (logError) {
      return serviceUnavailableResponse("comments.moderation_log.insert", logError);
    }

    return NextResponse.json({
      commentId,
      isHidden: body.isHidden,
      moderationNote: note || null,
    });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("comments.moderate.exception", error);
  }
}
