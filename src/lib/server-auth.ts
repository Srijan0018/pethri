import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { isDemoModeEnabled, isProductionEnvironment } from "@/lib/server-config";
import {
  getProfileById,
  hasReporterPermission,
  registerSupabaseActorProfile,
} from "@/lib/store";
import {
  getActorPermissions,
  type ActorPermissions,
} from "@/lib/actor-permissions";
import { isMissingColumnError } from "@/lib/repositories/validation";
import type { UserProfile, UserRole } from "@/types/pethri";

export const DEMO_SESSION_COOKIE = "pethri_demo_uid";

export type EditorialPermission =
  | "publish"
  | "media"
  | "live"
  | "breaking"
  | "moderate_comments"
  | "events"
  | "tip_review"
  | "verify_source"
  | "edit_all";

export interface ResolvedActor {
  profile: UserProfile;
  authSource: "supabase" | "demo";
  permissions: ActorPermissions;
}

type ActorResolutionFailureCode =
  | "auth_service_unavailable"
  | "profile_query_failed"
  | "profile_missing"
  | "profile_role_invalid"
  | "permission_query_failed";

class ActorResolutionFailure extends Error {
  constructor(
    readonly reason: ActorResolutionFailureCode,
    readonly diagnosticCode?: string
  ) {
    super(reason);
  }

  get status() {
    return this.reason === "profile_missing" ||
      this.reason === "profile_role_invalid"
      ? 409
      : 503;
  }
}

function getDiagnosticCode(error: unknown): string {
  if (!error || typeof error !== "object") return "unknown";
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("status" in error && typeof error.status === "number") {
    return String(error.status);
  }
  return "unknown";
}

export async function resolveRequestActorForApi(
  req: NextRequest
): Promise<
  | { actor: ResolvedActor | null; response: null }
  | { actor: null; response: NextResponse }
> {
  try {
    return { actor: await resolveRequestActor(req), response: null };
  } catch (error) {
    if (!(error instanceof ActorResolutionFailure)) throw error;

    const requestId = randomUUID();
    console.error("Request actor resolution failed", {
      requestId,
      reason: error.reason,
      code: error.diagnosticCode ?? "unknown",
    });
    return {
      actor: null,
      response: NextResponse.json(
        {
          error: "Account access could not be verified.",
          requestId,
        },
        { status: error.status }
      ),
    };
  }
}

function noPermissions(): ActorPermissions {
  return {
    publish: false,
    media: false,
    live: false,
    breaking: false,
    moderate_comments: false,
    events: false,
    tip_review: false,
    verify_source: false,
    edit_all: false,
  };
}

export function hasActorPermission(
  actor: ResolvedActor,
  permission: EditorialPermission
): boolean {
  if (actor.profile.isSuspended) return false;
  if (actor.profile.role === "admin" || actor.profile.role === "editor") {
    return true;
  }
  return actor.permissions[permission];
}

/**
 * Resolves identity and grants from a server-verified Supabase session. Demo
 * identities are accepted only in the explicitly enabled development sandbox.
 */
export async function resolveRequestActor(
  req: NextRequest
): Promise<ResolvedActor | null> {
  if (isProductionEnvironment() && !isServerSupabaseConfigured()) {
    throw new ActorResolutionFailure("auth_service_unavailable");
  }

  const hasSupabaseCookie = req.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (isServerSupabaseConfigured() && hasSupabaseCookie) {
    let supabase;
    try {
      supabase = await createSupabaseServerClient();
    } catch (error) {
      throw new ActorResolutionFailure(
        "auth_service_unavailable",
        getDiagnosticCode(error)
      );
    }
    if (!supabase) {
      throw new ActorResolutionFailure("auth_service_unavailable");
    }

    let authResult;
    try {
      authResult = await supabase.auth.getUser();
    } catch (error) {
      throw new ActorResolutionFailure(
        "auth_service_unavailable",
        getDiagnosticCode(error)
      );
    }
    const {
      data: { user },
      error: authError,
    } = authResult;

    if (authError) {
      if (authError.status === 401) return null;
      throw new ActorResolutionFailure(
        "auth_service_unavailable",
        authError.code ?? String(authError.status ?? "unknown")
      );
    }
    if (!user) return null;

    let profileResult;
    try {
      profileResult = await supabase
        .from("profiles")
        .select("id,username,full_name,role,is_verified_reporter,is_suspended")
        .eq("id", user.id)
        .maybeSingle();
    } catch (error) {
      throw new ActorResolutionFailure(
        "profile_query_failed",
        getDiagnosticCode(error)
      );
    }
    const { data: dbProf, error: profileError } = profileResult;
    if (profileError) {
      throw new ActorResolutionFailure(
        "profile_query_failed",
        profileError.code ?? "unknown"
      );
    }
    if (!dbProf) throw new ActorResolutionFailure("profile_missing");

    const validRoles: UserRole[] = [
      "citizen",
      "correspondent",
      "journalist",
      "editor",
      "admin",
    ];
    if (!validRoles.includes(dbProf.role as UserRole)) {
      throw new ActorResolutionFailure("profile_role_invalid");
    }
    const role = dbProf.role as UserRole;
    const isSuspended = Boolean(dbProf.is_suspended);
    const permissions = noPermissions();
    const fullName =
      dbProf.full_name ||
      (user.user_metadata?.full_name as string | undefined)?.trim() ||
      user.email?.split("@")[0] ||
      "Pethri Member";
    const username =
      dbProf.username ||
      (user.user_metadata?.username as string | undefined)?.trim() ||
      (user.email?.split("@")[0] ?? "member")
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "_");

    if (!isSuspended && (role === "correspondent" || role === "journalist")) {
      type PermissionRow = {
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
      let grants: PermissionRow | null = null;
      let grantsError: { code?: string; message?: string } | null = null;
      try {
        const res = await supabase
          .from("reporter_permissions")
          .select(
            "can_publish_articles,can_upload_official_media,can_start_broadcasts,can_publish_breaking,can_moderate_comments,can_manage_events,can_review_tips,can_verify_sources,can_edit_all_articles"
          )
          .eq("profile_id", user.id)
          .maybeSingle();
        grants = res.data as PermissionRow | null;
        grantsError = res.error;
        if (isMissingColumnError(grantsError)) {
          const legacyRes = await supabase
            .from("reporter_permissions")
            .select(
              "can_publish_articles,can_upload_official_media,can_start_broadcasts,can_publish_breaking,can_moderate_comments,can_manage_events,can_review_tips"
            )
            .eq("profile_id", user.id)
            .maybeSingle();
          grants = legacyRes.data as PermissionRow | null;
          grantsError = legacyRes.error;
        }
      } catch (error) {
        throw new ActorResolutionFailure(
          "permission_query_failed",
          getDiagnosticCode(error)
        );
      }
      if (grantsError) {
        throw new ActorResolutionFailure(
          "permission_query_failed",
          grantsError.code ?? "unknown"
        );
      }
      if (grants) {
        permissions.publish = Boolean(grants.can_publish_articles);
        permissions.media = Boolean(grants.can_upload_official_media);
        permissions.live = Boolean(grants.can_start_broadcasts);
        permissions.breaking = Boolean(grants.can_publish_breaking);
        permissions.moderate_comments = Boolean(
          grants.can_moderate_comments
        );
        permissions.events = Boolean(grants.can_manage_events);
        permissions.tip_review = Boolean(grants.can_review_tips);
        permissions.verify_source = Boolean(grants.can_verify_sources);
        permissions.edit_all = Boolean(grants.can_edit_all_articles);
      }
    }

    const profile = registerSupabaseActorProfile({
      id: user.id,
      username,
      fullName,
      role,
      isVerifiedReporter: Boolean(dbProf.is_verified_reporter),
      isSuspended,
    });
    return {
      profile,
      authSource: "supabase",
      permissions: getActorPermissions(role, isSuspended, permissions),
    };
  }
  if (hasSupabaseCookie) {
    throw new ActorResolutionFailure("auth_service_unavailable");
  }

  // Only permit demo sessions when DEMO_MODE is explicitly enabled
  if (isDemoModeEnabled() && !isProductionEnvironment()) {
    const demoUid = req.cookies.get(DEMO_SESSION_COOKIE)?.value;
    if (demoUid) {
      const profile = getProfileById(demoUid);
      if (profile) {
        // Safety: in production environments, demo identities are strictly citizens
        if (isProductionEnvironment() && profile.role !== "citizen") {
          return {
            profile: {
              ...profile,
              role: "citizen",
              isVerifiedReporter: false,
            },
            authSource: "demo",
            permissions: noPermissions(),
          };
        }
        const permissions = noPermissions();
        if (profile.role === "editor" || profile.role === "admin") {
          Object.keys(permissions).forEach((key) => {
            permissions[key as EditorialPermission] = true;
          });
        } else {
          permissions.publish = hasReporterPermission(profile.id, "publish");
          permissions.media = hasReporterPermission(profile.id, "media");
          permissions.live = hasReporterPermission(profile.id, "live");
        }
        return { profile, authSource: "demo", permissions };
      }
    }
  }

  return null;
}
