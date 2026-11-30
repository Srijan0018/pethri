import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { getPostsRepository } from "@/lib/repositories/posts";
import { listReportsRepository } from "@/lib/repositories/reports";
import { isMissingColumnError, sanitizeText } from "@/lib/repositories/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  addPostCorrection,
  getReporterPermissionsMap,
  listEditorialGovernanceLogs,
  listProfiles,
  listReports,
  resolveContentReport,
  reviewRuntimePost,
  setReporterPermission,
  updateProfileGovernance,
} from "@/lib/store";

type PermissionRow = {
  profile_id: string;
  can_publish_articles?: boolean | null;
  can_upload_official_media?: boolean | null;
  can_start_broadcasts?: boolean | null;
  can_publish_breaking?: boolean | null;
  can_moderate_comments?: boolean | null;
  can_manage_events?: boolean | null;
  can_review_tips?: boolean | null;
  can_verify_sources?: boolean | null;
  can_edit_all_articles?: boolean | null;
};

function mapPermissionsMap(rows: PermissionRow[] | null | undefined) {
  return Object.fromEntries(
    (rows ?? []).map((permission) => [
      permission.profile_id,
      {
        profileId: permission.profile_id,
        canPublishArticles: Boolean(permission.can_publish_articles),
        canUploadOfficialMedia: Boolean(permission.can_upload_official_media),
        canStartBroadcasts: Boolean(permission.can_start_broadcasts),
        canPublishBreaking: Boolean(permission.can_publish_breaking),
        canModerateComments: Boolean(permission.can_moderate_comments),
        canManageEvents: Boolean(permission.can_manage_events),
        canReviewTips: Boolean(permission.can_review_tips),
        canVerifySources: Boolean(permission.can_verify_sources),
        canEditAllArticles: Boolean(permission.can_edit_all_articles),
      },
    ])
  );
}

export async function GET(req: NextRequest) {
  const resolution = await resolveRequestActorForApi(req);
  if (resolution.response) return resolution.response;
  const actor = resolution.actor;
  const isStaff = Boolean(
    actor &&
      !actor.profile.isSuspended &&
      actor.profile.role !== "citizen"
  );

  if (!isStaff || !actor) {
    return NextResponse.json(
      { error: "Unauthorized: accredited editorial staff access required." },
      { status: actor ? 403 : 401 }
    );
  }

  if (isServerSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Editorial data unavailable." }, { status: 503 });
    }
    let reportsResult;
    try {
      reportsResult = await listReportsRepository();
    } catch (error) {
      return serviceUnavailableResponse("editorial.content_reports.read", error);
    }

    const [profileResult, initialPermissionResult, moderationResult] =
      await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(200),
        supabase
          .from("reporter_permissions")
          .select(
            "profile_id, can_publish_articles, can_upload_official_media, can_start_broadcasts, can_publish_breaking, can_moderate_comments, can_manage_events, can_review_tips, can_verify_sources, can_edit_all_articles"
          ),
        supabase
          .from("moderation_logs")
          .select(
            "id, target_type, target_id, action, previous_status, new_status, notes, moderator_id, moderator_role, source_url, evidence_note, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(200),
      ]);

    let permissionData = initialPermissionResult.data as PermissionRow[] | null;
    let permissionError = initialPermissionResult.error;
    if (isMissingColumnError(permissionError)) {
      const legacyPerm = await supabase
        .from("reporter_permissions")
        .select(
          "profile_id, can_publish_articles, can_upload_official_media, can_start_broadcasts, can_publish_breaking, can_moderate_comments, can_manage_events, can_review_tips"
        );
      permissionData = legacyPerm.data as PermissionRow[] | null;
      permissionError = legacyPerm.error;
    }

    if (profileResult.error) {
      return serviceUnavailableResponse("editorial.profiles.read", profileResult.error);
    }
    if (permissionError) {
      return serviceUnavailableResponse("editorial.permissions.read", permissionError);
    }
    if (moderationResult.error) {
      return serviceUnavailableResponse("editorial.audit.read", moderationResult.error);
    }

    let auditLogs: Array<{
      id: string;
      actorId: string | null;
      actorRole: string | null;
      action: string;
      entityTable: string | null;
      entityId: string | null;
      summary: string;
      metadata: Record<string, unknown> | null;
      createdAt: string;
    }> = [];

    if (
      actor.profile.role === "admin" ||
      actor.profile.role === "editor" ||
      hasActorPermission(actor, "publish") ||
      hasActorPermission(actor, "verify_source")
    ) {
      const auditResult = await supabase
        .from("audit_logs")
        .select(
          "id, actor_id, actor_role, action, entity_table, entity_id, summary, metadata, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(150);

      if (auditResult.error) {
        return serviceUnavailableResponse("editorial.audit.read", auditResult.error);
      }
      auditLogs = (auditResult.data ?? []).map((entry) => ({
        id: entry.id,
        actorId: entry.actor_id,
        actorRole: entry.actor_role,
        action: entry.action,
        entityTable: entry.entity_table,
        entityId: entry.entity_id,
        summary: entry.summary ?? "",
        metadata: (entry.metadata as Record<string, unknown> | null) ?? null,
        createdAt: entry.created_at,
      }));
    }

    const localityIds = [
      ...new Set(
        (profileResult.data ?? []).flatMap((profile) =>
          profile.home_locality_id ? [profile.home_locality_id] : []
        )
      ),
    ];
    const { data: localities, error: localityError } = localityIds.length
      ? await supabase
          .from("localities")
          .select("id, name")
          .in("id", localityIds)
      : { data: [], error: null };
    if (localityError) {
      return serviceUnavailableResponse("editorial.localities.read", localityError);
    }
    const localityNames = new Map(
      (localities ?? []).map((locality) => [locality.id, locality.name])
    );

    const reporterPermissions = mapPermissionsMap(permissionData);
    const governanceLogs = listEditorialGovernanceLogs();

    return NextResponse.json({
      reports: reportsResult.reports,
      profiles: (profileResult.data ?? []).map((profile) => ({
        id: profile.id,
        username: profile.username,
        fullName: profile.full_name,
        avatarUrl: profile.avatar_url ?? "/images/photos/pethri-town.jpg",
        bio: profile.bio ?? "",
        role: profile.role,
        homeLocalityId: profile.home_locality_id ?? "",
        homeLocalityName: profile.home_locality_id
          ? localityNames.get(profile.home_locality_id) ?? ""
          : "",
        isVerifiedReporter: profile.is_verified_reporter,
        isSuspended: profile.is_suspended,
        joinedAt: profile.created_at,
        contributionsCount: 0,
        followersCount: profile.followers_count,
      })),
      reporterPermissions,
      articleRevisions: governanceLogs.articleRevisions,
      permissionHistory: governanceLogs.permissionHistory,
      auditLogs,
      moderationLogs: (moderationResult.data ?? []).map((entry) => ({
        id: entry.id,
        targetType: entry.target_type,
        targetId: entry.target_id,
        action: entry.action,
        previousStatus: entry.previous_status,
        newStatus: entry.new_status,
        notes: entry.notes,
        moderatorId: entry.moderator_id,
        moderatorRole: entry.moderator_role,
        sourceUrl: entry.source_url,
        evidenceNote: entry.evidence_note,
        createdAt: entry.created_at,
      })),
    });
  }
  const governanceLogs = listEditorialGovernanceLogs();
  return NextResponse.json({
    reports: listReports(),
    profiles: listProfiles(),
    reporterPermissions: getReporterPermissionsMap(),
    articleRevisions: governanceLogs.articleRevisions,
    moderationLogs: governanceLogs.moderationLogs,
    permissionHistory: governanceLogs.permissionHistory,
    auditLogs: [],
  });
}

export async function PATCH(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`editorial-patch:${ip}`, 30, 60);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to perform editorial actions." },
        { status: 401 }
      );
    }

    const actorId = actor.profile.id;
    if (actor.profile.role === "citizen" || actor.profile.isSuspended) {
      return NextResponse.json(
        {
          error:
            "Forbidden: editorial desk operations require accredited staff authorization.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();

    if (body.type === "post_review") {
      if (!hasActorPermission(actor, "tip_review") && !hasActorPermission(actor, "verify_source")) {
        return NextResponse.json({ error: "Editorial review permission required." }, { status: 403 });
      }
      if (body.moderationStatus === "approved") {
        return NextResponse.json(
          { error: "Review Queue cannot publish directly. Use Verify Source, then Approve & Publish." },
          { status: 400 }
        );
      }
      if (body.moderationStatus !== "rejected") {
        return NextResponse.json(
          { error: "Review Queue supports rejection only; publication is a separate action." },
          { status: 400 }
        );
      }
      if (isServerSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json({ error: "Editorial service unavailable." }, { status: 503 });
        }
        const { error: updateError } = await supabase
          .from("posts")
          .update({
            moderation_status: body.moderationStatus,
            ...(body.moderationNotes !== undefined
              ? { moderation_notes: sanitizeText(body.moderationNotes, 1000) }
              : {}),
            reviewed_by: actorId,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", body.postId);
        if (updateError) {
          return serviceUnavailableResponse("editorial.post_review.update", updateError);
        }
        const refreshed = await getPostsRepository({
          postId: body.postId,
          includePending: true,
          viewerId: actorId,
          includeEditorialMetadata: actor.authSource === "supabase",
          limit: 1,
        });
        if (!refreshed.posts[0]) {
          return NextResponse.json({ error: "Post not found" }, { status: 404 });
        }
        return NextResponse.json({ post: refreshed.posts[0] });
      }
      const updated = reviewRuntimePost(body.postId, {
        moderationStatus: body.moderationStatus,
        moderationNotes: body.moderationNotes,
        reviewerId: actorId,
      });
      if (!updated) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
      return NextResponse.json({ post: updated });
    }

    if (body.type === "post_correction") {
      if (!hasActorPermission(actor, "tip_review") && !hasActorPermission(actor, "publish")) {
        return NextResponse.json({ error: "Editorial review permission required." }, { status: 403 });
      }
      if (!body.summary?.trim()) {
        return NextResponse.json(
          { error: "Correction summary is required." },
          { status: 400 }
        );
      }
      if (isServerSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json({ error: "Editorial service unavailable." }, { status: 503 });
        }
        const { error: corrError } = await supabase
          .from("post_corrections")
          .insert({
            post_id: body.postId,
            summary: sanitizeText(String(body.summary), 1000),
            corrected_by: actorId,
          });
        if (corrError) {
          return serviceUnavailableResponse("editorial.correction.insert", corrError);
        }
        const refreshed = await getPostsRepository({
          postId: body.postId,
          includePending: true,
          viewerId: actorId,
          includeEditorialMetadata: actor.authSource === "supabase",
          limit: 1,
        });
        if (!refreshed.posts[0]) {
          return NextResponse.json({ error: "Post not found" }, { status: 404 });
        }
        return NextResponse.json({ post: refreshed.posts[0] });
      }
      const updated = addPostCorrection(body.postId, {
        summary: body.summary,
        correctedBy: actor.profile.fullName,
      });
      if (!updated) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
      return NextResponse.json({ post: updated });
    }

    if (body.type === "report_resolve") {
      if (!hasActorPermission(actor, "moderate_comments")) {
        return NextResponse.json({ error: "Moderation permission required." }, { status: 403 });
      }
      if (isServerSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json({ error: "Moderation service unavailable." }, { status: 503 });
        }
        const { data: updated, error: repError } = await supabase
          .from("content_reports")
          .update({
            status: body.status,
            resolved_by: actorId,
            resolved_at: new Date().toISOString(),
          })
          .eq("id", body.reportId)
          .select("id, post_id, reason, details, status, created_at")
          .maybeSingle();
        if (repError) {
          return serviceUnavailableResponse("editorial.report.update", repError);
        }
        if (!updated) {
          return NextResponse.json({ error: "Report not found" }, { status: 404 });
        }
        return NextResponse.json({
          report: {
            id: updated.id,
            postId: updated.post_id,
            reason: updated.reason,
            details: updated.details ?? "",
            status: updated.status,
            createdAt: updated.created_at,
          },
        });
      }
      const updated = resolveContentReport(body.reportId, body.status);
      if (!updated) {
        return NextResponse.json({ error: "Report not found" }, { status: 404 });
      }
      return NextResponse.json({ report: updated });
    }

    if (body.type === "profile_governance") {
      if (actor.profile.role !== "admin") {
        return NextResponse.json(
          { error: "Forbidden: only Website Managers can change user roles." },
          { status: 403 }
        );
      }
      if (
        typeof body.userId !== "string" ||
        !["citizen", "correspondent", "journalist", "editor", "admin"].includes(body.role) ||
        typeof body.isVerifiedReporter !== "boolean" ||
        (body.isSuspended !== undefined && typeof body.isSuspended !== "boolean")
      ) {
        return NextResponse.json(
          { error: "Valid profile ID, role, and verification state are required." },
          { status: 400 }
        );
      }
      if (body.userId === actorId && body.role !== "admin") {
        return NextResponse.json(
          { error: "You cannot remove your own Website Manager role." },
          { status: 400 }
        );
      }
      if (body.userId === actorId && body.isSuspended === true) {
        return NextResponse.json(
          { error: "You cannot suspend your own Website Manager account." },
          { status: 400 }
        );
      }
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data: targetCurrent, error: targetLookupErr } = await supabase
          .from("profiles")
          .select("id, role, is_suspended")
          .eq("id", body.userId)
          .maybeSingle();
        if (targetLookupErr) throw targetLookupErr;
        if (!targetCurrent) {
          return NextResponse.json({ error: "Profile not found." }, { status: 404 });
        }

        const removingAdminPower =
          targetCurrent.role === "admin" &&
          !targetCurrent.is_suspended &&
          (body.role !== "admin" || body.isSuspended === true);

        if (removingAdminPower) {
          const { count: activeAdminsCount, error: countErr } = await supabase
            .from("profiles")
            .select("id", { count: "exact", head: true })
            .eq("role", "admin")
            .eq("is_suspended", false);
          if (countErr) throw countErr;
          if ((activeAdminsCount ?? 0) <= 1) {
            return NextResponse.json(
              {
                error:
                  "Cannot demote or suspend the final active Website Manager account.",
              },
              { status: 409 }
            );
          }
        }

        const profileUpdates: Record<string, unknown> = {
          role: body.role,
          is_verified_reporter: body.isVerifiedReporter,
          ...(body.isSuspended !== undefined
            ? { is_suspended: body.isSuspended }
            : {}),
          ...(typeof body.homeLocalityId === "string"
            ? { home_locality_id: body.homeLocalityId.trim() || null }
            : {}),
        };

        let { data: updated, error } = await supabase
          .from("profiles")
          .update(profileUpdates)
          .eq("id", body.userId)
          .select(
            "id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at"
          )
          .maybeSingle();
        if (isMissingColumnError(error) || (error && /home_locality_id/i.test(error.message))) {
          delete profileUpdates.home_locality_id;
          ({ data: updated, error } = await supabase
            .from("profiles")
            .update(profileUpdates)
            .eq("id", body.userId)
            .select(
              "id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at"
            )
            .maybeSingle());
        }
        if (error) throw error;
        if (!updated) {
          return NextResponse.json({ error: "Profile not found." }, { status: 404 });
        }
        const { data: locality, error: localityError } = updated.home_locality_id
          ? await supabase
              .from("localities")
              .select("name")
              .eq("id", updated.home_locality_id)
              .maybeSingle()
          : { data: null, error: null };
        if (localityError) throw localityError;
        return NextResponse.json({
          profile: {
            id: updated.id,
            username: updated.username,
            fullName: updated.full_name,
            avatarUrl: updated.avatar_url ?? "/images/photos/pethri-town.jpg",
            bio: updated.bio ?? "",
            role: updated.role,
            homeLocalityId: updated.home_locality_id ?? "",
            homeLocalityName: locality?.name ?? "",
            isVerifiedReporter: updated.is_verified_reporter,
            isSuspended: updated.is_suspended,
            joinedAt: updated.created_at,
            contributionsCount: 0,
            followersCount: updated.followers_count,
          },
        });
      }
      if (isServerSupabaseConfigured()) {
        return NextResponse.json({ error: "Profile service unavailable." }, { status: 503 });
      }
      const result = updateProfileGovernance(body.userId, {
        role: body.role,
        isVerifiedReporter: body.isVerifiedReporter,
        isSuspended: body.isSuspended,
        actorId,
      });
      if (result.error) {
        return NextResponse.json({ error: result.error }, { status: 403 });
      }
      return NextResponse.json({ profile: result.profile });
    }

    if (body.type === "reporter_permissions") {
      if (actor.profile.role !== "admin") {
        return NextResponse.json(
          {
            error:
              "Forbidden: only Website Managers can grant or revoke reporter permissions.",
          },
          { status: 403 }
        );
      }
      if (body.userId === actorId) {
        return NextResponse.json(
          { error: "Managers cannot modify their own permission record." },
          { status: 403 }
        );
      }
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data: target, error: targetError } = await supabase
          .from("profiles")
          .select("id, role")
          .eq("id", body.userId)
          .maybeSingle();
        if (targetError) throw targetError;
        if (!target) {
          return NextResponse.json({ error: "Target profile not found." }, { status: 404 });
        }
        if (target.role !== "correspondent" && target.role !== "journalist") {
          return NextResponse.json(
            { error: "Individual permissions apply only to Reporter accounts." },
            { status: 400 }
          );
        }

        const permissionFields: Record<string, string> = {
          canPublishArticles: "can_publish_articles",
          canUploadOfficialMedia: "can_upload_official_media",
          canStartBroadcasts: "can_start_broadcasts",
          canPublishBreaking: "can_publish_breaking",
          canModerateComments: "can_moderate_comments",
          canManageEvents: "can_manage_events",
          canReviewTips: "can_review_tips",
          canVerifySources: "can_verify_sources",
          canEditAllArticles: "can_edit_all_articles",
        };
        const updates: Record<string, boolean | string> = {
          profile_id: target.id,
          granted_by: actorId,
        };
        for (const [bodyKey, column] of Object.entries(permissionFields)) {
          if (body[bodyKey] !== undefined) {
            if (typeof body[bodyKey] !== "boolean") {
              return NextResponse.json(
                { error: `${bodyKey} must be a boolean.` },
                { status: 400 }
              );
            }
            updates[column] = body[bodyKey];
          }
        }
        if (Object.keys(updates).length === 2) {
          return NextResponse.json(
            { error: "At least one permission is required." },
            { status: 400 }
          );
        }

        let { error: updateError } = await supabase
          .from("reporter_permissions")
          .upsert(updates, { onConflict: "profile_id" });
        if (isMissingColumnError(updateError)) {
          const legacyUpdates = { ...updates };
          delete legacyUpdates.can_verify_sources;
          delete legacyUpdates.can_edit_all_articles;
          if (Object.keys(legacyUpdates).length === 2) {
            return NextResponse.json(
              {
                error:
                  "Apply migration 20261201120000_studio_workflow_and_modules.sql to configure source verification and edit-all reporter permissions.",
              },
              { status: 503 }
            );
          }
          ({ error: updateError } = await supabase
            .from("reporter_permissions")
            .upsert(legacyUpdates, { onConflict: "profile_id" }));
        }
        if (updateError) throw updateError;

        let listRes = await supabase
          .from("reporter_permissions")
          .select(
            "profile_id, can_publish_articles, can_upload_official_media, can_start_broadcasts, can_publish_breaking, can_moderate_comments, can_manage_events, can_review_tips, can_verify_sources, can_edit_all_articles"
          );
        if (isMissingColumnError(listRes.error)) {
          listRes = await supabase
            .from("reporter_permissions")
            .select(
              "profile_id, can_publish_articles, can_upload_official_media, can_start_broadcasts, can_publish_breaking, can_moderate_comments, can_manage_events, can_review_tips"
            ) as unknown as typeof listRes;
        }
        if (listRes.error) throw listRes.error;
        const reporterPermissions = mapPermissionsMap(
          listRes.data as PermissionRow[] | null
        );
        return NextResponse.json({
          permissions: reporterPermissions[target.id],
          reporterPermissions,
        });
      }
      if (isServerSupabaseConfigured()) {
        return NextResponse.json({ error: "Permissions service unavailable." }, { status: 503 });
      }
      const result = setReporterPermission({
        actorId,
        targetUserId: body.userId,
        canPublishArticles: body.canPublishArticles,
        canUploadOfficialMedia: body.canUploadOfficialMedia,
        canStartBroadcasts: body.canStartBroadcasts,
        canReviewTips: body.canReviewTips,
        canManageEvents: body.canManageEvents,
        canModerateComments: body.canModerateComments,
      });
      if (result.error) return NextResponse.json({ error: result.error }, { status: 403 });
      return NextResponse.json({
        permissions: result.permissions,
        reporterPermissions: getReporterPermissionsMap(),
      });
    }

    return NextResponse.json(
      { error: "Invalid editorial operation" },
      { status: 400 }
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("editorial.patch", error);
  }
}
