import type { UserRole } from "@/types/pethri";

export interface ActorPermissions {
  publish: boolean;
  media: boolean;
  live: boolean;
  breaking: boolean;
  moderate_comments: boolean;
  events: boolean;
  tip_review: boolean;
  verify_source: boolean;
  edit_all: boolean;
}

const NO_PERMISSIONS: ActorPermissions = {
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

export function getActorPermissions(
  role: UserRole,
  isSuspended: boolean,
  reporterPermissions: ActorPermissions
): ActorPermissions {
  if (isSuspended || role === "citizen") {
    return { ...NO_PERMISSIONS };
  }
  if (role === "admin" || role === "editor") {
    return {
      publish: true,
      media: true,
      live: true,
      breaking: true,
      moderate_comments: true,
      events: true,
      tip_review: true,
      verify_source: true,
      edit_all: true,
    };
  }
  return reporterPermissions;
}
