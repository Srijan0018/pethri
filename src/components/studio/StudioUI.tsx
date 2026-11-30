"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Globe,
  Info,
  Landmark,
  Newspaper,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { getPublishingBlockReason, normalizeEditorialSourceType } from "@/lib/editorial-verification";
import { cn } from "@/lib/utils";
import type { PostItem } from "@/types/pethri";

export function StudioStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const styles: Record<string, { label: string; cls: string }> = {
    draft: {
      label: "Draft",
      cls: "bg-[#EFECE4] text-[#454742] border-[#DBD7CC]",
    },
    pending: {
      label: "Pending Review",
      cls: "bg-[#EEF4FF] text-[#1D54B5] border-[#C9DDFF]",
    },
    approved: {
      label: "Published",
      cls: "bg-[#EAF2EE] text-[#1B5E43] border-[#C3DED0]",
    },
    rejected: {
      label: "Rejected",
      cls: "bg-[#FBEFEB] text-[#B65E43] border-[#EDC8BC]",
    },
    flagged: {
      label: "Flagged",
      cls: "bg-[#FEF6E6] text-[#9A6012] border-[#F2DCAB]",
    },
    archived: {
      label: "Archived",
      cls: "bg-[#EAEAE6] text-[#5E605A] border-[#D4D4CE]",
    },
    new: {
      label: "New Tip",
      cls: "bg-[#EEF4FF] text-[#1D54B5] border-[#C9DDFF]",
    },
    under_review: {
      label: "Under Review",
      cls: "bg-[#FEF6E6] text-[#9A6012] border-[#F2DCAB]",
    },
    accepted: {
      label: "Accepted",
      cls: "bg-[#EAF2EE] text-[#1B5E43] border-[#C3DED0]",
    },
    published: {
      label: "Published",
      cls: "bg-[#EAF2EE] text-[#1B5E43] border-[#C3DED0]",
    },
    cancelled: {
      label: "Cancelled",
      cls: "bg-[#FBEFEB] text-[#B65E43] border-[#EDC8BC]",
    },
    verified: {
      label: "Verified",
      cls: "bg-[#EAF2EE] text-[#1B5E43] border-[#C3DED0]",
    },
    forwarded: {
      label: "Forwarded",
      cls: "bg-[#EEF4FF] text-[#1D54B5] border-[#C9DDFF]",
    },
    in_progress: {
      label: "In Progress",
      cls: "bg-[#FEF6E6] text-[#9A6012] border-[#F2DCAB]",
    },
    resolved: {
      label: "Resolved",
      cls: "bg-[#EAF2EE] text-[#1B5E43] border-[#C3DED0]",
    },
    submitted: {
      label: "Submitted",
      cls: "bg-[#EFECE4] text-[#454742] border-[#DBD7CC]",
    },
  };

  const match = styles[status] ?? {
    label: status.replaceAll("_", " "),
    cls: "bg-[#EFECE4] text-[#454742] border-[#DBD7CC]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide capitalize",
        match.cls,
        className
      )}
    >
      {match.label}
    </span>
  );
}

export function StudioSourceTypeBadge({
  sourceType,
  editorialClassification,
}: {
  sourceType?: string | null;
  editorialClassification?: string | null;
}) {
  const normalized = normalizeEditorialSourceType(
    sourceType,
    editorialClassification
  );
  if (normalized === "original_reporting") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#C3DED0] bg-[#EAF2EE] px-2.5 py-0.5 text-[11px] font-medium text-[#1B5E43]">
        <Newspaper className="h-3 w-3" />
        Original Pethri Reporting
      </span>
    );
  }
  if (normalized === "official_source") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#C9DDFF] bg-[#EEF4FF] px-2.5 py-0.5 text-[11px] font-medium text-[#1D54B5]">
        <Landmark className="h-3 w-3" />
        Official Source
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#DBD7CC] bg-[#F8F7F4] px-2.5 py-0.5 text-[11px] font-medium text-[#454742]">
      <Globe className="h-3 w-3" />
      External Article
    </span>
  );
}

export function StudioVerificationBadge({ post }: { post: Pick<PostItem, "verifiedAt" | "verifiedBy" | "needsUrlVerification" | "editorialClassification" | "contentOrigin"> }) {
  const isVerified =
    Boolean(post.verifiedAt) &&
    !post.needsUrlVerification &&
    post.editorialClassification === "REAL";

  if (post.contentOrigin === "sample") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#DBD7CC] bg-[#EFECE4] px-2.5 py-0.5 text-[11px] font-medium text-[#5E605A]">
        Sample Item
      </span>
    );
  }

  return isVerified ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#C3DED0] bg-[#EAF2EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B5E43]">
      <CheckCircle2 className="h-3 w-3" />
      Source Verified
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#F2DCAB] bg-[#FEF6E6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9A6012]">
      <AlertTriangle className="h-3 w-3" />
      Unverified
    </span>
  );
}

export function WorkflowTimeline({
  post,
  compact = false,
}: {
  post: Partial<PostItem>;
  compact?: boolean;
}) {
  const isDraftSaved = Boolean(post.id);
  const isInReview =
    post.moderationStatus === "pending" ||
    Boolean(post.verifiedAt) ||
    post.moderationStatus === "approved";
  const isVerified =
    Boolean(post.verifiedAt && post.verifiedBy) &&
    !post.needsUrlVerification &&
    post.editorialClassification === "REAL";
  const isPublished = post.moderationStatus === "approved";
  const isRejected = post.moderationStatus === "rejected";
  const isArchived = post.moderationStatus === "archived";

  const blockReason = post.id
    ? getPublishingBlockReason({
        editorialClassification: post.editorialClassification,
        sourceType: post.sourceType,
        sourceDetails: post.sourceDetails,
        needsUrlVerification: post.needsUrlVerification,
        sourceUrl: post.sourceUrl,
        sourceEvidenceNote: post.sourceEvidenceNote,
        verifiedBy: post.verifiedBy,
        verifiedAt: post.verifiedAt,
      })
    : "Save the article as a draft first before verification and publishing.";

  const steps = [
    {
      key: "draft",
      label: "1. Draft Created",
      done: isDraftSaved,
      icon: Clock,
    },
    {
      key: "review",
      label: "2. Submitted for Review",
      done: isInReview,
      icon: Info,
    },
    {
      key: "verified",
      label: "3. Stage 1 Source Verified",
      done: isVerified,
      icon: FileCheck2,
    },
    {
      key: "published",
      label: "4. Stage 2 Published Live",
      done: isPublished,
      icon: Sparkles,
    },
  ];

  return (
    <div className="rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#5E605A]">
          Two-Stage Editorial Workflow
        </span>
        {isRejected ? (
          <StudioStatusBadge status="rejected" />
        ) : isArchived ? (
          <StudioStatusBadge status="archived" />
        ) : null}
      </div>

      <div
        className={cn(
          "grid gap-2",
          compact ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-1 sm:grid-cols-4"
        )}
      >
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.key}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs",
                step.done
                  ? "border-[#C3DED0] bg-[#EAF2EE] text-[#1B5E43] font-semibold"
                  : "border-[#E5E3DC] bg-white text-[#5E605A]"
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{step.label}</span>
            </div>
          );
        })}
      </div>

      {!isPublished && blockReason ? (
        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#F2DCAB] bg-[#FEF6E6] px-3 py-2 text-xs text-[#7D4B0A]">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong className="font-semibold">Publish Gate:</strong> {blockReason}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function StudioPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-[#E5E3DC] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1B5E43] mb-1">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-editorial text-3xl sm:text-4xl font-normal tracking-tight text-[#181917]">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-[#5E605A]">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function StudioEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8D5CA] bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#F8F7F4] text-[#5E605A] border border-[#E5E3DC]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-[#181917]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#5E605A]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E5E3DC] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold text-[#181917]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg p-1 text-[#5E605A] hover:bg-[#F8F7F4]"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[#5E605A]">
          {description}
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-[#E5E3DC] bg-white px-4 py-2 text-sm font-medium text-[#181917] hover:bg-[#F8F7F4]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={busy}
            className={cn(
              "rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-50",
              tone === "danger"
                ? "bg-[#B65E43] hover:bg-[#9D4E36]"
                : "bg-[#1B5E43] hover:bg-[#144733]"
            )}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
