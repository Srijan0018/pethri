import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getPostsRepository } from "@/lib/repositories/posts";
import { isMissingColumnError, sanitizeText } from "@/lib/repositories/validation";
import {
  getSourceVerificationBlockReason,
  normalizeEditorialSourceType,
  type EditorialSourceDetails,
} from "@/lib/editorial-verification";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

function sanitizeSourceDetails(raw: unknown): EditorialSourceDetails {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const details: EditorialSourceDetails = {};
  const textFields: Array<[keyof EditorialSourceDetails, number]> = [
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
  for (const [key, maxLen] of textFields) {
    const val = input[key];
    if (typeof val === "string" && val.trim()) {
      details[key] = sanitizeText(val, maxLen);
    }
  }
  return details;
}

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
    if (actor.profile.isSuspended || !hasActorPermission(actor, "verify_source")) {
      return NextResponse.json(
        { error: "Only an authorised editor, Website Manager, or permitted verifier may verify sources." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Editorial verification requires Supabase." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const sourceType = normalizeEditorialSourceType(
      typeof body.sourceType === "string" ? body.sourceType : null,
      typeof body.editorialClassification === "string"
        ? body.editorialClassification
        : null
    );
    const sourceUrl =
      typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    const sourceDetails = sanitizeSourceDetails(body.sourceDetails);
    const evidenceNote = sanitizeText(body.evidenceNote, 2000);

    if (body.confirmed !== true) {
      return NextResponse.json(
        { error: "Confirm that you reviewed the source and checked its key claims." },
        { status: 400 }
      );
    }

    const validationError = getSourceVerificationBlockReason({
      sourceType,
      sourceDetails,
      sourceUrl: sourceUrl || null,
      sourceEvidenceNote: evidenceNote,
    });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const { id } = await context.params;
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Editorial verification service unavailable." },
        { status: 503 }
      );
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
      return NextResponse.json(
        { error: "Sample articles cannot be source-verified for publication." },
        { status: 409 }
      );
    }
    if (!["draft", "pending"].includes(existing.moderation_status)) {
      return NextResponse.json(
        { error: "Source verification must be completed while the article remains draft or pending review." },
        { status: 409 }
      );
    }

    let { error: verificationError } = await supabase.rpc(
      "verify_post_source",
      {
        p_post_id: id,
        p_source_url: sourceUrl,
        p_evidence_note: evidenceNote,
        p_confirmed: true,
        p_source_type: sourceType,
        p_source_details: sourceDetails,
      }
    );

    if (
      verificationError &&
      sourceType === "external_article" &&
      /function public\.verify_post_source|schema cache/i.test(
        verificationError.message ?? ""
      )
    ) {
      ({ error: verificationError } = await supabase.rpc(
        "verify_post_source",
        {
          p_post_id: id,
          p_source_url: sourceUrl,
          p_evidence_note: evidenceNote,
          p_confirmed: true,
        }
      ));
    }

    if (verificationError) {
      const missingWorkflowSchema =
        isMissingColumnError(verificationError) ||
        /verify_post_source|schema cache/i.test(verificationError.message);
      return missingWorkflowSchema
        ? NextResponse.json(
            {
              error:
                "Apply the latest Studio editorial workflow SQL migration (20261201120000_studio_workflow_and_modules.sql) to verify this source type.",
            },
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
