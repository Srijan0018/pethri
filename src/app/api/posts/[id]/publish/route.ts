import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getPublishingBlockReason } from "@/lib/editorial-verification";
import { getPostsRepository } from "@/lib/repositories/posts";
import { isMissingColumnError } from "@/lib/repositories/validation";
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
      return NextResponse.json(
        { error: "A signed-in Supabase editorial session is required." },
        { status: 401 }
      );
    }
    if (actor.profile.isSuspended || !hasActorPermission(actor, "publish")) {
      return NextResponse.json(
        { error: "Active publishing permission is required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Editorial publishing requires Supabase." },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Editorial publishing service unavailable." },
        { status: 503 }
      );
    }

    type PublishLookupRow = {
      id: string;
      moderation_status: string;
      content_origin: string | null;
      editorial_classification: string | null;
      needs_url_verification: boolean | null;
      source_url: string | null;
      source_evidence_note: string | null;
      verified_by: string | null;
      verified_at: string | null;
      source_type?: string | null;
      source_details?: Record<string, unknown> | null;
    };

    let post: PublishLookupRow | null = null;
    let lookupError: { code?: string; message: string } | null = null;

    const fullLookup = await supabase
      .from("posts")
      .select(
        "id, moderation_status, content_origin, editorial_classification, needs_url_verification, source_url, source_evidence_note, verified_by, verified_at, source_type, source_details"
      )
      .eq("id", id)
      .maybeSingle();

    post = fullLookup.data as PublishLookupRow | null;
    lookupError = fullLookup.error;

    if (isMissingColumnError(lookupError)) {
      const legacyLookup = await supabase
        .from("posts")
        .select(
          "id, moderation_status, content_origin, editorial_classification, needs_url_verification, source_url, source_evidence_note, verified_by, verified_at"
        )
        .eq("id", id)
        .maybeSingle();
      post = legacyLookup.data as PublishLookupRow | null;
      lookupError = legacyLookup.error;
    }

    if (lookupError) {
      const missingWorkflowSchema = isMissingColumnError(lookupError);
      return missingWorkflowSchema
        ? NextResponse.json(
            { error: "Apply the editorial workflow migration before publishing." },
            { status: 503 }
          )
        : serviceUnavailableResponse("posts.publish.lookup", lookupError);
    }
    if (!post) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    if (post.moderation_status === "approved") {
      return NextResponse.json({ error: "Article is already published." }, { status: 409 });
    }
    if (!["draft", "pending"].includes(post.moderation_status)) {
      return NextResponse.json(
        { error: "Only a draft or pending article can be published." },
        { status: 409 }
      );
    }

    const blockReason = getPublishingBlockReason({
      editorialClassification: post.editorial_classification,
      sourceType: post.source_type,
      sourceDetails: post.source_details as Record<string, string | null> | null,
      needsUrlVerification: post.needs_url_verification,
      sourceUrl: post.source_url,
      sourceEvidenceNote: post.source_evidence_note,
      verifiedBy: post.verified_by,
      verifiedAt: post.verified_at,
    });
    if (blockReason || post.content_origin === "sample") {
      return NextResponse.json(
        { error: blockReason ?? "Sample articles cannot be published." },
        { status: 409 }
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from("posts")
      .update({
        moderation_status: "approved",
        reviewed_by: actor.profile.id,
        reviewed_at: new Date().toISOString(),
        archived_at: null,
      })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (updateError) {
      return isMissingColumnError(updateError)
        ? NextResponse.json(
            { error: "Apply the editorial workflow migration before publishing." },
            { status: 503 }
          )
        : serviceUnavailableResponse("posts.publish.update", updateError);
    }
    if (!updated) {
      return NextResponse.json(
        { error: "Article could not be published under the current RLS permissions." },
        { status: 403 }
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
    return serviceUnavailableResponse("posts.publish", error);
  }
}
