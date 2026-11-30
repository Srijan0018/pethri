import { NextRequest, NextResponse } from "next/server";
import { resolveRequestActorForApi } from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getPostsRepository } from "@/lib/repositories/posts";
import { sanitizeText } from "@/lib/repositories/validation";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

type OverrideAction =
  | "unpublish_to_draft"
  | "reopen_review"
  | "archive"
  | "append_correction";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json(
        { error: "An authenticated Website Manager session is required." },
        { status: 401 }
      );
    }
    if (actor.profile.isSuspended || actor.profile.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: explicit editorial override actions are restricted to Website Managers." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Website Manager overrides require Supabase." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const action = body.action as OverrideAction;
    const reason = sanitizeText(body.reason, 1000);
    if (
      !["unpublish_to_draft", "reopen_review", "archive", "append_correction"].includes(
        action
      )
    ) {
      return NextResponse.json({ error: "Unsupported override action." }, { status: 400 });
    }
    if (reason.length < 10) {
      return NextResponse.json(
        { error: "An audit reason of at least 10 characters is required for Website Manager actions." },
        { status: 400 }
      );
    }

    const { id } = await context.params;
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Override service unavailable." }, { status: 503 });
    }

    const { data: existing, error: lookupError } = await supabase
      .from("posts")
      .select("id, moderation_status")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return serviceUnavailableResponse("posts.override.lookup", lookupError);
    }
    if (!existing) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    if (action === "append_correction") {
      const { error: corrError } = await supabase.from("post_corrections").insert({
        post_id: id,
        summary: reason,
        corrected_by: actor.profile.id,
      });
      if (corrError) {
        return serviceUnavailableResponse("posts.override.correction", corrError);
      }
    } else {
      const nextStatus =
        action === "unpublish_to_draft"
          ? "draft"
          : action === "reopen_review"
            ? "pending"
            : "archived";
      const { error: updateError } = await supabase
        .from("posts")
        .update({
          moderation_status: nextStatus,
          moderation_notes: `Manager override (${action}): ${reason}`,
          reviewed_by: actor.profile.id,
          reviewed_at: nowIso,
          archived_at: nextStatus === "archived" ? nowIso : null,
        })
        .eq("id", id);
      if (updateError) {
        return serviceUnavailableResponse("posts.override.update", updateError);
      }
    }

    if (action === "append_correction" || action === "reopen_review") {
      const { error: auditError } = await supabase.from("moderation_logs").insert({
        target_type: "post",
        target_id: id,
        action: `manager_${action}`,
        previous_status: existing.moderation_status,
        new_status:
          action === "append_correction"
            ? existing.moderation_status
            : "pending",
        notes: reason,
        moderator_id: actor.profile.id,
        moderator_role: actor.profile.role,
      });
      if (auditError) {
        return serviceUnavailableResponse("posts.override.audit", auditError);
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
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("posts.override", error);
  }
}
