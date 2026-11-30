"use client";

import { useCallback, useEffect, useState } from "react";
import { usePethri } from "@/components/PethriProvider";
import {
  getStudioRoleTitle,
  hasStudioCapability,
  type StudioActorContext,
  type StudioCapability,
} from "@/lib/studio-permissions";
import type {
  PostItem,
  StudioStaffPermissionsRecord,
} from "@/types/pethri";

export async function fetchAllStudioPosts(params?: {
  status?: string;
  sourceType?: string;
  category?: string;
  locality?: string;
  search?: string;
  sortBy?: "newest" | "oldest";
}): Promise<PostItem[]> {
  const posts: PostItem[] = [];
  const seenIds = new Set<string>();
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (posts.length < total) {
    const qs = new URLSearchParams({
      includePending: "true",
      limit: "50",
      offset: String(offset),
    });
    if (params?.status && params.status !== "all") {
      qs.set("status", params.status);
    }
    if (params?.sourceType && params.sourceType !== "all") {
      qs.set("sourceType", params.sourceType);
    }
    if (params?.category && params.category !== "all") {
      qs.set("category", params.category);
    }
    if (params?.locality && params.locality !== "all") {
      qs.set("locality", params.locality);
    }
    if (params?.search?.trim()) {
      qs.set("search", params.search.trim());
    }
    if (params?.sortBy) {
      qs.set("sortBy", params.sortBy);
    }

    const response = await fetch(`/api/posts?${qs.toString()}`, {
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error ?? "Unable to load editorial articles.");
    }

    const batch = Array.isArray(data.posts) ? (data.posts as PostItem[]) : [];
    const newPosts = batch.filter((post) => !seenIds.has(post.id));
    if (newPosts.length === 0) break;

    newPosts.forEach((post) => seenIds.add(post.id));
    posts.push(...newPosts);
    offset += batch.length;
    total =
      typeof data.total === "number" && Number.isFinite(data.total)
        ? data.total
        : posts.length;
  }

  return posts;
}

export function useStudioCapabilities() {
  const pethri = usePethri();
  const [serverPermissions, setServerPermissions] = useState<
    Record<string, boolean> | null
  >(null);
  const [staffRecord, setStaffRecord] =
    useState<StudioStaffPermissionsRecord | null>(null);

  const refreshCapabilities = useCallback(async () => {
    if (!pethri.isAuthenticated) {
      setServerPermissions(null);
      setStaffRecord(null);
      return;
    }
    try {
      const res = await fetch("/api/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.permissions && typeof data.permissions === "object") {
          setServerPermissions(data.permissions as Record<string, boolean>);
          const p = data.permissions as Record<string, boolean>;
          setStaffRecord({
            profileId: pethri.currentUser.id,
            canPublishArticles: Boolean(p.publish),
            canUploadOfficialMedia: Boolean(p.media),
            canStartBroadcasts: Boolean(p.live),
            canPublishBreaking: Boolean(p.breaking),
            canModerateComments: Boolean(p.moderate_comments),
            canManageEvents: Boolean(p.events),
            canReviewTips: Boolean(p.tip_review),
            canVerifySources: Boolean(p.verify_source),
            canEditAllArticles: Boolean(p.edit_all),
          });
        }
      }
    } catch {
      // Keep provider permissions as fallback
    }
  }, [pethri.isAuthenticated, pethri.currentUser.id]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refreshCapabilities();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshCapabilities]);

  const effectivePerms = serverPermissions ?? pethri.staffPermissions;

  const actorContext: StudioActorContext = {
    role: pethri.currentUser.role,
    isSuspended: pethri.currentUser.isSuspended,
    permissions: effectivePerms,
  };

  const can = useCallback(
    (capability: StudioCapability) =>
      pethri.isAuthenticated && hasStudioCapability(actorContext, capability),
    [
      pethri.isAuthenticated,
      actorContext.role,
      actorContext.isSuspended,
      effectivePerms,
    ]
  );

  const isStaff =
    pethri.isAuthenticated &&
    pethri.currentUser.role !== "citizen" &&
    pethri.currentUser.isSuspended !== true;

  return {
    ...pethri,
    isStaff,
    roleTitle: getStudioRoleTitle(pethri.currentUser.role),
    effectivePermissions: effectivePerms,
    staffRecord,
    can,
    refreshCapabilities,
  };
}
