import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { insertPostWithClient } from "@/lib/repositories/post-create";
import {
  isMissingColumnError,
  isValidCategory,
  sanitizeText,
} from "@/lib/repositories/validation";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import type { PostCategory } from "@/types/pethri";

export async function GET(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (actor.profile.isSuspended || !hasActorPermission(actor, "tip_review")) {
      return NextResponse.json(
        { error: "Forbidden: news tip review permission required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "News tip service requires Supabase." },
        { status: 503 }
      );
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Tip service unavailable." }, { status: 503 });
    }

    const statusFilter = sanitizeText(req.nextUrl.searchParams.get("status"), 30);

    let tipQuery = supabase
      .from("news_tips")
      .select(
        "id, locality_id, category_slug, headline, details, approx_landmark, status, assigned_to, review_notes, converted_post_id, reviewed_by, reviewed_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (statusFilter && statusFilter !== "all") {
      tipQuery = tipQuery.eq("status", statusFilter);
    }

    let { data: tipsData, error: tipsError } = await tipQuery;
    if (isMissingColumnError(tipsError)) {
      let legacyQuery = supabase
        .from("news_tips")
        .select(
          "id, locality_id, category_slug, headline, details, approx_landmark, status, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (statusFilter && statusFilter !== "all") {
        legacyQuery = legacyQuery.eq("status", statusFilter);
      }
      ({ data: tipsData, error: tipsError } = await legacyQuery as unknown as {
        data: typeof tipsData;
        error: typeof tipsError;
      });
    }

    if (tipsError) {
      return serviceUnavailableResponse("news_tips.read", tipsError);
    }

    const tipsRows = (tipsData ?? []) as Array<Record<string, unknown>>;
    const tipIds = tipsRows.map((t) => String(t.id));
    const localityIds = [
      ...new Set(
        tipsRows
          .map((t) => t.locality_id)
          .filter((v): v is string => typeof v === "string" && v.length > 0)
      ),
    ];
    const assigneeIds = [
      ...new Set(
        tipsRows
          .map((t) => t.assigned_to)
          .filter((v): v is string => typeof v === "string" && v.length > 0)
      ),
    ];

    const [locRes, staffRes, attRes] = await Promise.all([
      localityIds.length
        ? supabase.from("localities").select("id, name").in("id", localityIds)
        : Promise.resolve({ data: [], error: null }),
      assigneeIds.length
        ? supabase
            .from("profiles")
            .select("id, full_name, username")
            .in("id", assigneeIds)
        : Promise.resolve({ data: [], error: null }),
      tipIds.length
        ? supabase
            .from("news_tip_attachments")
            .select("id, tip_id, file_name, mime_type, file_size_bytes, storage_path, is_confidential, created_at")
            .in("tip_id", tipIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (locRes.error) {
      return serviceUnavailableResponse("news_tips.localities.read", locRes.error);
    }
    if (staffRes.error) {
      return serviceUnavailableResponse("news_tips.assignees.read", staffRes.error);
    }
    if (attRes.error) {
      return serviceUnavailableResponse("news_tips.attachments.read", attRes.error);
    }

    const locMap = new Map(
      (locRes.data ?? []).map((l) => [String(l.id), String(l.name)])
    );
    const staffMap = new Map(
      (staffRes.data ?? []).map((p) => [
        String(p.id),
        String(p.full_name || p.username || "Staff"),
      ])
    );

    const attachmentsByTip = new Map<
      string,
      Array<{
        id: string;
        tipId: string;
        fileName: string;
        mimeType: string;
        fileSizeBytes: number | null;
        isConfidential: boolean;
        signedUrl: string | null;
        createdAt: string;
      }>
    >();

    for (const att of attRes.data ?? []) {
      let signedUrl: string | null = null;
      if (att.storage_path) {
        const { data: signed, error: signError } = await supabase.storage
          .from("private-tip-evidence")
          .createSignedUrl(att.storage_path, 300);
        if (signError) {
          return serviceUnavailableResponse("news_tips.attachment.sign", signError);
        }
        signedUrl = signed?.signedUrl ?? null;
      }
      const list = attachmentsByTip.get(att.tip_id) ?? [];
      list.push({
        id: att.id,
        tipId: att.tip_id,
        fileName: att.file_name,
        mimeType: att.mime_type,
        fileSizeBytes: att.file_size_bytes ?? null,
        isConfidential: Boolean(att.is_confidential),
        signedUrl,
        createdAt: att.created_at,
      });
      attachmentsByTip.set(att.tip_id, list);
    }

    return NextResponse.json({
      tips: tipsRows.map((row) => ({
        id: String(row.id),
        localityId: String(row.locality_id ?? ""),
        localityName: locMap.get(String(row.locality_id ?? "")) ?? "Karavali",
        categorySlug: String(row.category_slug ?? "news"),
        headline: String(row.headline ?? ""),
        details: String(row.details ?? ""),
        approxLandmark:
          typeof row.approx_landmark === "string" ? row.approx_landmark : "",
        status: String(row.status ?? "new"),
        assignedTo:
          typeof row.assigned_to === "string" ? row.assigned_to : null,
        assignedToName:
          typeof row.assigned_to === "string"
            ? staffMap.get(row.assigned_to) ?? null
            : null,
        reviewNotes:
          typeof row.review_notes === "string" ? row.review_notes : null,
        convertedPostId:
          typeof row.converted_post_id === "string"
            ? row.converted_post_id
            : null,
        reviewedBy:
          typeof row.reviewed_by === "string" ? row.reviewed_by : null,
        reviewedAt:
          typeof row.reviewed_at === "string" ? row.reviewed_at : null,
        attachments: attachmentsByTip.get(String(row.id)) ?? [],
        createdAt: String(row.created_at),
      })),
    });
  } catch (error) {
    return serviceUnavailableResponse("news_tips.read.exception", error);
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
    if (actor.profile.isSuspended || !hasActorPermission(actor, "tip_review")) {
      return NextResponse.json(
        { error: "Forbidden: news tip review permission required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: "Tip actions require Supabase." }, { status: 503 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Tip service unavailable." }, { status: 503 });
    }

    const body = await req.json();
    const tipId = sanitizeText(body.tipId, 80);
    if (!tipId) {
      return NextResponse.json({ error: "Tip ID is required." }, { status: 400 });
    }

    if (body.action === "convert_to_draft") {
      let { data: tip, error: tipLookupErr } = await supabase
        .from("news_tips")
        .select(
          "id, locality_id, category_slug, headline, details, approx_landmark, status, converted_post_id"
        )
        .eq("id", tipId)
        .maybeSingle();

      if (isMissingColumnError(tipLookupErr)) {
        ({ data: tip, error: tipLookupErr } = await supabase
          .from("news_tips")
          .select(
            "id, locality_id, category_slug, headline, details, approx_landmark, status"
          )
          .eq("id", tipId)
          .maybeSingle() as unknown as {
          data: typeof tip;
          error: typeof tipLookupErr;
        });
      }

      if (tipLookupErr) {
        return serviceUnavailableResponse("news_tips.convert.lookup", tipLookupErr);
      }
      if (!tip) {
        return NextResponse.json({ error: "News tip not found." }, { status: 404 });
      }
      if (tip.converted_post_id) {
        return NextResponse.json(
          {
            error: "This tip has already been converted into an editorial draft.",
            postId: tip.converted_post_id,
          },
          { status: 409 }
        );
      }

      const category: PostCategory = isValidCategory(tip.category_slug)
        ? tip.category_slug
        : "news";

      const created = await insertPostWithClient(supabase, {
        authorId: actor.profile.id,
        localityId: tip.locality_id,
        category,
        headline: sanitizeText(tip.headline, 300),
        body: sanitizeText(tip.details, 10000),
        format: "dispatch",
        publishMode: "newsroom",
        moderationStatus: "draft",
        sourceType: "original_reporting",
        sourceDetails: {
          reporterName: actor.profile.fullName,
          reportingLocation: tip.approx_landmark ?? "",
          reportingNotes: `Converted from newsroom tip submission (${tip.id}). Desk follow-up & independent verification pending.`,
        },
        approxLandmark: tip.approx_landmark ?? "",
      });

      const tipUpdatePayload: Record<string, unknown> = {
        status: "accepted",
        converted_post_id: created.post.id,
        reviewed_by: actor.profile.id,
        reviewed_at: new Date().toISOString(),
        ...(typeof body.reviewNotes === "string"
          ? { review_notes: sanitizeText(body.reviewNotes, 1000) }
          : {}),
      };

      let { data: updatedTip, error: updateTipErr } = await supabase
        .from("news_tips")
        .update(tipUpdatePayload)
        .eq("id", tipId)
        .select("id")
        .maybeSingle();
      if (isMissingColumnError(updateTipErr)) {
        ({ data: updatedTip, error: updateTipErr } = await supabase
          .from("news_tips")
          .update({ status: "accepted" })
          .eq("id", tipId)
          .select("id")
          .maybeSingle());
      }
      if (updateTipErr) {
        return serviceUnavailableResponse("news_tips.convert.update_tip", updateTipErr);
      }
      if (!updatedTip) {
        return NextResponse.json({ error: "News tip not found." }, { status: 404 });
      }

      return NextResponse.json({
        tipId,
        postId: created.post.id,
        status: "accepted",
      });
    }

    const nextStatus = sanitizeText(body.status, 30);
    const updates: Record<string, unknown> = {
      reviewed_by: actor.profile.id,
      reviewed_at: new Date().toISOString(),
    };
    if (["new", "under_review", "accepted", "rejected"].includes(nextStatus)) {
      updates.status = nextStatus;
    }
    if (typeof body.assignedTo === "string") {
      if (body.assignedTo.trim()) {
        const { data: assignee, error: assigneeError } = await supabase
          .from("profiles")
          .select("id, role, is_suspended")
          .eq("id", body.assignedTo.trim())
          .maybeSingle();
        if (assigneeError) {
          return serviceUnavailableResponse("news_tips.assignee.lookup", assigneeError);
        }
        if (!assignee || assignee.role === "citizen" || assignee.is_suspended) {
          return NextResponse.json(
            { error: "Assigned reporter must be an active newsroom staff member." },
            { status: 400 }
          );
        }
        updates.assigned_to = assignee.id;
      } else {
        updates.assigned_to = null;
      }
    }
    if (typeof body.reviewNotes === "string") {
      updates.review_notes = sanitizeText(body.reviewNotes, 1000);
    }

    let { data: updatedTip, error: patchError } = await supabase
      .from("news_tips")
      .update(updates)
      .eq("id", tipId)
      .select("id")
      .maybeSingle();
    if (isMissingColumnError(patchError)) {
      const legacyUpdates = updates.status ? { status: updates.status } : null;
      if (!legacyUpdates) {
        return NextResponse.json(
          {
            error:
              "Apply migration 20261201120000_studio_workflow_and_modules.sql to assign or annotate news tips.",
          },
          { status: 503 }
        );
      }
      ({ data: updatedTip, error: patchError } = await supabase
        .from("news_tips")
        .update(legacyUpdates)
        .eq("id", tipId)
        .select("id")
        .maybeSingle());
    }
    if (patchError) {
      return serviceUnavailableResponse("news_tips.patch", patchError);
    }
    if (!updatedTip) {
      return NextResponse.json({ error: "News tip not found." }, { status: 404 });
    }

    return NextResponse.json({ updated: true, tipId });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("news_tips.patch.exception", error);
  }
}
