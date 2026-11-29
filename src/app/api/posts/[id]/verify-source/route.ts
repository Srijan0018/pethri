import { NextRequest, NextResponse } from "next/server";
import { resolveRequestActorForApi } from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getPostsRepository } from "@/lib/repositories/posts";
import { isMissingColumnError, sanitizeText } from "@/lib/repositories/validation";
import { isDirectSourceArticleUrl } from "@/lib/editorial-verification";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json({ error: "A signed-in Supabase editorial session is required." }, { status: 401 });
    }
    if (actor.profile.isSuspended || !["admin", "editor"].includes(actor.profile.role)) {
      return NextResponse.json({ error: "Only an active editor or admin may verify a source." }, { status: 403 });
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: "Editorial verification requires Supabase." }, { status: 503 });
    }

    const body = await req.json();
    const sourceUrl =
      typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    const evidenceNote = sanitizeText(body.evidenceNote, 2000);
    if (body.confirmed !== true) {
      return NextResponse.json(
        { error: "Confirm that you reviewed the source and checked its key claims." },
        { status: 400 }
      );
    }
    if (!isDirectSourceArticleUrl(sourceUrl)) {
      return NextResponse.json(
        { error: "Enter a direct HTTPS article permalink, not a publisher homepage." },
        { status: 400 }
      );
    }
    if (evidenceNote.length < 20) {
      return NextResponse.json(
        { error: "Add an evidence note of at least 20 characters describing which claims the article supports." },
        { status: 400 }
      );
    }

    const { id } = await context.params;
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Editorial verification service unavailable." }, { status: 503 });
    }

    const { data: existing, error: lookupError } = await supabase
      .from("posts")
      .select("id, moderation_status, content_origin")
      .eq("id", id)
      .maybeSingle();
    if (lookupError) {
      return isMissingColumnError(lookupError)
        ? NextResponse.json(
            { error: "Apply the editorial workflow migration before verifying sources." },
            { status: 503 }
          )
        : serviceUnavailableResponse("posts.verify_source.lookup", lookupError);
    }
    if (!existing) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    if (existing.content_origin === "sample") {
      return NextResponse.json({ error: "Sample articles cannot be source-verified for publication." }, { status: 409 });
    }
    if (!["draft", "pending"].includes(existing.moderation_status)) {
      return NextResponse.json(
        { error: "Source verification must be completed while the article remains draft or pending review." },
        { status: 409 }
      );
    }

    const { error: verificationError } = await supabase.rpc(
      "verify_post_source",
      {
        p_post_id: id,
        p_source_url: sourceUrl,
        p_evidence_note: evidenceNote,
        p_confirmed: true,
      }
    );
    if (verificationError) {
      const missingWorkflowSchema =
        isMissingColumnError(verificationError) ||
        /verify_post_source|schema cache/i.test(verificationError.message);
      return missingWorkflowSchema
        ? NextResponse.json(
            { error: "Apply the editorial workflow migration before verifying sources." },
            { status: 503 }
          )
        : serviceUnavailableResponse(
            "posts.verify_source.apply",
            verificationError
          );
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
    return serviceUnavailableResponse("posts.verify_source", error);
  }
}
