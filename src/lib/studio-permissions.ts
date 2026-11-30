import type { UserProfile, UserRole } from "@/types/pethri";

export type StudioCapability =
  | "create"
  | "edit_own"
  | "edit_all"
  | "verify_source"
  | "publish"
  | "manage_staff"
  | "moderate"
  | "manage_events"
  | "manage_broadcast"
  | "review_tips"
  | "breaking"
  | "upload_media"
  | "view_analytics"
  | "view_audit"
  | "manage_settings";

export interface StaffPermissionSet {
  canPublishArticles: boolean;
  canUploadOfficialMedia: boolean;
  canStartBroadcasts: boolean;
  canPublishBreaking: boolean;
  canModerateComments: boolean;
  canManageEvents: boolean;
  canReviewTips: boolean;
  canVerifySources?: boolean;
  canEditAllArticles?: boolean;
}

export interface StudioActorContext {
  role: UserRole;
  isSuspended?: boolean;
  permissions?: Partial<StaffPermissionSet> & {
    publish?: boolean;
    media?: boolean;
    live?: boolean;
    breaking?: boolean;
    moderate_comments?: boolean;
    events?: boolean;
    tip_review?: boolean;
    verify_source?: boolean;
    edit_all?: boolean;
  };
}

export function isStaffRole(role: UserRole): boolean {
  return role !== "citizen";
}

export function getStudioRoleTitle(
  role: UserRole
): "Website Manager" | "Editor" | "Reporter" | "Public Member" {
  if (role === "admin") return "Website Manager";
  if (role === "editor") return "Editor";
  if (role === "journalist" || role === "correspondent") return "Reporter";
  return "Public Member";
}

export function hasStudioCapability(
  actor: StudioActorContext | null | undefined,
  capability: StudioCapability
): boolean {
  if (!actor || actor.isSuspended || actor.role === "citizen") {
    return false;
  }

  if (actor.role === "admin") {
    return true;
  }

  const perms = actor.permissions ?? {};
  const isEditor = actor.role === "editor";

  switch (capability) {
    case "create":
    case "edit_own":
      return true;
    case "edit_all":
      return (
        isEditor ||
        Boolean(perms.canEditAllArticles) ||
        Boolean(perms.edit_all)
      );
    case "verify_source":
      return (
        isEditor ||
        Boolean(perms.canVerifySources) ||
        Boolean(perms.verify_source)
      );
    case "publish":
      return (
        isEditor ||
        Boolean(perms.canPublishArticles) ||
        Boolean(perms.publish)
      );
    case "manage_staff":
      return false;
    case "moderate":
      return (
        isEditor ||
        Boolean(perms.canModerateComments) ||
        Boolean(perms.moderate_comments)
      );
    case "manage_events":
      return (
        isEditor ||
        Boolean(perms.canManageEvents) ||
        Boolean(perms.events)
      );
    case "manage_broadcast":
      return (
        isEditor ||
        Boolean(perms.canStartBroadcasts) ||
        Boolean(perms.live)
      );
    case "review_tips":
      return (
        isEditor ||
        Boolean(perms.canReviewTips) ||
        Boolean(perms.tip_review)
      );
    case "breaking":
      return (
        isEditor ||
        Boolean(perms.canPublishBreaking) ||
        Boolean(perms.breaking)
      );
    case "upload_media":
      return (
        isEditor ||
        Boolean(perms.canUploadOfficialMedia) ||
        Boolean(perms.media)
      );
    case "view_analytics":
    case "view_audit":
      return (
        isEditor ||
        Boolean(perms.publish) ||
        Boolean(perms.canPublishArticles) ||
        Boolean(perms.verify_source) ||
        Boolean(perms.canVerifySources)
      );
    case "manage_settings":
      return false;
    default:
      return false;
  }
}

export function canUserEditPost(
  actor: Pick<UserProfile, "id" | "role" | "isSuspended"> & {
    permissions?: StudioActorContext["permissions"];
  },
  postAuthorId: string
): boolean {
  if (actor.isSuspended || actor.role === "citizen") return false;
  if (actor.id === postAuthorId) return true;
  return hasStudioCapability(
    {
      role: actor.role,
      isSuspended: actor.isSuspended,
      permissions: actor.permissions,
    },
    "edit_all"
  );
}
