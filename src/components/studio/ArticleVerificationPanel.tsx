"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  getPublishingBlockReason,
  getSourceVerificationBlockReason,
  normalizeEditorialSourceType,
  type EditorialSourceDetails,
  type EditorialSourceType,
} from "@/lib/editorial-verification";
import { cn } from "@/lib/utils";
import type { PostItem } from "@/types/pethri";
import {
  ConfirmModal,
  StudioSourceTypeBadge,
  StudioStatusBadge,
  StudioVerificationBadge,
  WorkflowTimeline,
} from "./StudioUI";

export function ArticleVerificationPanel({
  post,
  canVerifySource,
  canPublish,
  canReject,
  onUpdated,
  onToast,
}: {
  post: PostItem;
  canVerifySource: boolean;
  canPublish: boolean;
  canReject?: boolean;
  onUpdated: (updated: PostItem) => void;
  onToast: (msg: string, tone?: "success" | "info" | "error") => void;
}) {
  const [sourceType, setSourceType] = useState<EditorialSourceType>(() =>
    normalizeEditorialSourceType(post.sourceType, post.editorialClassification)
  );
  const [sourceUrl, setSourceUrl] = useState(post.sourceUrl ?? "");
  const [evidenceNote, setEvidenceNote] = useState(post.sourceEvidenceNote ?? "");
  const [sourceDetails, setSourceDetails] = useState<EditorialSourceDetails>(
    () => ({
      reporterName: post.sourceDetails?.reporterName ?? post.author.fullName,
      reportingLocation:
        post.sourceDetails?.reportingLocation ?? post.localityName,
      reportingNotes: post.sourceDetails?.reportingNotes ?? "",
      fieldObservations: post.sourceDetails?.fieldObservations ?? "",
      interviewDetails: post.sourceDetails?.interviewDetails ?? "",
      evidenceReference: post.sourceDetails?.evidenceReference ?? "",
      issuingOrganisation: post.sourceDetails?.issuingOrganisation ?? "",
      referenceNumber: post.sourceDetails?.referenceNumber ?? "",
      documentDate: post.sourceDetails?.documentDate ?? "",
      pressReleaseTitle: post.sourceDetails?.pressReleaseTitle ?? "",
      documentUrl: post.sourceDetails?.documentUrl ?? "",
    })
  );
  const [confirmed, setConfirmed] = useState(false);
  const [rejectNotes, setRejectNotes] = useState(post.moderationNotes ?? "");
  const [correctionSummary, setCorrectionSummary] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  const verificationValidationError = getSourceVerificationBlockReason({
    sourceType,
    sourceDetails,
    sourceUrl: sourceUrl.trim() || null,
    sourceEvidenceNote: evidenceNote,
  });

  const publishBlockReason =
    post.contentOrigin === "sample"
      ? "Sample articles cannot be published."
      : getPublishingBlockReason({
          editorialClassification: post.editorialClassification,
          sourceType: post.sourceType ?? sourceType,
          sourceDetails: post.sourceDetails ?? sourceDetails,
          needsUrlVerification: post.needsUrlVerification,
          sourceUrl: post.sourceUrl,
          sourceEvidenceNote: post.sourceEvidenceNote,
          verifiedBy: post.verifiedBy,
          verifiedAt: post.verifiedAt,
        });

  const updateDetail = (key: keyof EditorialSourceDetails, value: string) => {
    setSourceDetails((prev) => ({ ...prev, [key]: value }));
  };

  const handleVerifySource = async () => {
    if (!confirmed) {
      onToast(
        "Confirm that you checked the primary source and key claims first.",
        "error"
      );
      return;
    }
    if (verificationValidationError) {
      onToast(verificationValidationError, "error");
      return;
    }

    setBusyAction("verify");
    try {
      const res = await fetch(`/api/posts/${post.id}/verify-source`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType,
          sourceUrl: sourceUrl.trim(),
          sourceDetails,
          evidenceNote: evidenceNote.trim(),
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Source verification failed.");
      }
      if (data.post) {
        onUpdated(data.post);
      }
      onToast("Stage 1 complete: Source verified and audit-logged.");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Source verification failed.",
        "error"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async () => {
    setBusyAction("publish");
    try {
      const res = await fetch(`/api/posts/${post.id}/publish`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to publish article.");
      }
      if (data.post) {
        onUpdated(data.post);
      }
      setPublishConfirmOpen(false);
      onToast("Stage 2 complete: Article approved and published live.");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to publish article.",
        "error"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async () => {
    if (!rejectNotes.trim()) {
      onToast("Enter rejection feedback for the author.", "error");
      return;
    }
    setBusyAction("reject");
    try {
      const res = await fetch("/api/editorial", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "post_review",
          postId: post.id,
          moderationStatus: "rejected",
          moderationNotes: rejectNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to reject submission.");
      }
      if (data.post) {
        onUpdated(data.post);
      }
      onToast("Submission marked as rejected with editorial feedback.");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to reject submission.",
        "error"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCorrection = async () => {
    if (!correctionSummary.trim()) {
      onToast("Enter the public correction summary.", "error");
      return;
    }
    setBusyAction("correction");
    try {
      const res = await fetch("/api/editorial", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "post_correction",
          postId: post.id,
          summary: correctionSummary.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Unable to add correction.");
      }
      setCorrectionSummary("");
      if (data.post) {
        onUpdated(data.post);
      }
      onToast("Correction notice appended to article record.");
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : "Unable to add correction.",
        "error"
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#E5E3DC] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E3DC] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <StudioStatusBadge status={post.moderationStatus} />
          <StudioVerificationBadge post={post} />
          <StudioSourceTypeBadge
            sourceType={post.sourceType ?? sourceType}
            editorialClassification={post.editorialClassification}
          />
        </div>
        {post.verifiedAt ? (
          <span className="font-mono text-[11px] text-[#1B5E43]">
            Verified {new Date(post.verifiedAt).toLocaleString()}
          </span>
        ) : null}
      </div>

      <WorkflowTimeline post={post} />

      {["draft", "pending"].includes(post.moderationStatus) &&
      post.contentOrigin !== "sample" ? (
        <div className="space-y-4">
          {/* Stage 1: Verify Source */}
          <div className="rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[#181917]">
                <FileCheck2 className="h-4 w-4 text-[#1B5E43]" />
                Stage 1 — Explicit Source Verification
              </h3>
              {!canVerifySource ? (
                <span className="font-mono text-[11px] text-[#B65E43]">
                  Requires Verify Source permission
                </span>
              ) : null}
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ["external_article", "External Article"],
                  ["original_reporting", "Original Pethri Reporting"],
                  ["official_source", "Official Source"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  disabled={!canVerifySource}
                  onClick={() => setSourceType(value)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-left text-xs font-semibold transition",
                    sourceType === value
                      ? "border-[#1B5E43] bg-[#EAF2EE] text-[#1B5E43]"
                      : "border-[#E5E3DC] bg-white text-[#454742] hover:bg-[#F3F1EA]"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {sourceType === "external_article" ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#181917]">
                  Direct HTTPS Source Permalink *
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={sourceUrl}
                    disabled={!canVerifySource}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://example.com/news/exact-article-permalink"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm text-[#181917] focus:border-[#1B5E43] focus:outline-none"
                  />
                  {sourceUrl.trim().startsWith("https://") ? (
                    <a
                      href={sourceUrl.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-xs font-medium text-[#181917] hover:bg-[#EFECE4]"
                    >
                      Open <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}

            {sourceType === "original_reporting" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Reporter / Correspondent Name *
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.reporterName ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) => updateDetail("reporterName", e.target.value)}
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Reporting Location / Beat
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.reportingLocation ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("reportingLocation", e.target.value)
                    }
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Field Observations & Reporting Notes *
                  </label>
                  <textarea
                    rows={2}
                    value={sourceDetails.reportingNotes ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("reportingNotes", e.target.value)
                    }
                    placeholder="On-site visit observations, local inspection details, timestamps…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Interview / Source Contacts
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.interviewDetails ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("interviewDetails", e.target.value)
                    }
                    placeholder="Roles/officials spoken with on record"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Evidence Reference / Optional URL
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.evidenceReference ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("evidenceReference", e.target.value)
                    }
                    placeholder="Photo log ID, audio note, receipt reference"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            ) : null}

            {sourceType === "official_source" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Issuing Authority / Body *
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.issuingOrganisation ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("issuingOrganisation", e.target.value)
                    }
                    placeholder="e.g., Udupi District Administration / Gram Panchayat"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Circular / Order Reference Number
                  </label>
                  <input
                    type="text"
                    value={sourceDetails.referenceNumber ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("referenceNumber", e.target.value)
                    }
                    placeholder="e.g., DC-UDU-2026/114"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Official Bulletin / Notice HTTPS URL *
                  </label>
                  <input
                    type="url"
                    value={sourceUrl}
                    disabled={!canVerifySource}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://udupi.nic.in/notice/..."
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Document Issue Date
                  </label>
                  <input
                    type="date"
                    value={sourceDetails.documentDate ?? ""}
                    disabled={!canVerifySource}
                    onChange={(e) =>
                      updateDetail("documentDate", e.target.value)
                    }
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-[#181917] mb-1">
                Editorial Verification & Evidence Note (min. 20 characters) *
              </label>
              <textarea
                rows={2}
                value={evidenceNote}
                disabled={!canVerifySource}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="Document which claims, quotes, dates, and source records you verified…"
                className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm text-[#181917] focus:border-[#1B5E43] focus:outline-none"
              />
              <p className="mt-1 font-mono text-[11px] text-[#5E605A]">
                {evidenceNote.trim().length}/20 minimum characters
              </p>
            </div>

            {canVerifySource ? (
              <>
                <label className="flex items-start gap-2 rounded-xl border border-[#E5E3DC] bg-white p-3 text-xs text-[#181917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-[#D4D4CE] accent-[#1B5E43]"
                  />
                  <span>
                    I explicitly confirm that I inspected the{" "}
                    <strong className="font-semibold">
                      {sourceType.replaceAll("_", " ")}
                    </strong>{" "}
                    source record and verified all key factual claims.
                  </span>
                </label>

                {verificationValidationError ? (
                  <p className="flex items-center gap-1.5 text-xs text-[#9A6012]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {verificationValidationError}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={
                      busyAction !== null ||
                      !confirmed ||
                      Boolean(verificationValidationError)
                    }
                    onClick={() => void handleVerifySource()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#181917] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {busyAction === "verify"
                      ? "Recording Verification…"
                      : "Verify Source (Stage 1)"}
                  </button>
                </div>
              </>
            ) : null}
          </div>

          {/* Stage 2: Approve & Publish */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E3DC] bg-white p-4">
            <div>
              <h4 className="text-sm font-semibold text-[#181917]">
                Stage 2 — Approve & Publish to Public Feed
              </h4>
              <p className="mt-0.5 text-xs text-[#5E605A]">
                {publishBlockReason
                  ? publishBlockReason
                  : "All Stage 1 source checks passed. Ready for public release."}
              </p>
            </div>
            <button
              type="button"
              disabled={
                !canPublish ||
                Boolean(publishBlockReason) ||
                busyAction !== null
              }
              onClick={() => setPublishConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B5E43] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#144733] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Approve & Publish
            </button>
          </div>
        </div>
      ) : null}

      {canReject && ["draft", "pending"].includes(post.moderationStatus) ? (
        <div className="rounded-xl border border-[#EDC8BC] bg-[#FBEFEB]/40 p-4 space-y-2.5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B65E43]">
            <ShieldAlert className="h-3.5 w-3.5" />
            Return / Reject Submission
          </h4>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={rejectNotes}
              onChange={(e) => setRejectNotes(e.target.value)}
              placeholder="Explain missing sourcing, corrections needed, or editorial rejection reason…"
              className="flex-1 rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-xs text-[#181917]"
            />
            <button
              type="button"
              disabled={busyAction !== null || !rejectNotes.trim()}
              onClick={() => void handleReject()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B65E43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9D4E36] disabled:opacity-45"
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject Article
            </button>
          </div>
        </div>
      ) : null}

      {post.moderationStatus === "approved" && canReject ? (
        <div className="rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-4 space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5E605A]">
            Attach Public Editorial Correction
          </h4>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={correctionSummary}
              onChange={(e) => setCorrectionSummary(e.target.value)}
              placeholder="Describe factual clarification or correction appended to live article…"
              className="flex-1 rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-xs text-[#181917]"
            />
            <button
              type="button"
              disabled={busyAction !== null || !correctionSummary.trim()}
              onClick={() => void handleCorrection()}
              className="rounded-xl border border-[#E5E3DC] bg-white px-4 py-2 text-xs font-semibold text-[#181917] hover:bg-[#EFECE4] disabled:opacity-45"
            >
              Log Correction
            </button>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={publishConfirmOpen}
        title="Approve & Publish Story Live?"
        description={`"${post.headline}" will become immediately visible across public feeds and locality pages under verified Pethri editorial standards.`}
        confirmLabel="Publish Now"
        busy={busyAction === "publish"}
        onConfirm={handlePublish}
        onCancel={() => setPublishConfirmOpen(false)}
      />
    </div>
  );
}
