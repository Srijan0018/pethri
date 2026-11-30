"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bold,
  Check,
  Eye,
  FileText,
  Globe,
  Heading2,
  Image as ImageIcon,
  Italic,
  Landmark,
  Link2,
  List,
  Newspaper,
  Quote,
  Save,
  Send,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  isDirectSourceArticleUrl,
  normalizeEditorialSourceType,
  type EditorialSourceDetails,
  type EditorialSourceType,
} from "@/lib/editorial-verification";
import { useStudioCapabilities } from "@/lib/studio-api";
import { canUserEditPost } from "@/lib/studio-permissions";
import { CATEGORY_META, cn } from "@/lib/utils";
import type {
  MediaAssetItem,
  PostCategory,
  PostFormat,
  PostItem,
} from "@/types/pethri";
import { ArticleVerificationPanel } from "./ArticleVerificationPanel";
import {
  ConfirmModal,
  StudioStatusBadge,
  StudioVerificationBadge,
} from "./StudioUI";

interface ComposerMediaRow {
  mediaType: "image" | "video";
  url: string;
  storagePath?: string;
  aspectRatio: "16:9" | "4:5" | "1:1" | "9:16";
  caption: string;
  attribution: string;
}

const DEFAULT_FALLBACK_MEDIA: ComposerMediaRow[] = [
  {
    mediaType: "image",
    url: "/images/photos/pethri-town.jpg",
    aspectRatio: "16:9",
    caption: "Pethri Main Road",
    attribution: "Pethri Newsroom Archive",
  },
];

export function ArticleComposer({ editPostId }: { editPostId?: string | null }) {
  const router = useRouter();
  const {
    currentUser,
    localities,
    can,
    effectivePermissions,
    showToast,
  } = useStudioCapabilities();

  const [loadingPost, setLoadingPost] = useState(Boolean(editPostId));
  const [savedPost, setSavedPost] = useState<PostItem | null>(null);
  const [dirty, setDirty] = useState(false);

  // Language view mode
  const [langTab, setLangTab] = useState<"en" | "kn" | "bilingual">("en");

  // Editorial text fields
  const [headline, setHeadline] = useState("");
  const [headlineKn, setHeadlineKn] = useState("");
  const [body, setBody] = useState("");
  const [bodyKn, setBodyKn] = useState("");

  // Metadata
  const [localityId, setLocalityId] = useState("");
  const [category, setCategory] = useState<PostCategory>("news");
  const [format, setFormat] = useState<PostFormat>("article");
  const [tagsInput, setTagsInput] = useState("");
  const [approxLandmark, setApproxLandmark] = useState("");
  const [isDeveloping, setIsDeveloping] = useState(false);
  const [isBreaking, setIsBreaking] = useState(false);
  const [publishMode, setPublishMode] = useState<"newsroom" | "sponsored">(
    "newsroom"
  );

  // 3 Source Types
  const [sourceType, setSourceType] =
    useState<EditorialSourceType>("original_reporting");
  const [sourceUrl, setSourceUrl] = useState("");
  const [publisherName, setPublisherName] = useState("");
  const [originalPublishedAt, setOriginalPublishedAt] = useState("");
  const [sourceAttribution, setSourceAttribution] = useState("");
  const [sourceDetails, setSourceDetails] = useState<EditorialSourceDetails>({
    reporterName: currentUser.fullName,
    reportingLocation: "",
    reportingNotes: "",
    fieldObservations: "",
    interviewDetails: "",
    evidenceReference: "",
    issuingOrganisation: "",
    referenceNumber: "",
    documentDate: "",
    pressReleaseTitle: "",
    documentUrl: "",
  });

  // Media gallery
  const [media, setMedia] = useState<ComposerMediaRow[]>(DEFAULT_FALLBACK_MEDIA);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<MediaAssetItem[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadAttribution, setUploadAttribution] = useState("");

  // Preview & save state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLang, setPreviewLang] = useState<"en" | "kn">("en");
  const [savingAction, setSavingAction] = useState<"draft" | "pending" | null>(
    null
  );
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<string>("");

  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultLocalityId = useMemo(
    () => localities.find((l) => l.isPrimary)?.id ?? localities[0]?.id ?? "",
    [localities]
  );

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled && !localityId && defaultLocalityId) {
        setLocalityId(defaultLocalityId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [localityId, defaultLocalityId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled && !editPostId && currentUser.fullName && !sourceDetails.reporterName) {
        setSourceDetails((prev) => ({
          ...prev,
          reporterName: currentUser.fullName,
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [editPostId, currentUser.fullName, sourceDetails.reporterName]);

  // Load existing article when editing
  useEffect(() => {
    if (!editPostId) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setLoadingPost(false);
      });
      return () => {
        cancelled = true;
      };
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLoadingPost(true);
    });
    fetch(`/api/posts/${encodeURIComponent(editPostId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Article not found.");
        return data.post as PostItem;
      })
      .then((post) => {
        if (cancelled || !post) return;
        setSavedPost(post);
        setHeadline(post.headline ?? "");
        setHeadlineKn(post.headlineKn ?? "");
        setBody(post.body ?? "");
        setBodyKn(post.bodyKn ?? "");
        if (post.headlineKn || post.bodyKn) {
          setLangTab("bilingual");
        }
        setLocalityId(post.localityId ?? defaultLocalityId);
        setCategory(post.category ?? "news");
        setFormat(post.format ?? "article");
        setTagsInput((post.tags ?? []).join(", "));
        setApproxLandmark(post.approxLandmark ?? "");
        setIsDeveloping(Boolean(post.isDeveloping));
        setIsBreaking(Boolean(post.isBreaking));
        setPublishMode(
          post.sourceKind === "sponsored" ? "sponsored" : "newsroom"
        );
        setSourceType(
          normalizeEditorialSourceType(
            post.sourceType,
            post.editorialClassification
          )
        );
        setSourceUrl(post.sourceUrl ?? "");
        setPublisherName(post.publisherName ?? "");
        setOriginalPublishedAt(
          post.originalPublishedAt
            ? post.originalPublishedAt.slice(0, 16)
            : ""
        );
        setSourceAttribution(post.sourceAttribution ?? "");
        setSourceDetails({
          reporterName:
            post.sourceDetails?.reporterName ?? post.author.fullName,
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
        });
        if (Array.isArray(post.media) && post.media.length > 0) {
          setMedia(
            post.media.map((m) => ({
              mediaType: m.mediaType,
              url: m.url,
              aspectRatio: m.aspectRatio ?? "16:9",
              caption: m.caption ?? "",
              attribution: m.attribution ?? "",
            }))
          );
        }
        setDirty(false);
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(
            err instanceof Error ? err.message : "Could not load article.",
            "error"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPost(false);
      });

    return () => {
      cancelled = true;
    };
  }, [editPostId, defaultLocalityId, showToast]);

  // Autosave new unsaved drafts locally so work isn't lost on accidental refresh
  const draftStorageKey = `pethri-studio-draft:${editPostId ?? "new"}`;

  useEffect(() => {
    if (editPostId) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(draftStorageKey);
        if (!raw) return;
        const cached = JSON.parse(raw) as Record<string, unknown>;
        if (typeof cached.headline === "string" && !headline) {
          setHeadline(cached.headline);
        }
        if (typeof cached.body === "string" && !body) {
          setBody(cached.body);
        }
        if (typeof cached.headlineKn === "string" && !headlineKn) {
          setHeadlineKn(cached.headlineKn);
        }
        if (typeof cached.bodyKn === "string" && !bodyKn) {
          setBodyKn(cached.bodyKn);
        }
        setAutosaveStatus("Restored local draft");
      } catch {
        // Ignore storage error
      }
    });
    return () => {
      cancelled = true;
    };
    // Run once for new story
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({ headline, headlineKn, body, bodyKn })
        );
        setAutosaveStatus("Saved locally at " + new Date().toLocaleTimeString());
      } catch {
        // Ignore quota errors
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, draftStorageKey, headline, headlineKn, body, bodyKn]);

  // Warn before navigating away with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const wordStats = useMemo(() => {
    const enWords = body.trim() ? body.trim().split(/\s+/).length : 0;
    const knWords = bodyKn.trim() ? bodyKn.trim().split(/\s+/).length : 0;
    const totalWords = enWords + knWords;
    const mins = Math.max(1, Math.ceil(totalWords / 200));
    return {
      enWords,
      knWords,
      chars: body.length + bodyKn.length,
      readTimeMinutes: totalWords === 0 ? 0 : mins,
    };
  }, [body, bodyKn]);

  const insertFormatting = (prefix: string, suffix = "") => {
    const el = bodyTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end);
    const updated =
      body.slice(0, start) + prefix + selected + suffix + body.slice(end);
    setBody(updated);
    setDirty(true);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + prefix.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const openLibraryPicker = async () => {
    setLibraryOpen(true);
    try {
      const res = await fetch("/api/media", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setLibraryAssets(Array.isArray(data.assets) ? data.assets : []);
      }
    } catch {
      // Ignore picker error
    }
  };

  const handleUploadMedia = async (file: File) => {
    if (!can("upload_media")) {
      showToast(
        "Your account does not have official media upload permission.",
        "error"
      );
      return;
    }
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("caption", uploadCaption || file.name);
      fd.append("attribution", uploadAttribution || currentUser.fullName);
      if (localityId) fd.append("localityId", localityId);

      const res = await fetch("/api/media/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Media upload failed.");
      }

      setMedia((prev) => [
        ...prev,
        {
          mediaType: "image",
          url: data.url,
          storagePath: data.storagePath,
          aspectRatio: "16:9",
          caption: data.label ?? uploadCaption ?? file.name,
          attribution: data.attribution ?? uploadAttribution ?? "",
        },
      ]);
      setUploadCaption("");
      setUploadAttribution("");
      setDirty(true);
      showToast("Image uploaded to editorial library and attached.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Image upload failed.",
        "error"
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const canEditLoadedPost = useMemo(() => {
    if (!savedPost) return true;
    return canUserEditPost(
      {
        id: currentUser.id,
        role: currentUser.role,
        isSuspended: currentUser.isSuspended,
        permissions: effectivePermissions,
      },
      savedPost.authorId
    );
  }, [savedPost, currentUser, effectivePermissions]);

  const isPublishedLock = savedPost?.moderationStatus === "approved";

  const handleSave = async (targetStatus: "draft" | "pending") => {
    if (!headline.trim() || !body.trim() || !localityId) {
      showToast(
        "Headline, story body, and locality are required before saving.",
        "error"
      );
      return;
    }

    setSavingAction(targetStatus);
    const parsedTags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    const contentLanguage =
      headlineKn.trim() || bodyKn.trim() ? "bilingual" : "en";

    try {
      if (!savedPost) {
        const res = await fetch("/api/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            headline: headline.trim(),
            headlineKn: headlineKn.trim() || undefined,
            body: body.trim(),
            bodyKn: bodyKn.trim() || undefined,
            localityId,
            category,
            format:
              media.length > 1 && format === "photo" ? "carousel" : format,
            tags: parsedTags,
            approxLandmark: approxLandmark.trim(),
            isDeveloping,
            isBreaking,
            publishMode,
            moderationStatus: targetStatus,
            sourceType,
            sourceDetails,
            sourceUrl: sourceUrl.trim() || undefined,
            publisherName: publisherName.trim() || undefined,
            originalPublishedAt: originalPublishedAt || undefined,
            sourceAttribution: sourceAttribution.trim() || undefined,
            contentLanguage,
            media,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to save story.");
        }
        const createdId = data?.post?.id as string | undefined;
        try {
          window.localStorage.removeItem(draftStorageKey);
        } catch {
          // Ignore
        }
        setDirty(false);
        showToast(
          targetStatus === "pending"
            ? "Story submitted to Editorial Review queue."
            : "Draft saved cleanly."
        );
        if (createdId) {
          const detailRes = await fetch(
            `/api/posts/${encodeURIComponent(createdId)}`,
            { cache: "no-store" }
          );
          if (detailRes.ok) {
            const detailData = await detailRes.json();
            if (detailData.post) setSavedPost(detailData.post);
          }
          router.replace(`/studio/create?edit=${encodeURIComponent(createdId)}`);
        }
      } else {
        const res = await fetch(
          `/api/posts/${encodeURIComponent(savedPost.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              headline: headline.trim(),
              headlineKn: headlineKn.trim(),
              body: body.trim(),
              bodyKn: bodyKn.trim(),
              localityId,
              category,
              format:
                media.length > 1 && format === "photo" ? "carousel" : format,
              tags: parsedTags,
              approxLandmark: approxLandmark.trim(),
              isDeveloping,
              isBreaking,
              moderationStatus: targetStatus,
              sourceType,
              sourceDetails,
              publisherName: publisherName.trim(),
              originalPublishedAt: originalPublishedAt || "",
              sourceAttribution: sourceAttribution.trim(),
              contentLanguage,
              media,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to update story.");
        }
        if (data.post) {
          setSavedPost(data.post);
        }
        setDirty(false);
        showToast(
          targetStatus === "pending"
            ? "Updated and submitted for editorial verification."
            : "Draft updated. Note: changing core content resets prior unapproved verification."
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Save failed.",
        "error"
      );
    } finally {
      setSavingAction(null);
    }
  };

  const handleUnpublish = async () => {
    if (!savedPost) return;
    setUnpublishing(true);
    try {
      const res = await fetch(
        `/api/posts/${encodeURIComponent(savedPost.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ moderationStatus: "draft" }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not unpublish story.");
      if (data.post) setSavedPost(data.post);
      setUnpublishOpen(false);
      showToast("Article returned to Draft status for editing & re-verification.");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unpublish failed.",
        "error"
      );
    } finally {
      setUnpublishing(false);
    }
  };

  if (loadingPost) {
    return (
      <div className="rounded-2xl border border-[#E5E3DC] bg-white p-12 text-center text-sm text-[#5E605A]">
        Loading article into Studio Composer…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {savedPost && !canEditLoadedPost ? (
        <div className="rounded-2xl border border-[#EDC8BC] bg-[#FBEFEB] p-4 text-sm text-[#9D4E36]">
          You are viewing another reporter&apos;s article without{" "}
          <strong>Edit All Articles</strong> permission. Switch to{" "}
          <Link href="/studio/review" className="underline font-semibold">
            Editorial Review
          </Link>{" "}
          or ask a Website Manager for access.
        </div>
      ) : null}

      {isPublishedLock ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F2DCAB] bg-[#FEF6E6] p-4">
          <div className="text-sm text-[#7D4B0A]">
            <strong className="font-semibold">Live Article Locked:</strong>{" "}
            Published stories require unpublishing before editing core content, or
            an official correction entry in Editorial Review.
          </div>
          {can("publish") ? (
            <button
              type="button"
              onClick={() => setUnpublishOpen(true)}
              className="rounded-xl bg-[#B65E43] px-4 py-2 text-xs font-semibold text-white hover:bg-[#9D4E36]"
            >
              Unpublish to Draft
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Editorial Editor */}
        <div className="space-y-5 lg:col-span-8">
          <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E3DC] pb-3">
              <div className="flex items-center gap-1 rounded-xl bg-[#F8F7F4] p-1 border border-[#E5E3DC]">
                {(
                  [
                    ["en", "English"],
                    ["kn", "ಕನ್ನಡ (Kannada)"],
                    ["bilingual", "Bilingual Split"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setLangTab(mode)}
                    className={cn(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                      langTab === mode
                        ? "bg-white text-[#181917] shadow-xs"
                        : "text-[#5E605A] hover:text-[#181917]"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px] text-[#5E605A]">
                <span>{wordStats.enWords + wordStats.knWords} words</span>
                <span>•</span>
                <span>{wordStats.readTimeMinutes} min read</span>
                {autosaveStatus ? (
                  <>
                    <span>•</span>
                    <span className="text-[#1B5E43]">{autosaveStatus}</span>
                  </>
                ) : null}
              </div>
            </div>

            {/* Headlines */}
            <div
              className={cn(
                "grid gap-4",
                langTab === "bilingual" ? "sm:grid-cols-2" : "grid-cols-1"
              )}
            >
              {langTab !== "kn" ? (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5E605A] mb-1.5">
                    Headline (English) *
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={headline}
                    onChange={(e) => {
                      setHeadline(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Clear, factual hyperlocal headline…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-[#F8F7F4]/50 px-3.5 py-2.5 font-editorial text-2xl text-[#181917] focus:border-[#1B5E43] focus:bg-white focus:outline-none"
                  />
                </div>
              ) : null}

              {langTab !== "en" ? (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5E605A] mb-1.5">
                    ಶೀರ್ಷಿಕೆ (Kannada Headline)
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={headlineKn}
                    onChange={(e) => {
                      setHeadlineKn(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="ಕನ್ನಡದಲ್ಲಿ ಸುದ್ದಿಯ ಶೀರ್ಷಿಕೆ…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-[#F8F7F4]/50 px-3.5 py-2.5 font-kannada text-lg text-[#181917] focus:border-[#1B5E43] focus:bg-white focus:outline-none"
                  />
                </div>
              ) : null}
            </div>

            {/* Formatting Toolbar */}
            {langTab !== "kn" ? (
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-1.5">
                <button
                  type="button"
                  title="Subheading"
                  onClick={() => insertFormatting("\n## ", "")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <Heading2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Bold"
                  onClick={() => insertFormatting("**", "**")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <Bold className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Italic"
                  onClick={() => insertFormatting("*", "*")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <Italic className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Bullet list"
                  onClick={() => insertFormatting("\n- ", "")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Quote"
                  onClick={() => insertFormatting("\n> ", "")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <Quote className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Insert link"
                  onClick={() => insertFormatting("[", "](https://)")}
                  className="rounded-lg p-1.5 text-[#454742] hover:bg-white hover:text-[#181917]"
                >
                  <Link2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  title="Clean extra line breaks"
                  onClick={() => {
                    setBody((prev) =>
                      prev
                        .replace(/\r\n/g, "\n")
                        .replace(/\n{3,}/g, "\n\n")
                        .trim()
                    );
                    setDirty(true);
                  }}
                  className="ml-auto rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium text-[#5E605A] hover:bg-white"
                >
                  Clean Spacing
                </button>
              </div>
            ) : null}

            {/* Bodies */}
            <div
              className={cn(
                "grid gap-4",
                langTab === "bilingual" ? "sm:grid-cols-2" : "grid-cols-1"
              )}
            >
              {langTab !== "kn" ? (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5E605A] mb-1.5">
                    Article Body (English) *
                  </label>
                  <textarea
                    ref={bodyTextareaRef}
                    rows={12}
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={body}
                    onChange={(e) => {
                      setBody(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Write the full report with verified dates, places, names, and context…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white p-3.5 text-sm leading-relaxed text-[#181917] focus:border-[#1B5E43] focus:outline-none"
                  />
                </div>
              ) : null}

              {langTab !== "en" ? (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#5E605A] mb-1.5">
                    ವಿವರಣೆ (Kannada Article Body)
                  </label>
                  <textarea
                    rows={12}
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={bodyKn}
                    onChange={(e) => {
                      setBodyKn(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="ಕನ್ನಡದಲ್ಲಿ ಸಂಪೂರ್ಣ ವರದಿಯನ್ನು ಬರೆಯಿರಿ…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white p-3.5 font-kannada text-sm leading-relaxed text-[#181917] focus:border-[#1B5E43] focus:outline-none"
                  />
                </div>
              ) : null}
            </div>
          </div>

          {/* Source Type Panel (3 workflows) */}
          <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#181917]">
                Sourcing & Evidence Record
              </h2>
              <p className="text-xs text-[#5E605A]">
                Select how this story is sourced. Original Pethri Reporting and
                Official Sources never require third-party news permalinks.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={isPublishedLock || !canEditLoadedPost}
                onClick={() => {
                  setSourceType("external_article");
                  setDirty(true);
                }}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
                  sourceType === "external_article"
                    ? "border-[#1B5E43] bg-[#EAF2EE]"
                    : "border-[#E5E3DC] bg-[#F8F7F4] hover:bg-white"
                )}
              >
                <Globe className="h-4 w-4 shrink-0 text-[#1B5E43] mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#181917]">
                    External Article
                  </p>
                  <p className="text-[11px] text-[#5E605A]">
                    Direct HTTPS article link + publisher
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={isPublishedLock || !canEditLoadedPost}
                onClick={() => {
                  setSourceType("original_reporting");
                  setDirty(true);
                }}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
                  sourceType === "original_reporting"
                    ? "border-[#1B5E43] bg-[#EAF2EE]"
                    : "border-[#E5E3DC] bg-[#F8F7F4] hover:bg-white"
                )}
              >
                <Newspaper className="h-4 w-4 shrink-0 text-[#1B5E43] mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#181917]">
                    Original Pethri Reporting
                  </p>
                  <p className="text-[11px] text-[#5E605A]">
                    On-ground notes, interviews & photos
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={isPublishedLock || !canEditLoadedPost}
                onClick={() => {
                  setSourceType("official_source");
                  setDirty(true);
                }}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition",
                  sourceType === "official_source"
                    ? "border-[#1B5E43] bg-[#EAF2EE]"
                    : "border-[#E5E3DC] bg-[#F8F7F4] hover:bg-white"
                )}
              >
                <Landmark className="h-4 w-4 shrink-0 text-[#1B5E43] mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#181917]">
                    Official Source
                  </p>
                  <p className="text-[11px] text-[#5E605A]">
                    Authority circular, notice or bulletin
                  </p>
                </div>
              </button>
            </div>

            {sourceType === "external_article" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Source Publisher Name
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={publisherName}
                    onChange={(e) => {
                      setPublisherName(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="e.g., Deccan Herald / Udayavani / Press Trust"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Direct Source Article URL (required during editorial verification)
                  </label>
                  <input
                    type="url"
                    disabled={isPublishedLock || !canEditLoadedPost || Boolean(savedPost)}
                    value={sourceUrl}
                    onChange={(e) => {
                      setSourceUrl(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="https://publisher.com/news/specific-article-slug"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm disabled:bg-[#F8F7F4]"
                  />
                  {savedPost ? (
                    <p className="mt-1 text-[11px] text-[#5E605A]">
                      Use Stage 1 Verify Source below to update/confirm the direct HTTPS URL on an existing draft.
                    </p>
                  ) : sourceUrl.trim() && !isDirectSourceArticleUrl(sourceUrl) ? (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-[#9A6012]">
                      <AlertTriangle className="h-3 w-3" /> Use a direct HTTPS article link rather than a site homepage.
                    </p>
                  ) : null}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Original Published Timestamp
                  </label>
                  <input
                    type="datetime-local"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={originalPublishedAt}
                    onChange={(e) => {
                      setOriginalPublishedAt(e.target.value);
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Source Attribution Credit
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceAttribution}
                    onChange={(e) => {
                      setSourceAttribution(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Byline / wire credit"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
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
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.reporterName ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        reporterName: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Reporting Location / Grama
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.reportingLocation ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        reportingLocation: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    placeholder="e.g., Cherkady Bridge / Pethri Junction"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Field Observations & Reporting Notes
                  </label>
                  <textarea
                    rows={3}
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.reportingNotes ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        reportingNotes: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    placeholder="Document on-site facts, exact time visited, civic conditions, and photographic evidence…"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Interviews Conducted
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.interviewDetails ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        interviewDetails: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    placeholder="Names / designations of residents or officials"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Evidence Reference / File Note
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.evidenceReference ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        evidenceReference: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    placeholder="Raw photo batch / voice memo ID"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            ) : null}

            {sourceType === "official_source" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Issuing Organisation / Authority *
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.issuingOrganisation ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        issuingOrganisation: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    placeholder="e.g., Udupi Deputy Commissioner / Brahmavar Police"
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Circular / Order Reference No.
                  </label>
                  <input
                    type="text"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.referenceNumber ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        referenceNumber: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Document Issue Date
                  </label>
                  <input
                    type="date"
                    disabled={isPublishedLock || !canEditLoadedPost}
                    value={sourceDetails.documentDate ?? ""}
                    onChange={(e) => {
                      setSourceDetails((p) => ({
                        ...p,
                        documentDate: e.target.value,
                      }));
                      setDirty(true);
                    }}
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#181917] mb-1">
                    Official Notice HTTPS URL
                  </label>
                  <input
                    type="url"
                    disabled={isPublishedLock || !canEditLoadedPost || Boolean(savedPost)}
                    value={sourceUrl}
                    onChange={(e) => {
                      setSourceUrl(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="https://udupi.nic.in/..."
                    className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm disabled:bg-[#F8F7F4]"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Multi-Image Gallery & Media Picker */}
          <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#181917]">
                  Story Media & Cover Image
                </h2>
                <p className="text-xs text-[#5E605A]">
                  First image is the lead cover card. Upload JPG, PNG, or WebP
                  (up to 5 MB) or reuse from the newsroom library.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPublishedLock || !canEditLoadedPost}
                  onClick={() => void openLibraryPicker()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] px-3 py-2 text-xs font-semibold text-[#181917] hover:bg-[#EFECE4]"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Browse Library
                </button>
                {can("upload_media") ? (
                  <button
                    type="button"
                    disabled={
                      uploadingMedia || isPublishedLock || !canEditLoadedPost
                    }
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#181917] px-3 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingMedia ? "Uploading…" : "Upload Photo"}
                  </button>
                ) : null}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadMedia(f);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>

            {can("upload_media") ? (
              <div className="grid gap-2.5 sm:grid-cols-2 rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-3">
                <input
                  type="text"
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="Optional caption for next upload…"
                  className="rounded-lg border border-[#E5E3DC] bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={uploadAttribution}
                  onChange={(e) => setUploadAttribution(e.target.value)}
                  placeholder="Photo credit / attribution for next upload…"
                  className="rounded-lg border border-[#E5E3DC] bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            ) : null}

            <div className="space-y-3">
              {media.map((item, idx) => (
                <div
                  key={`${item.url}-${idx}`}
                  className="flex flex-col gap-3 rounded-xl border border-[#E5E3DC] bg-[#F8F7F4]/60 p-3 sm:flex-row sm:items-start"
                >
                  <img
                    src={item.url}
                    alt={item.caption || "Article visual"}
                    className="h-24 w-full rounded-lg object-cover border border-[#E5E3DC] sm:w-36 shrink-0"
                  />
                  <div className="flex-1 grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      disabled={isPublishedLock || !canEditLoadedPost}
                      value={item.caption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedia((prev) =>
                          prev.map((m, i) =>
                            i === idx ? { ...m, caption: val } : m
                          )
                        );
                        setDirty(true);
                      }}
                      placeholder="Image caption…"
                      className="rounded-lg border border-[#E5E3DC] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      disabled={isPublishedLock || !canEditLoadedPost}
                      value={item.attribution}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMedia((prev) =>
                          prev.map((m, i) =>
                            i === idx ? { ...m, attribution: val } : m
                          )
                        );
                        setDirty(true);
                      }}
                      placeholder="Photo credit / attribution…"
                      className="rounded-lg border border-[#E5E3DC] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#5E605A]">
                        {idx === 0 ? "★ Cover Image" : `Gallery #${idx + 1}`}
                      </span>
                      <div className="flex items-center gap-2">
                        {idx > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setMedia((prev) => {
                                const next = [...prev];
                                const [chosen] = next.splice(idx, 1);
                                next.unshift(chosen);
                                return next;
                              });
                              setDirty(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] bg-white px-2 py-1 text-[11px] font-medium hover:bg-[#EAF2EE]"
                          >
                            <Star className="h-3 w-3 text-[#1B5E43]" /> Make Cover
                          </button>
                        ) : null}
                        {media.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setMedia((prev) =>
                                prev.filter((_, i) => i !== idx)
                              );
                              setDirty(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EDC8BC] bg-white px-2 py-1 text-[11px] font-medium text-[#B65E43] hover:bg-[#FBEFEB]"
                          >
                            <Trash2 className="h-3 w-3" /> Remove
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Two-stage workflow panel once draft is saved */}
          {savedPost ? (
            <ArticleVerificationPanel
              post={savedPost}
              canVerifySource={can("verify_source")}
              canPublish={can("publish")}
              canReject={can("review_tips") || can("publish")}
              onUpdated={(updated) => setSavedPost(updated)}
              onToast={showToast}
            />
          ) : null}
        </div>

        {/* Right Sticky Publish & Classification Column */}
        <div className="space-y-5 lg:col-span-4">
          <div className="rounded-2xl border border-[#E5E3DC] bg-white p-5 space-y-4 sticky top-20">
            <div className="flex items-center justify-between border-b border-[#E5E3DC] pb-3">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#5E605A]">
                Story Settings
              </span>
              {savedPost ? (
                <div className="flex items-center gap-1.5">
                  <StudioStatusBadge status={savedPost.moderationStatus} />
                  <StudioVerificationBadge post={savedPost} />
                </div>
              ) : (
                <StudioStatusBadge status="draft" />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#181917] mb-1">
                Locality *
              </label>
              <select
                value={localityId}
                disabled={isPublishedLock || !canEditLoadedPost}
                onChange={(e) => {
                  setLocalityId(e.target.value);
                  setDirty(true);
                }}
                className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm text-[#181917]"
              >
                {localities.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({loc.taluk})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#181917] mb-1">
                  Category *
                </label>
                <select
                  value={category}
                  disabled={isPublishedLock || !canEditLoadedPost}
                  onChange={(e) => {
                    setCategory(e.target.value as PostCategory);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm text-[#181917]"
                >
                  {Object.entries(CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#181917] mb-1">
                  Format
                </label>
                <select
                  value={format}
                  disabled={isPublishedLock || !canEditLoadedPost}
                  onChange={(e) => {
                    setFormat(e.target.value as PostFormat);
                    setDirty(true);
                  }}
                  className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm text-[#181917]"
                >
                  <option value="article">Article</option>
                  <option value="dispatch">Dispatch</option>
                  <option value="photo">Photo Report</option>
                  <option value="carousel">Photo Carousel</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#181917] mb-1">
                Landmark / Area Label
              </label>
              <input
                type="text"
                disabled={isPublishedLock || !canEditLoadedPost}
                value={approxLandmark}
                onChange={(e) => {
                  setApproxLandmark(e.target.value);
                  setDirty(true);
                }}
                placeholder="e.g., Near Brahmavar Bus Stand"
                className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#181917] mb-1">
                Tags (comma separated)
              </label>
              <input
                type="text"
                disabled={isPublishedLock || !canEditLoadedPost}
                value={tagsInput}
                onChange={(e) => {
                  setTagsInput(e.target.value);
                  setDirty(true);
                }}
                placeholder="karavali, water, monsoon, roads"
                className="w-full rounded-xl border border-[#E5E3DC] bg-white px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] p-3">
              <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#181917] cursor-pointer">
                <span>Mark as Developing Story</span>
                <input
                  type="checkbox"
                  disabled={isPublishedLock || !canEditLoadedPost}
                  checked={isDeveloping}
                  onChange={(e) => {
                    setIsDeveloping(e.target.checked);
                    setDirty(true);
                  }}
                  className="accent-[#1B5E43]"
                />
              </label>

              <label
                className={cn(
                  "flex items-center justify-between gap-2 text-xs font-medium cursor-pointer",
                  can("breaking") ? "text-[#181917]" : "text-[#8A8D84]"
                )}
              >
                <span>Mark as Breaking News</span>
                <input
                  type="checkbox"
                  disabled={
                    !can("breaking") || isPublishedLock || !canEditLoadedPost
                  }
                  checked={isBreaking}
                  onChange={(e) => {
                    setIsBreaking(e.target.checked);
                    setDirty(true);
                  }}
                  className="accent-[#B65E43]"
                />
              </label>

              {can("publish") && !savedPost ? (
                <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#181917] cursor-pointer">
                  <span>Sponsored Dispatch</span>
                  <input
                    type="checkbox"
                    checked={publishMode === "sponsored"}
                    onChange={(e) =>
                      setPublishMode(
                        e.target.checked ? "sponsored" : "newsroom"
                      )
                    }
                    className="accent-[#1B5E43]"
                  />
                </label>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E3DC] bg-white px-4 py-2.5 text-xs font-semibold text-[#181917] hover:bg-[#F8F7F4]"
              >
                <Eye className="h-4 w-4" />
                Live Editorial Preview
              </button>

              {!isPublishedLock && canEditLoadedPost ? (
                <>
                  <button
                    type="button"
                    disabled={savingAction !== null}
                    onClick={() => void handleSave("draft")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#181917] bg-white px-4 py-2.5 text-xs font-semibold text-[#181917] hover:bg-[#EFECE4] disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {savingAction === "draft"
                      ? "Saving Draft…"
                      : savedPost
                        ? "Update Draft"
                        : "Save Draft"}
                  </button>

                  <button
                    type="button"
                    disabled={savingAction !== null}
                    onClick={() => void handleSave("pending")}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B5E43] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#144733] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {savingAction === "pending"
                      ? "Submitting…"
                      : "Submit for Review"}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Media Library Picker Modal */}
      {libraryOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="max-h-[82vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[#E5E3DC] bg-white shadow-xl flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E5E3DC] px-5 py-4">
              <h3 className="text-base font-semibold text-[#181917]">
                Select Image from Newsroom Library
              </h3>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                className="rounded-lg p-1 text-[#5E605A] hover:bg-[#F8F7F4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 overflow-y-auto p-5 sm:grid-cols-3">
              {[
                ...libraryAssets.map((a) => ({
                  url: a.publicUrl,
                  label: a.caption || "Uploaded Photo",
                  attribution: a.attribution || "",
                })),
                {
                  url: "/images/photos/pethri-town.jpg",
                  label: "Pethri Main Road",
                  attribution: "Pethri Archive",
                },
                {
                  url: "/images/photos/paddy-harvest.jpg",
                  label: "Karavali Paddy Fields",
                  attribution: "Pethri Archive",
                },
                {
                  url: "/images/photos/church-feast.jpg",
                  label: "Coastal Parish Courtyard",
                  attribution: "Pethri Archive",
                },
                {
                  url: "/images/photos/civic-road.jpg",
                  label: "Laterite Junction & Civic Works",
                  attribution: "Pethri Archive",
                },
              ].map((asset, idx) => (
                <button
                  key={`${asset.url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setMedia((prev) => [
                      ...prev,
                      {
                        mediaType: "image",
                        url: asset.url,
                        aspectRatio: "16:9",
                        caption: asset.label,
                        attribution: asset.attribution,
                      },
                    ]);
                    setDirty(true);
                    setLibraryOpen(false);
                  }}
                  className="group overflow-hidden rounded-xl border border-[#E5E3DC] bg-[#F8F7F4] text-left hover:border-[#1B5E43]"
                >
                  <img
                    src={asset.url}
                    alt={asset.label}
                    className="h-28 w-full object-cover"
                  />
                  <div className="p-2 flex items-center justify-between gap-1">
                    <span className="text-xs font-medium text-[#181917] truncate">
                      {asset.label}
                    </span>
                    <Check className="h-3.5 w-3.5 text-[#1B5E43] opacity-0 group-hover:opacity-100" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Live Preview Modal */}
      {previewOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E5E3DC] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E3DC] pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#1B5E43]" />
                <span className="text-sm font-semibold text-[#181917]">
                  Public Reader Preview
                </span>
              </div>
              <div className="flex items-center gap-2">
                {headlineKn || bodyKn ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewLang((l) => (l === "en" ? "kn" : "en"))
                    }
                    className="rounded-lg border border-[#E5E3DC] px-2.5 py-1 text-xs font-semibold"
                  >
                    {previewLang === "en" ? "Switch to ಕನ್ನಡ" : "Switch to EN"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-lg p-1 text-[#5E605A] hover:bg-[#F8F7F4]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {media[0] ? (
              <img
                src={media[0].url}
                alt={media[0].caption || headline}
                className="h-60 w-full rounded-xl object-cover"
              />
            ) : null}

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E605A]">
              <span className="font-semibold text-[#1B5E43] uppercase">
                {CATEGORY_META[category]?.label ?? category}
              </span>
              <span>•</span>
              <span>
                {localities.find((l) => l.id === localityId)?.name ?? "Karavali"}
              </span>
              {isDeveloping ? (
                <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[10px] font-semibold text-[#1D54B5]">
                  Developing Story
                </span>
              ) : null}
              {isBreaking ? (
                <span className="rounded-full bg-[#FBEFEB] px-2 py-0.5 text-[10px] font-semibold text-[#B65E43]">
                  Breaking
                </span>
              ) : null}
            </div>

            <h2
              className={cn(
                "text-3xl text-[#181917]",
                previewLang === "kn" ? "font-kannada font-bold" : "font-editorial"
              )}
            >
              {previewLang === "kn"
                ? headlineKn || headline || "Untitled Story"
                : headline || "Untitled Story"}
            </h2>

            <div
              className={cn(
                "whitespace-pre-line text-sm leading-relaxed text-[#2D2F2B]",
                previewLang === "kn" && "font-kannada"
              )}
            >
              {previewLang === "kn"
                ? bodyKn || body || "No body written yet."
                : body || "No body written yet."}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={unpublishOpen}
        title="Unpublish Article to Draft?"
        description="This removes the story from public readers immediately and returns it to Draft status so you can edit content and re-run Stage 1 verification."
        confirmLabel="Unpublish Story"
        tone="danger"
        busy={unpublishing}
        onConfirm={handleUnpublish}
        onCancel={() => setUnpublishOpen(false)}
      />
    </div>
  );
}
