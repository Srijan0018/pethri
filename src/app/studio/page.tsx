"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileEdit,
  Image as ImageIcon,
  Inbox,
  Lock,
  MessageSquare,
  Newspaper,
  ShieldAlert,
  Store,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { AnimatedLiveIndicator } from "@/components/MotionPrimitives";
import { PethriLogo } from "@/components/PethriLogo";
import { usePethri } from "@/components/PethriProvider";
import { RelativeTime } from "@/components/RelativeTime";
import { VerificationBadge } from "@/components/VerificationBadge";
import {
  getPublishingBlockReason,
  isDirectSourceArticleUrl,
} from "@/lib/editorial-verification";
import { CATEGORY_META, cn } from "@/lib/utils";
import type {
  CommunityAnnouncement,
  ContentReport,
  EditorialClassification,
  LiveBroadcast,
  LocalBusiness,
  LocalEvent,
  ModerationStatus,
  PostCategory,
  PostItem,
  UserProfile,
  UserRole,
  VerificationTier,
} from "@/types/pethri";

type StudioTab =
  | "overview"
  | "articles"
  | "tips"
  | "media"
  | "events"
  | "directory"
  | "civic"
  | "comments"
  | "staff"
  | "audit";

interface StaffPermissions {
  canPublishArticles: boolean;
  canUploadOfficialMedia: boolean;
  canStartBroadcasts: boolean;
  canPublishBreaking: boolean;
  canModerateComments: boolean;
  canManageEvents: boolean;
  canReviewTips: boolean;
}

interface StudioCivicReport {
  id: string;
  localityName: string;
  title: string;
  description: string;
  status: string;
  assignedTo: string | null;
  isPublicVerified: boolean;
  officialAcknowledgedAt: string | null;
  authorityName: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  history: Array<{ id: string; new_status: string; created_at: string }>;
  attachments: Array<{ id: string; fileName: string; url: string }>;
}

interface StudioModerationComment {
  id: string;
  postHeadline: string;
  authorName: string;
  authorUsername: string;
  content: string;
  isHidden: boolean;
  createdAt: string;
}

interface StudioNewsTip {
  id: string;
  localityName: string;
  headline: string;
  details: string;
  approxLandmark: string;
  status: string;
  convertedPostId: string | null;
  attachments: Array<{
    id: string;
    fileName: string;
    signedUrl: string | null;
  }>;
}

interface StudioMediaAsset {
  id: string;
  label: string;
  url: string;
  tag: string;
  assetId?: string;
  ownerId?: string;
  usageCount?: number;
}

const OFFICIAL_MEDIA_ASSETS: StudioMediaAsset[] = [
  {
    id: "om-1",
    label: "Pethri Junction Express Bus Bay",
    url: "/images/photos/pethri-town.jpg",
    tag: "Transit",
  },
  {
    id: "om-2",
    label: "Coastal Parish Feast Courtyard",
    url: "/images/photos/church-feast.jpg",
    tag: "Religion & Culture",
  },
  {
    id: "om-3",
    label: "Udupi–Cherkady Paddy Harvest",
    url: "/images/photos/paddy-harvest.jpg",
    tag: "Agriculture",
  },
  {
    id: "om-4",
    label: "Karavali Floodlit Kabaddi Arena",
    url: "/images/photos/local-sports.jpg",
    tag: "Sports",
  },
  {
    id: "om-5",
    label: "Village Tarmac & Laterite Junction",
    url: "/images/photos/civic-road.jpg",
    tag: "Civic",
  },
  {
    id: "om-6",
    label: "Traditional Jasmine Wedding Mandap",
    url: "/images/photos/coastal-wedding.jpg",
    tag: "Celebrations",
  },
];

function getStudioRoleLabel(role: UserRole): "Website Manager" | "Editor" | "Reporter" | "Public" {
  if (role === "admin") return "Website Manager";
  if (role === "editor") return "Editor";
  if (role === "journalist" || role === "correspondent") return "Reporter";
  return "Public";
}

async function fetchAllStudioPosts(): Promise<PostItem[]> {
  const posts: PostItem[] = [];
  const seenIds = new Set<string>();
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (posts.length < total) {
    const response = await fetch(
      `/api/posts?includePending=true&limit=50&offset=${offset}`
    );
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

function getStudioPostPublishBlockReason(post: PostItem): string | null {
  if (post.contentOrigin === "sample") {
    return "Sample articles cannot be published.";
  }
  return getPublishingBlockReason({
    editorialClassification: post.editorialClassification,
    needsUrlVerification: post.needsUrlVerification,
    sourceUrl: post.sourceUrl,
    sourceEvidenceNote: post.sourceEvidenceNote,
    verifiedBy: post.verifiedBy,
    verifiedAt: post.verifiedAt,
  });
}

export default function PrivatePethriStudioPage() {
  const {
    currentUser,
    isAuthenticated,
    localities,
    showToast,
    staffPermissions,
  } = usePethri();

  const [activeTab, setActiveTab] = useState<StudioTab>("overview");
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [businesses, setBusinesses] = useState<LocalBusiness[]>([]);
  const [civicReports, setCivicReports] = useState<StudioCivicReport[]>([]);
  const [newsTips, setNewsTips] = useState<StudioNewsTip[]>([]);
  const [newsTipsLoading, setNewsTipsLoading] = useState(false);
  const [moderationComments, setModerationComments] = useState<
    StudioModerationComment[]
  >([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>(
    []
  );
  const [broadcast, setBroadcast] = useState<LiveBroadcast | null>(null);
  const [loading, setLoading] = useState(true);

  // Per-staff permission matrix (managed by Website Manager)
  const [permissionsMap, setPermissionsMap] =
    useState<Record<string, StaffPermissions>>({});

  // Audit and Governance logs state
  const [auditLogs, setAuditLogs] = useState<Array<{
    id: string;
    action: string;
    entityTable: string;
    entityId: string;
    summary?: string;
    metadata?: Record<string, unknown>;
    createdAt: string;
  }>>([]);
  const [permissionHistory, setPermissionHistory] = useState<Array<{
    id: string;
    summary: string;
    createdAt: string;
  }>>([]);
  const [articleRevisions, setArticleRevisions] = useState<Array<{
    id: string;
    headline: string;
    revisionNumber: number;
    moderationStatus: string;
    verificationTier: string;
    createdAt: string;
  }>>([]);
  const [moderationLogs, setModerationLogs] = useState<Array<Record<string, unknown>>>([]);

  // Article drafting & publishing state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [artHeadline, setArtHeadline] = useState("");
  const [artHeadlineKn, setArtHeadlineKn] = useState("");
  const [artBody, setArtBody] = useState("");
  const [artBodyKn, setArtBodyKn] = useState("");
  const [artCategory, setArtCategory] = useState<PostCategory>("news");
  const [artLocalityId, setArtLocalityId] = useState("");
  const [artImageUrl, setArtImageUrl] = useState("/images/photos/pethri-town.jpg");
  const [artSourceAttribution, setArtSourceAttribution] = useState("");
  const [artPublisherName, setArtPublisherName] = useState("");
  const [artSourceUrl, setArtSourceUrl] = useState("");
  const [artOriginalPublishedAt, setArtOriginalPublishedAt] = useState("");
  const [artEditorialClassification, setArtEditorialClassification] =
    useState<EditorialClassification>("UNVERIFIED");
  const [artTags, setArtTags] = useState("");
  const [artVerificationTier, setArtVerificationTier] =
    useState<VerificationTier>("reviewed");
  const [artOriginFilter, setArtOriginFilter] = useState<
    "all" | "real" | "unverified" | "sample"
  >("all");
  const [artPreviewOpen, setArtPreviewOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [artBreaking, setArtBreaking] = useState(false);
  const [artMode, setArtMode] = useState<"newsroom" | "sponsored">("newsroom");
  const [sponsorName, setSponsorName] = useState("");

  // Business Directory state
  const [bizEditingId, setBizEditingId] = useState<string | null>(null);
  const [bizName, setBizName] = useState("");
  const [bizCategory, setBizCategory] = useState("Food & Bakery");
  const [bizLocalityId, setBizLocalityId] = useState("");
  const [bizDescription, setBizDescription] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizAddress, setBizAddress] = useState("");
  const [bizHours, setBizHours] = useState("");
  const [bizVerified, setBizVerified] = useState(false);
  const [bizImageUrl, setBizImageUrl] = useState("/images/photos/pethri-town.jpg");

  // Tip review & correction notes
  const [notesByPost, setNotesByPost] = useState<Record<string, string>>({});
  const [sourceUrlByPost, setSourceUrlByPost] = useState<Record<string, string>>({});
  const [sourceEvidenceByPost, setSourceEvidenceByPost] = useState<Record<string, string>>({});
  const [sourceReviewConfirmedByPost, setSourceReviewConfirmedByPost] =
    useState<Record<string, boolean>>({});
  const [correctionByPost, setCorrectionByPost] = useState<
    Record<string, string>
  >({});

  // Official Media Library custom uploads
  const [mediaLibrary, setMediaLibrary] =
    useState<StudioMediaAsset[]>(OFFICIAL_MEDIA_ASSETS);

  // Event & Bulletin composer
  const [evtTitle, setEvtTitle] = useState("");
  const [evtSummary, setEvtSummary] = useState("");
  const [evtIssuer, setEvtIssuer] = useState("Pethri Newsroom Events Desk");
  const [evtUrgency, setEvtUrgency] = useState<"notice" | "advisory" | "urgent">(
    "notice"
  );
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventLocalityId, setEventLocalityId] = useState("");
  const [eventCategory, setEventCategory] = useState<PostCategory>("celebrations");
  const [eventStartsAt, setEventStartsAt] = useState("");
  const [eventEndsAt, setEventEndsAt] = useState("");
  const [eventVenue, setEventVenue] = useState("");
  const [eventOrganizer, setEventOrganizer] = useState("");
  const [eventImageUrl, setEventImageUrl] = useState("");
  const [eventStatus, setEventStatus] = useState<"draft" | "published">("published");
  const [eventEditingId, setEventEditingId] = useState<string | null>(null);
  const [authorityByReport, setAuthorityByReport] = useState<Record<string, string>>({});
  const [referenceByReport, setReferenceByReport] = useState<Record<string, string>>({});
  const [assignmentByReport, setAssignmentByReport] = useState<Record<string, string>>({});

  // Broadcast controls
  const [liveTitle, setLiveTitle] = useState("");
  const [liveSummary, setLiveSummary] = useState("");
  const [liveLocalityId, setLiveLocalityId] = useState("");
  const defaultStudioLocId =
    localities.find((loc) => loc.isPrimary)?.id ?? localities[0]?.id ?? "";
  if (defaultStudioLocId) {
    if (!artLocalityId || !localities.some((loc) => loc.id === artLocalityId)) {
      setArtLocalityId(defaultStudioLocId);
    }
    if (!liveLocalityId || !localities.some((loc) => loc.id === liveLocalityId)) {
      setLiveLocalityId(defaultStudioLocId);
    }
    if (!bizLocalityId || !localities.some((loc) => loc.id === bizLocalityId)) {
      setBizLocalityId(defaultStudioLocId);
    }
    if (!eventLocalityId || !localities.some((loc) => loc.id === eventLocalityId)) {
      setEventLocalityId(defaultStudioLocId);
    }
  }

  const studioRole = getStudioRoleLabel(currentUser.role);
  const isStaff =
    isAuthenticated &&
    currentUser.role !== "citizen" &&
    currentUser.isSuspended !== true;
  const isManager = studioRole === "Website Manager";
  const isEditor = studioRole === "Editor";

  const myPerms: StaffPermissions =
    isManager || isEditor
      ? {
          canPublishArticles: true,
          canUploadOfficialMedia: true,
          canStartBroadcasts: true,
          canPublishBreaking: true,
          canModerateComments: true,
          canManageEvents: true,
          canReviewTips: true,
        }
      : permissionsMap[currentUser.id] ?? {
          canPublishArticles: staffPermissions.publish,
          canUploadOfficialMedia: staffPermissions.media,
          canStartBroadcasts: staffPermissions.live,
          canPublishBreaking: staffPermissions.breaking,
          canModerateComments: staffPermissions.moderate_comments,
          canManageEvents: staffPermissions.events,
          canReviewTips: staffPermissions.tip_review,
        };
  const canVerifySources =
    (currentUser.role === "editor" || currentUser.role === "admin") &&
    currentUser.isSuspended !== true;

  const loadStudioData = useCallback(async () => {
    try {
      const eventQuery = new URLSearchParams({ time: "all", limit: "50" });
      if (myPerms.canManageEvents) eventQuery.set("includeDrafts", "true");
      const [loadedPosts, edRes, brRes, dirRes, eventsRes, civicRes] =
        await Promise.all([
        fetchAllStudioPosts(),
        fetch("/api/editorial"),
        fetch("/api/broadcast"),
        fetch("/api/directory"),
        fetch(`/api/events?${eventQuery.toString()}`),
        fetch("/api/civic-reports"),
      ]);
      setPosts(loadedPosts);
      if (edRes.ok) {
        const ed = await edRes.json();
        setReports(ed.reports ?? []);
        if (Array.isArray(ed.profiles)) setProfiles(ed.profiles);
        if (ed.reporterPermissions && typeof ed.reporterPermissions === "object") {
          setPermissionsMap(ed.reporterPermissions);
        }
        if (Array.isArray(ed.auditLogs)) setAuditLogs(ed.auditLogs);
        if (Array.isArray(ed.permissionHistory)) setPermissionHistory(ed.permissionHistory);
        if (Array.isArray(ed.articleRevisions)) setArticleRevisions(ed.articleRevisions);
        if (Array.isArray(ed.moderationLogs)) setModerationLogs(ed.moderationLogs);
      } else {
        const data = await edRes.json();
        throw new Error(data.error ?? "Unable to load editorial desk data.");
      }
      if (brRes.ok) {
        const bd = await brRes.json();
        if (bd.broadcast) {
          setBroadcast(bd.broadcast);
          setLiveTitle(bd.broadcast.title);
          setLiveSummary(bd.broadcast.summary);
          setLiveLocalityId(bd.broadcast.localityId);
        }
      } else {
        const data = await brRes.json();
        throw new Error(data.error ?? "Unable to load newsroom data.");
      }
      if (dirRes.ok) {
        const dd = await dirRes.json();
        setAnnouncements(dd.announcements ?? []);
        setBusinesses(dd.businesses ?? []);
      } else {
        const data = await dirRes.json();
        throw new Error(data.error ?? "Unable to load bulletins.");
      }
      if (eventsRes.ok) {
        const eventData = await eventsRes.json();
        setEvents(eventData.events ?? []);
      } else {
        const data = await eventsRes.json();
        throw new Error(data.error ?? "Unable to load events.");
      }
      if (civicRes.ok) {
        const civicData = await civicRes.json();
        setCivicReports(civicData.reports ?? []);
      } else {
        const data = await civicRes.json();
        throw new Error(data.error ?? "Unable to load civic reports.");
      }
      setLoadError(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to load Studio data.";
      setLoadError(message);
      showToast(message, "error");
    } finally {
      setLoading(false);
    }
  }, [myPerms.canManageEvents, showToast]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadStudioData();
    });
    return () => {
      active = false;
    };
  }, [loadStudioData]);

  const loadModerationComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const response = await fetch("/api/comments");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to load moderated comments.");
      }
      setModerationComments(
        Array.isArray(data.comments) ? data.comments : []
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to load moderated comments.",
        "error"
      );
    } finally {
      setCommentsLoading(false);
    }
  }, [showToast]);

  const loadNewsTips = useCallback(async () => {
    setNewsTipsLoading(true);
    try {
      const response = await fetch("/api/news-tips");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to load the news tips inbox.");
      }
      setNewsTips(Array.isArray(data.tips) ? data.tips : []);
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to load the news tips inbox.",
        "error"
      );
    } finally {
      setNewsTipsLoading(false);
    }
  }, [showToast]);

  const loadMediaAssets = useCallback(async () => {
    try {
      const response = await fetch("/api/media");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to load the media library.");
      }
      const uploadedAssets: StudioMediaAsset[] = (
        Array.isArray(data.assets) ? data.assets : []
      )
        .filter((asset: { isOfficial?: boolean }) => asset.isOfficial)
        .map(
          (asset: {
            id: string;
            ownerId: string;
            localityName: string;
            publicUrl: string;
            caption: string | null;
            usageCount: number;
          }) => ({
            id: `asset-${asset.id}`,
            assetId: asset.id,
            ownerId: asset.ownerId,
            label: asset.caption || "Official media",
            url: asset.publicUrl,
            tag: asset.localityName || "Official upload",
            usageCount: asset.usageCount,
          })
        );
      setMediaLibrary([...OFFICIAL_MEDIA_ASSETS, ...uploadedAssets]);
      setMediaLoadError(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to load the media library.";
      setMediaLoadError(message);
      showToast(message, "error");
    }
  }, [showToast]);

  useEffect(() => {
    if (isStaff && activeTab === "comments" && myPerms.canModerateComments) {
      queueMicrotask(() => void loadModerationComments());
    }
  }, [activeTab, isStaff, loadModerationComments, myPerms.canModerateComments]);

  useEffect(() => {
    if (isStaff && activeTab === "tips" && myPerms.canReviewTips) {
      queueMicrotask(() => void loadNewsTips());
    }
  }, [activeTab, isStaff, loadNewsTips, myPerms.canReviewTips]);

  useEffect(() => {
    if (isStaff && activeTab === "media") {
      queueMicrotask(() => void loadMediaAssets());
    }
  }, [activeTab, isStaff, loadMediaAssets]);

  const handleToggleComment = async (comment: StudioModerationComment) => {
    try {
      const response = await fetch("/api/comments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commentId: comment.id,
          isHidden: !comment.isHidden,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to update comment visibility.");
      }
      setModerationComments((previous) =>
        previous.map((item) =>
          item.id === comment.id ? { ...item, isHidden: data.isHidden } : item
        )
      );
      showToast(data.isHidden ? "Comment hidden" : "Comment restored");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to update comment visibility.",
        "error"
      );
    }
  };

  const handleNewsTipAction = async (
    tipId: string,
    action: "accepted" | "rejected" | "convert_to_draft"
  ) => {
    try {
      const response = await fetch("/api/news-tips", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "convert_to_draft"
            ? { tipId, action }
            : { tipId, status: action }
        ),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to update this news tip.");
      }
      await loadNewsTips();
      if (action === "convert_to_draft") {
        setPosts(await fetchAllStudioPosts());
      }
      showToast(
        action === "convert_to_draft"
          ? "News tip converted to an editorial draft"
          : `News tip ${action}`
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to update this news tip.",
        "error"
      );
    }
  };

  const handleDeleteMedia = async (assetId: string) => {
    try {
      const response = await fetch(`/api/media?id=${encodeURIComponent(assetId)}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Unable to delete this media asset.");
      }
      await loadMediaAssets();
      showToast("Media asset deleted");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to delete this media asset.",
        "error"
      );
    }
  };

  // Studio Access Gate (for non-staff or signed-out visitors)
  if (!isStaff) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] text-[#17243A] flex items-center justify-center p-4">
        <div className="w-full max-w-xl rounded-3xl border border-[#E8EDF5] bg-white p-7 sm:p-9 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <PethriLogo size="sm" />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#123B78] hover:text-[#E3131B]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Public Site
            </Link>
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F6FA] px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-[#123B78]">
              <Lock className="h-3 w-3" />
              PRIVATE NEWSROOM STUDIO
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#17243A]">
              Authorised Staff Access Only
            </h1>
            <p className="text-xs leading-relaxed text-[#667085]">
              Pethri Studio is restricted to accredited Reporters, Editors, and
              the Website Manager. Sign in with an authorised staff account.
            </p>
          </div>

          <p className="rounded-2xl border border-[#E8EDF5] bg-[#F4F6FA] p-4 text-xs text-[#667085]">
            Access is granted by a Pethri Manager. If you have a staff account,
            sign in through the secure account page.
          </p>
        </div>
      </div>
    );
  }

  const pendingTips = posts.filter((p) => p.moderationStatus === "pending");
  const publishedArticles = posts.filter(
    (p) => p.moderationStatus === "approved"
  );
  const openReports = reports.filter((r) => r.status === "open");
  const allComments = moderationComments;

  const resetArticleComposer = () => {
    setEditingPostId(null);
    setArtHeadline("");
    setArtHeadlineKn("");
    setArtBody("");
    setArtBodyKn("");
    setArtSourceAttribution("");
    setArtPublisherName("");
    setArtSourceUrl("");
    setArtOriginalPublishedAt("");
    setArtEditorialClassification("UNVERIFIED");
    setArtTags("");
    setArtVerificationTier("reviewed");
    setArtBreaking(false);
    setArtPreviewOpen(false);
  };

  const handleLoadPostIntoEditor = (post: PostItem) => {
    setEditingPostId(post.id);
    setArtHeadline(post.headline);
    setArtHeadlineKn(post.headlineKn ?? "");
    setArtBody(post.body);
    setArtBodyKn(post.bodyKn ?? "");
    setArtCategory(post.category);
    setArtLocalityId(post.localityId);
    setArtImageUrl(post.media[0]?.url ?? "/images/photos/pethri-town.jpg");
    setArtSourceAttribution(post.sourceAttribution ?? "");
    setArtPublisherName(post.publisherName ?? "");
    setArtSourceUrl(post.sourceUrl ?? "");
    setArtOriginalPublishedAt(
      post.originalPublishedAt ? post.originalPublishedAt.slice(0, 10) : ""
    );
    setArtEditorialClassification(
      post.editorialClassification ??
        (post.contentOrigin === "sample" ? "SAMPLE" : "REAL")
    );
    setArtTags((post.tags ?? []).join(", "));
    setArtVerificationTier(post.verificationTier);
    setArtBreaking(post.isBreaking);
    setArtMode(post.sourceKind === "sponsored" ? "sponsored" : "newsroom");
    setSponsorName(post.sponsorInfo?.advertiserName ?? "");
    setActiveTab("articles");
  };

  const handleUploadArticleImage = async (file: File) => {
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("caption", artHeadline.trim() || file.name);
      formData.append("localityId", artLocalityId);
      const res = await fetch("/api/media/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Unable to upload image", "error");
        return;
      }
      setArtImageUrl(data.url);
      setMediaLibrary((prev) => [
        {
          id: data.assetId ?? `up-${Date.now()}`,
          assetId: data.assetId,
          ownerId: currentUser.id,
          label: data.label ?? file.name,
          url: data.url,
          tag: "Uploaded",
        },
        ...prev,
      ]);
      void loadMediaAssets();
      showToast("Image uploaded to official editorial storage");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to upload image.",
        "error"
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveArticleDraft = async () => {
    const parsedTags = artTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    if (editingPostId) {
      const res = await fetch(`/api/posts/${editingPostId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          headline: artHeadline,
          headlineKn: artHeadlineKn,
          body: artBody,
          bodyKn: artBodyKn,
          localityId: artLocalityId,
          category: artCategory,
          sourceAttribution: artSourceAttribution,
          publisherName: artPublisherName,
          originalPublishedAt: artOriginalPublishedAt
            ? new Date(`${artOriginalPublishedAt}T10:00:00+05:30`).toISOString()
            : "",
          editorialClassification: artEditorialClassification,
          contentLanguage:
            artHeadlineKn.trim() || artBodyKn.trim() ? "bilingual" : "en",
          tags: parsedTags,
          moderationStatus: "draft",
          isBreaking: artMode === "newsroom" ? artBreaking : false,
          imageUrl: artImageUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Unable to update article", "error");
        return;
      }
      if (data.post) {
        setPosts((prev) =>
          prev.map((p) => (p.id === editingPostId ? data.post : p))
        );
      }
      resetArticleComposer();
      showToast("Article saved as an unpublished draft");
      return;
    }

    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publishMode: artMode,
        authorId: currentUser.id,
        localityId: artLocalityId,
        category: artCategory,
        headline: artHeadline,
        headlineKn: artHeadlineKn,
        body: artBody,
        bodyKn: artBodyKn,
        sourceAttribution: artSourceAttribution,
        publisherName: artPublisherName,
        sourceUrl: artSourceUrl,
        originalPublishedAt: artOriginalPublishedAt
          ? new Date(`${artOriginalPublishedAt}T10:00:00+05:30`).toISOString()
          : undefined,
        editorialClassification: artEditorialClassification,
        contentLanguage:
          artHeadlineKn.trim() || artBodyKn.trim() ? "bilingual" : "en",
        tags: parsedTags,
        moderationStatus: "draft",
        verificationTier: artVerificationTier,
        isBreaking: artMode === "newsroom" ? artBreaking : false,
        isMoment: false,
        sponsorInfo:
          artMode === "sponsored"
            ? {
                advertiserName: sponsorName || "Karavali Partner",
                disclosure: "Sponsored Local Partner • Paid Notice",
              }
            : undefined,
        media: [
          {
            mediaType: "image",
            url: artImageUrl,
            aspectRatio: "16:9",
            caption: "Official Pethri Studio Dispatch",
          },
        ],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      await loadStudioData();
      if (data.post?.id) {
        resetArticleComposer();
      }
      showToast("Article saved as an unpublished draft");
    } else {
      const err = await res.json();
      showToast(err.error ?? "Unable to save article", "error");
    }
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveArticleDraft();
  };

  const handleQuickPostStatus = async (
    postId: string,
    moderationStatus: "draft" | "rejected" | "archived"
  ) => {
    const res = await fetch(`/api/posts/${postId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moderationStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Unable to update status", "error");
      return;
    }
    if (data.post) {
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post : p)));
    }
    void loadStudioData();
    showToast(`Article status set to ${moderationStatus}`);
  };

  const handleVerifyPostSource = async (postId: string) => {
    const post = posts.find((item) => item.id === postId);
    const res = await fetch(`/api/posts/${postId}/verify-source`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceUrl: sourceUrlByPost[postId] ?? post?.sourceUrl ?? "",
        evidenceNote:
          sourceEvidenceByPost[postId] ?? post?.sourceEvidenceNote ?? "",
        confirmed: sourceReviewConfirmedByPost[postId] === true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Unable to verify article source", "error");
      return;
    }
    if (data.post) {
      setPosts((prev) => prev.map((post) => (post.id === postId ? data.post : post)));
    }
    setSourceReviewConfirmedByPost((prev) => ({ ...prev, [postId]: false }));
    void loadStudioData();
    showToast("Source verification saved; the article remains unpublished.");
  };

  const handlePublishPost = async (postId: string) => {
    const res = await fetch(`/api/posts/${postId}/publish`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Unable to publish article", "error");
      return;
    }
    if (data.post) {
      setPosts((prev) => prev.map((post) => (post.id === postId ? data.post : post)));
    }
    void loadStudioData();
    showToast("Article published after separate source verification.");
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: bizEditingId ? "update_business" : "create_business",
        ...(bizEditingId ? { id: bizEditingId } : {}),
        localityId: bizLocalityId || localities[0]?.id,
        name: bizName,
        category: bizCategory,
        description: bizDescription,
        phone: bizPhone,
        address: bizAddress,
        hours: bizHours,
        isVerified: bizVerified,
        imageUrl: bizImageUrl,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Unable to save directory entry", "error");
      return;
    }
    setBizEditingId(null);
    setBizName("");
    setBizDescription("");
    setBizPhone("");
    setBizAddress("");
    setBizHours("");
    setBizVerified(false);
    await loadStudioData();
    showToast(bizEditingId ? "Directory entry updated" : "Directory entry added");
  };

  const handleDeleteBusiness = async (id: string) => {
    const res = await fetch("/api/directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_business", id }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Unable to remove directory entry", "error");
      return;
    }
    setBusinesses((prev) => prev.filter((b) => b.id !== id));
    showToast("Directory entry removed");
  };

  const handleSampleCleanup = async (mode: "unpublish" | "delete") => {
    const res = await fetch("/api/directory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sample_cleanup", mode }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error ?? "Sample cleanup failed", "error");
      return;
    }
    await loadStudioData();
    showToast(
      mode === "unpublish"
        ? "All sample articles & events unpublished (real content untouched)"
        : "All sample-only records removed (real content & users preserved)"
    );
  };

  const handleReviewTip = async (
    postId: string,
    moderationStatus: ModerationStatus
  ) => {
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "post_review",
        postId,
        moderationStatus,
        moderationNotes: notesByPost[postId] ?? undefined,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post : p)));
      void loadStudioData();
      showToast(`Tip updated: ${moderationStatus}`);
    } else {
      const data = await res.json();
      showToast(data.error ?? "Unable to update tip", "error");
    }
  };

  const handleLogCorrection = async (postId: string) => {
    const summary = correctionByPost[postId]?.trim();
    if (!summary) return;
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "post_correction",
        postId,
        summary,
        correctedBy: currentUser.fullName,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setPosts((prev) => prev.map((p) => (p.id === postId ? data.post : p)));
      setCorrectionByPost((prev) => ({ ...prev, [postId]: "" }));
      showToast("Public correction history updated");
    }
  };

  const handleToggleBroadcast = async (nextLive: boolean) => {
    if (!myPerms.canStartBroadcasts) {
      showToast(
        "Website Manager permission required to operate live broadcasts",
        "error"
      );
      return;
    }
    const res = await fetch("/api/broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_broadcast",
        actorId: currentUser.id,
        isLive: nextLive,
        title: liveTitle,
        summary: liveSummary,
        localityId: liveLocalityId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setBroadcast(data.broadcast);
      showToast(
        nextLive
          ? "Official Pethri Live Broadcast is ON AIR"
          : "Live Broadcast ended",
        "info"
      );
    } else {
      const err = await res.json();
      showToast(err.error ?? "Broadcast update denied", "error");
    }
  };

  const handleUploadOfficialMedia = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (!myPerms.canUploadOfficialMedia) {
      showToast("Upload permission not granted to your role", "error");
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    await handleUploadArticleImage(file);
    e.target.value = "";
  };

  const handlePublishBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evtTitle.trim() || !evtSummary.trim()) return;
    const res = await fetch("/api/directory", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-pethri-actor-id": currentUser.id,
      },
      body: JSON.stringify({
        action: "create_announcement",
        actorId: currentUser.id,
        localityId: artLocalityId,
        title: evtTitle.trim(),
        summary: evtSummary.trim(),
        issuer: evtIssuer.trim(),
        urgency: evtUrgency,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setAnnouncements((prev) => [data.announcement, ...prev]);
      setEvtTitle("");
      setEvtSummary("");
      showToast("Official bulletin published");
    }
  };

  const resetEventForm = () => {
    setEventEditingId(null);
    setEventTitle("");
    setEventDescription("");
    setEventLocalityId(localities[0]?.id ?? "");
    setEventCategory("celebrations");
    setEventStartsAt("");
    setEventEndsAt("");
    setEventVenue("");
    setEventOrganizer("");
    setEventImageUrl("");
    setEventStatus("published");
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myPerms.canManageEvents) {
      showToast("Event management permission required.", "error");
      return;
    }
    const body = {
      localityId: eventLocalityId,
      title: eventTitle.trim(),
      description: eventDescription.trim(),
      category: eventCategory,
      startsAt: new Date(eventStartsAt).toISOString(),
      endsAt: eventEndsAt ? new Date(eventEndsAt).toISOString() : null,
      venue: eventVenue.trim(),
      organizer: eventOrganizer.trim(),
      imageUrl: eventImageUrl.trim() || null,
      status: eventStatus,
    };
    try {
      const response = await fetch("/api/events", {
        method: eventEditingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          eventEditingId ? { eventId: eventEditingId, ...body } : body
        ),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to save event.");
      showToast(eventEditingId ? "Event updated." : "Event created.");
      resetEventForm();
      await loadStudioData();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to save event.",
        "error"
      );
    }
  };

  const handleEditEvent = (event: LocalEvent) => {
    setEventEditingId(event.id);
    setEventTitle(event.title);
    setEventDescription(event.description ?? "");
    setEventLocalityId(event.localityId);
    setEventCategory(event.category);
    setEventStartsAt(new Date(event.startsAt).toISOString().slice(0, 16));
    setEventEndsAt(
      event.endsAt ? new Date(event.endsAt).toISOString().slice(0, 16) : ""
    );
    setEventVenue(event.venue);
    setEventOrganizer(event.organizer);
    setEventImageUrl(event.imageUrl ?? "");
    setEventStatus(event.status === "draft" ? "draft" : "published");
  };

  const handleCancelEvent = async (eventId: string) => {
    try {
      const response = await fetch(`/api/events?id=${encodeURIComponent(eventId)}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to cancel event.");
      showToast("Event cancelled; its record has been retained.");
      await loadStudioData();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to cancel event.",
        "error"
      );
    }
  };

  const handleCivicStatus = async (reportId: string, status: string) => {
    if (!myPerms.canReviewTips) {
      showToast("Civic report review permission required.", "error");
      return;
    }
    try {
      const response = await fetch("/api/civic-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId,
          status,
          resolutionNotes: notesByPost[reportId] ?? "",
          assignedTo: assignmentByReport[reportId] || null,
          officialAcknowledged:
            Boolean(authorityByReport[reportId]?.trim()) &&
            Boolean(referenceByReport[reportId]?.trim()),
          authorityName: authorityByReport[reportId]?.trim() ?? "",
          officialReference: referenceByReport[reportId]?.trim() ?? "",
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to update report.");
      setCivicReports((previous) =>
        previous.map((report) =>
          report.id === reportId
            ? {
                ...report,
                status: data.report.status,
                assignedTo: data.report.assigned_to,
                isPublicVerified: data.report.is_public_verified,
                officialAcknowledgedAt:
                  data.report.official_acknowledged_at,
                authorityName: data.report.authority_name,
                resolutionNotes: notesByPost[reportId] ?? null,
              }
            : report
        )
      );
      showToast("Civic report status updated and recorded.");
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to update report.",
        "error"
      );
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: ContentReport["status"]
  ) => {
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-pethri-actor-id": currentUser.id,
      },
      body: JSON.stringify({
        type: "report_resolve",
        reportId,
        status,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? data.report : r))
      );
      showToast(`Report marked ${status}`);
    }
  };

  const handleStaffRoleUpdate = async (userId: string, role: UserRole) => {
    if (!isManager) return;
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-pethri-actor-id": currentUser.id,
      },
      body: JSON.stringify({
        type: "profile_governance",
        actorId: currentUser.id,
        userId,
        role,
        isVerifiedReporter: role !== "citizen",
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setProfiles((prev) =>
        prev.map((p) => (p.id === userId ? data.profile : p))
      );
      showToast(`Updated ${data.profile.fullName} role`);
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Role update denied", "error");
    }
  };

  const handleStaffSuspension = async (profile: UserProfile) => {
    if (!isManager) return;
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "profile_governance",
        userId: profile.id,
        role: profile.role,
        isVerifiedReporter: profile.isVerifiedReporter,
        isSuspended: !profile.isSuspended,
      }),
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      showToast(error.error ?? "Unable to update staff access.", "error");
      return;
    }
    const data = await res.json();
    setProfiles((previous) =>
      previous.map((item) => (item.id === profile.id ? data.profile : item))
    );
    showToast(profile.isSuspended ? "Staff account reactivated." : "Staff account suspended.");
  };

  const toggleStaffPermission = async (
    userId: string,
    key: keyof StaffPermissions
  ) => {
    const curr = permissionsMap[userId] ?? {
      canPublishArticles: false,
      canUploadOfficialMedia: false,
      canStartBroadcasts: false,
      canPublishBreaking: false,
      canModerateComments: false,
      canManageEvents: false,
      canReviewTips: false,
    };
    const nextVal = !curr[key];
    const res = await fetch("/api/editorial", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "reporter_permissions",
        userId,
        [key]: nextVal,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.reporterPermissions) {
        setPermissionsMap(data.reporterPermissions);
      }
      showToast("Reporter permission updated & logged", "info");
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error ?? "Permission update denied", "error");
    }
  };

  const STUDIO_NAV: {
    id: StudioTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: "overview", label: "Dashboard & Analytics", icon: BarChart3 },
    { id: "articles", label: "Articles & Publishing", icon: Newspaper },
    {
      id: "tips",
      label: "News Tip Inbox",
      icon: Inbox,
      badge: pendingTips.length,
    },
    { id: "media", label: "Official Media Library", icon: ImageIcon },
    { id: "events", label: "Event Management", icon: Calendar },
    { id: "directory", label: "Directory & Sample Data", icon: Store },
    {
      id: "civic",
      label: "Civic Reports",
      icon: AlertTriangle,
      badge: openReports.length,
    },
    { id: "comments", label: "Comment Moderation", icon: MessageSquare },
    { id: "staff", label: "Staff & Permissions", icon: Users },
    { id: "audit", label: "Audit & Governance Logs", icon: Clock },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#17243A] flex flex-col lg:flex-row">
      {loadError && (
        <div role="alert" className="fixed bottom-4 right-4 z-50 max-w-md rounded-2xl border border-[#E3131B]/30 bg-white p-4 text-sm text-[#E3131B] shadow-lg">
          {loadError}
        </div>
      )}
      {/* Studio Sidebar */}
      <aside className="lg:w-72 shrink-0 bg-white text-[#17243A] flex flex-col border-r border-[#E8EDF5]">
        <div className="p-5 border-b border-[#E8EDF5] flex items-center justify-between">
          <div>
            <PethriLogo size="sm" />
            <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-widest text-[#667085]">
              PRIVATE PETHRI STUDIO
            </p>
          </div>
          <Link
            href="/"
            className="rounded-full bg-[#F4F6FA] px-3 py-1 text-[11px] font-bold text-[#123B78] hover:bg-[#E8EDF5]"
          >
            Public Site
          </Link>
        </div>

        {/* Active Staff Role Banner */}
        <div className="mx-4 mt-4 rounded-2xl border border-[#E8EDF5] bg-[#F4F6FA] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold truncate">
              {currentUser.fullName}
            </span>
            <span className=            "rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#123B78]">
              {studioRole}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
            <span
              className={cn(
                "rounded px-1.5 py-0.5",
                myPerms.canPublishArticles
                  ? "bg-[#F4F6FA] text-[#123B78]"
                  : "bg-[#E8EDF5] text-[#667085]"
              )}
            >
              Publish: {myPerms.canPublishArticles ? "ON" : "LOCKED"}
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5",
                myPerms.canUploadOfficialMedia
                  ? "bg-[#F4F6FA] text-[#123B78]"
                  : "bg-[#E8EDF5] text-[#667085]"
              )}
            >
              Media: {myPerms.canUploadOfficialMedia ? "ON" : "LOCKED"}
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5",
                myPerms.canStartBroadcasts
                  ? "bg-[#F4F6FA] text-[#123B78]"
                  : "bg-[#E8EDF5] text-[#667085]"
              )}
            >
              Live: {myPerms.canStartBroadcasts ? "ON" : "LOCKED"}
            </span>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {STUDIO_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition-colors",
                  activeTab === item.id
                    ? "bg-[#F4F6FA] text-[#123B78] border-l-2 border-[#E3131B]"
                    : "text-[#667085] hover:bg-[#F4F6FA] hover:text-[#123B78]"
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                      activeTab === item.id
                        ? "bg-[#E3131B] text-white"
                        : "bg-[#E8EDF5] text-[#667085]"
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

      </aside>

      {/* Studio Main Workspace */}
      <div className="flex-1 p-5 sm:p-8 space-y-6 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8EDF5] pb-4">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#667085]">
              PETHRI NEWSROOM OPERATIONS
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#17243A]">
              {STUDIO_NAV.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>
          {broadcast?.isLive && <AnimatedLiveIndicator label="LIVE ON AIR" />}
        </div>

        {loading ? (
          <div className="h-64 animate-pulse rounded-3xl bg-white border border-[#E8EDF5]" />
        ) : activeTab === "overview" ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5">
                <p className="text-xs font-bold text-[#667085]">
                  Published Articles
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-[#17243A]">
                  {publishedArticles.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E8EDF5] bg-[#F4F6FA] p-5">
                <p className="text-xs font-bold text-[#17243A]">
                  Pending Private Tips
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-[#17243A]">
                  {pendingTips.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5">
                <p className="text-xs font-bold text-[#667085]">
                  Open Civic / User Reports
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-[#17243A]">
                  {openReports.length}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5">
                <p className="text-xs font-bold text-[#667085]">
                  Live Broadcast Viewers
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-[#E3131B]">
                  {broadcast?.isLive ? broadcast.viewerCount : 0}
                </p>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h2 className="font-display text-base font-extrabold text-[#17243A]">
                  Karavali Coverage by Locality
                </h2>
                <div className="space-y-2.5">
                  {localities.slice(0, 6).map((loc) => {
                    const count = posts.filter(
                      (p) => p.localityId === loc.id
                    ).length;
                    const pct = Math.min(100, Math.max(12, count * 22));
                    return (
                      <div key={loc.id} className="space-y-1 text-xs">
                        <div className="flex justify-between font-bold">
                          <span>{loc.name}</span>
                          <span>{count} stories</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#FFFFFF] overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-[#123B78]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-extrabold text-[#17243A]">
                    Latest Tip Inbox
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tips")}
                    className="text-xs font-bold underline"
                  >
                    Open Inbox →
                  </button>
                </div>
                {pendingTips.length === 0 ? (
                  <p className="text-xs text-[#667085]">
                    All private tips have been reviewed.
                  </p>
                ) : (
                  pendingTips.map((tip) => (
                    <div
                      key={tip.id}
                      className="rounded-xl bg-[#FFFFFF] p-3 border border-[#E8EDF5]"
                    >
                      <p className="text-[10px] font-bold uppercase text-[#667085]">
                        {tip.localityName} • @{tip.author.username}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#17243A]">
                        {tip.headline}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "articles" ? (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <form
              onSubmit={handleSaveArticle}
              className="lg:col-span-7 rounded-2xl border border-[#E8EDF5] bg-white p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold text-[#17243A]">
                  {editingPostId ? "Edit Article" : "Article Composer"}
                </h2>
                <div className="flex items-center gap-2">
                  {editingPostId && (
                    <button
                      type="button"
                      onClick={resetArticleComposer}
                      className="rounded-full border border-[#E8EDF5] px-3 py-1 text-[11px] font-bold text-[#667085] hover:text-[#17243A]"
                    >
                      Cancel Edit
                    </button>
                  )}
                  {!myPerms.canPublishArticles && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] px-3 py-1 text-[10px] font-bold text-[#17243A]">
                      <Lock className="h-3 w-3" />
                      Draft Only
                    </span>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setArtMode("newsroom")}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-xs font-bold",
                    artMode === "newsroom"
                      ? "bg-[#123B78] text-white"
                      : "bg-[#FFFFFF] text-[#17243A] border border-[#E8EDF5]"
                  )}
                >
                  Newsroom Article (saved as draft)
                </button>
                <button
                  type="button"
                  onClick={() => setArtMode("sponsored")}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-xs font-bold",
                    artMode === "sponsored"
                      ? "bg-[#17243A] text-white"
                      : "bg-[#FFFFFF] text-[#667085] border border-[#E8EDF5]"
                  )}
                >
                  Sponsored Partner Notice
                </button>
              </div>

              {artMode === "sponsored" && (
                <input
                  type="text"
                  required
                  value={sponsorName}
                  onChange={(e) => setSponsorName(e.target.value)}
                  placeholder="Sponsor / Partner Name *"
                  className="w-full rounded-xl border border-[#E8EDF5] px-3.5 py-2.5 text-xs outline-none"
                />
              )}

              <input
                type="text"
                required
                value={artHeadline}
                onChange={(e) => setArtHeadline(e.target.value)}
                placeholder="Article Headline (English) *"
                className="w-full rounded-xl border border-[#E8EDF5] px-3.5 py-2.5 text-sm outline-none focus:border-[#0E2F60]"
              />

              <input
                type="text"
                value={artHeadlineKn}
                onChange={(e) => setArtHeadlineKn(e.target.value)}
                placeholder="ಶೀರ್ಷಿಕೆ — Article Headline (Kannada, optional)"
                className="w-full rounded-xl border border-[#E8EDF5] px-3.5 py-2 text-sm outline-none focus:border-[#0E2F60]"
              />

              <textarea
                rows={5}
                required
                value={artBody}
                onChange={(e) => setArtBody(e.target.value)}
                placeholder="Write verified journalism copy (English summary)..."
                className="w-full rounded-xl border border-[#E8EDF5] px-3.5 py-2.5 text-sm outline-none focus:border-[#0E2F60]"
              />

              <textarea
                rows={4}
                value={artBodyKn}
                onChange={(e) => setArtBodyKn(e.target.value)}
                placeholder="ಕನ್ನಡ ಸಾರಾಂಶ — Kannada summary translation (optional)..."
                className="w-full rounded-xl border border-[#E8EDF5] px-3.5 py-2 text-sm outline-none focus:border-[#0E2F60]"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={artPublisherName}
                  onChange={(e) => setArtPublisherName(e.target.value)}
                  placeholder="Original publisher (e.g. The Hindu, NMPA, IMD)"
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none focus:border-[#0E2F60]"
                />
                <input
                  type="url"
                  value={artSourceUrl}
                  onChange={(e) => setArtSourceUrl(e.target.value)}
                  placeholder="Direct source article URL (verification required)"
                  disabled={Boolean(editingPostId)}
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none focus:border-[#0E2F60]"
                />
              </div>
              {editingPostId && (
                <p className="text-[11px] text-[#667085]">
                  Change or verify this source in the Review Queue; saving edits never verifies it.
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={artSourceAttribution}
                  onChange={(e) => setArtSourceAttribution(e.target.value)}
                  placeholder="Byline / attribution note"
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none focus:border-[#0E2F60]"
                />
                <input
                  type="date"
                  aria-label="Original source publication date"
                  value={artOriginalPublishedAt}
                  onChange={(e) => setArtOriginalPublishedAt(e.target.value)}
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none focus:border-[#0E2F60]"
                />
                <select
                  aria-label="Editorial classification"
                  value={artEditorialClassification}
                  onChange={(e) =>
                    setArtEditorialClassification(
                      e.target.value as EditorialClassification
                    )
                  }
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-semibold outline-none"
                >
                  <option value="REAL">REAL classification (source verification still required)</option>
                  <option value="UNVERIFIED">UNVERIFIED (needs source review)</option>
                </select>
              </div>

              <input
                type="text"
                value={artTags}
                onChange={(e) => setArtTags(e.target.value)}
                placeholder="Tags (comma-separated, e.g. mangaluru, port, civic)"
                className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none focus:border-[#0E2F60]"
              />

              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={artCategory}
                  onChange={(e) =>
                    setArtCategory(e.target.value as PostCategory)
                  }
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-semibold outline-none"
                >
                  {(Object.keys(CATEGORY_META) as PostCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_META[k].label}
                    </option>
                  ))}
                </select>
                <select
                  value={artLocalityId}
                  onChange={(e) => setArtLocalityId(e.target.value)}
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-semibold outline-none"
                >
                  {localities.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <select
                  value={artVerificationTier}
                  disabled
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-semibold outline-none"
                >
                  <option value="verified" disabled>Verified — set only by Verify Source</option>
                  <option value="reviewed">Reviewed Report</option>
                  <option value="community">Community / Sample</option>
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 items-center">
                <select
                  value={artImageUrl}
                  onChange={(e) => setArtImageUrl(e.target.value)}
                  className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs font-semibold outline-none"
                >
                  {mediaLibrary.map((m) => (
                    <option key={m.id} value={m.url}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#0E2F60]/50 bg-[#F4F6FA]/60 px-3 py-2 text-xs font-bold text-[#123B78] hover:bg-[#F4F6FA]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingImage ? "Uploading..." : "Upload Image"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingImage}
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadArticleImage(file);
                    }}
                  />
                </label>
              </div>

              {artMode === "newsroom" && (
                <label className="flex items-center gap-2 text-xs font-bold text-[#17243A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={artBreaking}
                    onChange={(e) => setArtBreaking(e.target.checked)}
                    className="accent-[#123B78]"
                  />
                  Mark as Official Breaking News
                </label>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setArtPreviewOpen((v) => !v)}
                  className="rounded-full border border-[#E8EDF5] bg-[#FFFFFF] px-4 py-2 text-xs font-bold text-[#17243A] hover:border-[#0E2F60]"
                >
                  {artPreviewOpen ? "Hide Preview" : "Preview"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveArticleDraft()}
                  className="rounded-full border border-[#E8EDF5] bg-[#FFFFFF] px-4 py-2 text-xs font-bold text-[#17243A] hover:border-[#17243A]"
                >
                  Save as Draft / Unpublish
                </button>
                <button
                  type="submit"
                  disabled={!myPerms.canPublishArticles}
                  className="rounded-full bg-[#123B78] px-6 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                >
                    {myPerms.canPublishArticles ? "Save as Draft" : "Draft Saving Locked"}
                </button>
              </div>

              {artPreviewOpen && (
                <div className="mt-4 rounded-2xl border border-[#E8EDF5] bg-[#F4F6FA] p-4 space-y-2.5">
                  <p className="font-mono text-[10px] font-bold uppercase text-[#123B78]">
                    Article Preview · {artEditorialClassification} · {artVerificationTier}
                  </p>
                  <img
                    src={artImageUrl}
                    alt={artHeadline || "Preview"}
                    className="h-44 w-full rounded-xl object-cover"
                  />
                  <h3 className="font-editorial text-2xl text-[#17243A]">
                    {artHeadline || "Headline preview"}
                  </h3>
                  {artHeadlineKn && (
                    <h4 className="font-display text-base font-bold text-[#123B78]">
                      {artHeadlineKn}
                    </h4>
                  )}
                  <p className="text-xs leading-relaxed text-[#667085] whitespace-pre-line">
                    {artBody || "Article body preview..."}
                  </p>
                  {artBodyKn && (
                    <p className="text-xs leading-relaxed text-[#667085] border-t border-[#E8EDF5] pt-2 whitespace-pre-line">
                      {artBodyKn}
                    </p>
                  )}
                  {(artPublisherName || artSourceAttribution || artSourceUrl) && (
                    <div className="text-[11px] font-semibold text-[#123B78] space-y-1">
                      {(artPublisherName || artSourceAttribution) && (
                        <p>
                          Publisher / Attribution:{" "}
                          {artPublisherName || artSourceAttribution}
                        </p>
                      )}
                      {artSourceUrl && (
                        <a
                          href={artSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {artSourceUrl}
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </form>

            {/* Manage Articles (Real vs Unverified vs Sample, Edit, Publish/Unpublish, Reject, Archive) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-extrabold text-[#17243A]">
                    Manage Articles ({posts.length})
                  </h3>
                  <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                    {(["all", "real", "unverified", "sample"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setArtOriginFilter(f)}
                        className={cn(
                          "rounded-full px-2.5 py-1 uppercase border",
                          artOriginFilter === f
                            ? "bg-[#17243A] border-[#17243A] text-white"
                            : "bg-white border-[#E8EDF5] text-[#667085]"
                        )}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-120 space-y-2.5 overflow-y-auto pr-1">
                  {posts
                    .filter((p) => {
                      const classification =
                        p.editorialClassification ??
                        (p.contentOrigin === "sample" ? "SAMPLE" : "REAL");
                      if (artOriginFilter === "all") return true;
                      if (artOriginFilter === "sample") {
                        return (
                          classification === "SAMPLE" ||
                          p.contentOrigin === "sample"
                        );
                      }
                      if (artOriginFilter === "unverified") {
                        return classification === "UNVERIFIED";
                      }
                      return (
                        classification === "REAL" &&
                        p.contentOrigin !== "sample"
                      );
                    })
                    .map((p) => {
                      const classification =
                        p.editorialClassification ??
                        (p.contentOrigin === "sample" ? "SAMPLE" : "REAL");
                      const publishBlockReason =
                        getStudioPostPublishBlockReason(p);
                      return (
                        <div
                          key={p.id}
                          className="rounded-xl border border-[#E8EDF5] p-3 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase",
                                  classification === "SAMPLE"
                                    ? "bg-amber-100 text-amber-800"
                                    : classification === "UNVERIFIED"
                                      ? "bg-orange-100 text-orange-800"
                                      : "bg-[#F4F6FA] text-[#123B78]"
                                )}
                              >
                                {classification}
                              </span>
                              {p.headlineKn && p.bodyKn && (
                                <span className="rounded-full bg-[#F4F6FA] border border-[#E8EDF5] px-1.5 py-0.5 text-[9px] font-bold text-[#667085]">
                                  EN+KN
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[10px] uppercase text-[#667085]">
                              {p.moderationStatus} · {p.verificationTier}
                            </span>
                          </div>
                          <p className="font-bold text-[#17243A] line-clamp-2">
                            {p.headline}
                          </p>
                          {(p.publisherName || p.sourceUrl) && (
                            <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#667085]">
                              {p.publisherName && (
                                <span className="font-semibold text-[#17243A]">
                                  {p.publisherName}
                                </span>
                              )}
                              {p.sourceUrl && (
                                <a
                                  href={p.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-bold text-[#0E2F60] hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Source
                                </a>
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleLoadPostIntoEditor(p)}
                              className="rounded-full border border-[#E8EDF5] px-2.5 py-1 text-[10px] font-bold text-[#17243A] hover:border-[#0E2F60]"
                            >
                              Edit
                            </button>
                            {p.moderationStatus === "approved" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleQuickPostStatus(p.id, "draft")
                                }
                                className="rounded-full border border-[#E8EDF5] px-2.5 py-1 text-[10px] font-bold text-[#667085] hover:text-[#17243A]"
                              >
                                Unpublish
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={
                                  !myPerms.canPublishArticles ||
                                  Boolean(publishBlockReason) ||
                                  !["draft", "pending"].includes(p.moderationStatus) ||
                                  p.contentOrigin === "sample"
                                }
                                title={publishBlockReason ?? undefined}
                                onClick={() => void handlePublishPost(p.id)}
                                className="rounded-full bg-[#123B78] px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                              >
                                Approve &amp; Publish
                              </button>
                            )}
                            {p.moderationStatus !== "rejected" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleQuickPostStatus(p.id, "rejected")
                                }
                                className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-bold text-red-700"
                              >
                                Reject
                              </button>
                            )}
                            {p.moderationStatus !== "archived" && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleQuickPostStatus(p.id, "archived")
                                }
                                className="rounded-full border border-[#E3131B]/30 px-2.5 py-1 text-[10px] font-bold text-[#E3131B]"
                              >
                                Archive
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-extrabold text-[#17243A]">
                  Log Correction on Published Story
                </h3>
                {publishedArticles.slice(0, 3).map((p) => (
                  <div
                    key={p.id}
                    className="border-b border-[#E8EDF5] pb-3 last:border-b-0 space-y-2"
                  >
                    <p className="text-xs font-bold text-[#17243A] line-clamp-1">
                      {p.headline}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={correctionByPost[p.id] ?? ""}
                        onChange={(e) =>
                          setCorrectionByPost((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                        placeholder="Correction summary..."
                        className="flex-1 rounded-lg border border-[#E8EDF5] px-2.5 py-1.5 text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleLogCorrection(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#123B78] px-3 py-1.5 text-[11px] font-bold text-white"
                      >
                        <FileEdit className="h-3 w-3" />
                        Log
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === "tips" ? (
          <div className="space-y-4">
            {myPerms.canReviewTips && (
              <section className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#17243A]">
                      Reader News Tips Inbox ({newsTips.length})
                    </h2>
                    <p className="text-xs text-[#667085]">
                      Private submissions and evidence are visible only to authorised tip reviewers.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadNewsTips()}
                    className="rounded-full border border-[#E8EDF5] px-3 py-1.5 text-xs font-bold text-[#17243A]"
                  >
                    Refresh
                  </button>
                </div>
                {newsTipsLoading ? (
                  <p className="text-xs text-[#667085]">Loading news tips…</p>
                ) : newsTips.length === 0 ? (
                  <p className="rounded-xl bg-[#F4F6FA] p-4 text-xs text-[#667085]">
                    No reader news tips are awaiting review.
                  </p>
                ) : (
                  newsTips.map((tip) => (
                    <article
                      key={tip.id}
                      className="rounded-xl border border-[#E8EDF5] bg-[#F4F6FA] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10px] font-bold uppercase text-[#667085]">
                          {tip.localityName} · {tip.status.replace(/_/g, " ")}
                        </p>
                        {tip.convertedPostId && (
                          <span className="text-[10px] font-semibold text-emerald-700">
                            Draft created
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[#17243A]">
                        {tip.headline}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#667085]">
                        {tip.details}
                      </p>
                      {tip.approxLandmark && (
                        <p className="text-[11px] text-[#667085]">
                          Approximate location: {tip.approxLandmark}
                        </p>
                      )}
                      {tip.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {tip.attachments.map((attachment) =>
                            attachment.signedUrl ? (
                              <a
                                key={attachment.id}
                                href={attachment.signedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-[#123B78] underline"
                              >
                                {attachment.fileName}
                              </a>
                            ) : (
                              <span
                                key={attachment.id}
                                className="text-[11px] text-[#667085]"
                              >
                                {attachment.fileName} (unavailable)
                              </span>
                            )
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          disabled={tip.status === "accepted"}
                          onClick={() =>
                            void handleNewsTipAction(tip.id, "accepted")
                          }
                          className="rounded-full bg-[#123B78] px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={tip.status === "rejected"}
                          onClick={() =>
                            void handleNewsTipAction(tip.id, "rejected")
                          }
                          className="rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 disabled:opacity-40"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(tip.convertedPostId)}
                          onClick={() =>
                            void handleNewsTipAction(tip.id, "convert_to_draft")
                          }
                          className="rounded-full border border-[#E8EDF5] px-3.5 py-1.5 text-xs font-bold text-[#17243A] disabled:opacity-40"
                        >
                          Convert to Draft
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </section>
            )}
            <h2 className="font-display text-base font-extrabold text-[#17243A]">
              Submitted Article Review Queue ({posts.length})
            </h2>
            {posts.map((post) => {
              const publishBlockReason =
                getStudioPostPublishBlockReason(post);
              return (
              <div
                key={post.id}
                className="rounded-2xl border border-[#E8EDF5] bg-white p-5"
              >
                <div className="grid gap-5 lg:grid-cols-12">
                  {post.media[0] && (
                    <div className="lg:col-span-4 overflow-hidden rounded-xl bg-[#FFFFFF]">
                      <img
                        src={post.media[0].url}
                        alt={post.headline}
                        className="h-44 w-full object-cover"
                      />
                    </div>
                  )}
                  <div
                    className={cn(
                      "space-y-3",
                      post.media[0] ? "lg:col-span-8" : "lg:col-span-12"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#17243A]">
                          {post.moderationStatus}
                        </span>
                        <span className="font-bold text-[#17243A]">
                          {post.localityName}
                        </span>
                        <span className="text-[#667085]">
                          • @{post.author.username} •{" "}
                          <RelativeTime iso={post.createdAt} />
                        </span>
                      </div>
                      <VerificationBadge tier={post.verificationTier} />
                    </div>

                    <h2 className="font-editorial text-2xl text-[#17243A]">
                      {post.headline}
                    </h2>
                    <p className="text-xs leading-relaxed text-[#667085]">
                      {post.body}
                    </p>

                    <input
                      type="text"
                      value={notesByPost[post.id] ?? post.moderationNotes ?? ""}
                      onChange={(e) =>
                        setNotesByPost((prev) => ({
                          ...prev,
                          [post.id]: e.target.value,
                        }))
                      }
                      placeholder="Editorial note (used for rejection or review)..."
                      className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                    />

                    <div className="space-y-2 rounded-xl border border-[#E8EDF5] bg-[#F4F6FA] p-3">
                      <p className="text-xs font-extrabold text-[#17243A]">
                        Stage 1 · Verify the source
                      </p>
                      <input
                        type="url"
                        value={sourceUrlByPost[post.id] ?? post.sourceUrl ?? ""}
                        onChange={(e) =>
                          setSourceUrlByPost((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        placeholder="Direct HTTPS article permalink (not a homepage)"
                        className="w-full rounded-lg border border-[#E8EDF5] bg-white px-3 py-2 text-xs outline-none"
                      />
                      {isDirectSourceArticleUrl(
                        sourceUrlByPost[post.id] ?? post.sourceUrl
                      ) && (
                        <a
                          href={
                            sourceUrlByPost[post.id] ?? post.sourceUrl ?? ""
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 break-all text-[11px] font-semibold text-[#0E2F60] underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          Open direct source article
                        </a>
                      )}
                      <textarea
                        rows={3}
                        value={
                          sourceEvidenceByPost[post.id] ??
                          post.sourceEvidenceNote ??
                          ""
                        }
                        onChange={(e) =>
                          setSourceEvidenceByPost((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        placeholder="Explain which key claims the source supports (at least 20 characters)."
                        className="w-full rounded-lg border border-[#E8EDF5] bg-white px-3 py-2 text-xs outline-none"
                      />
                      <label className="flex items-start gap-2 text-[11px] leading-relaxed text-[#667085]">
                        <input
                          type="checkbox"
                          checked={sourceReviewConfirmedByPost[post.id] === true}
                          onChange={(e) =>
                            setSourceReviewConfirmedByPost((prev) => ({
                              ...prev,
                              [post.id]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 accent-[#123B78]"
                        />
                        I opened the direct article and confirmed it supports the article’s key claims.
                      </label>
                      <button
                        type="button"
                        disabled={
                          !canVerifySources ||
                          post.moderationStatus === "approved" ||
                          !["draft", "pending"].includes(post.moderationStatus) ||
                          post.contentOrigin === "sample"
                        }
                        onClick={() => void handleVerifyPostSource(post.id)}
                        className="rounded-full border border-[#123B78] px-3.5 py-1.5 text-xs font-bold text-[#123B78] disabled:opacity-40"
                      >
                        Verify Source · Keep Unpublished
                      </button>
                      {post.verifiedBy && post.verifiedAt && (
                        <p className="text-[10px] font-semibold text-emerald-700">
                          Source verified at{" "}
                          {new Date(post.verifiedAt).toLocaleString()}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={
                          !myPerms.canPublishArticles ||
                          post.moderationStatus === "approved" ||
                          !["draft", "pending"].includes(post.moderationStatus) ||
                          Boolean(publishBlockReason)
                        }
                        title={publishBlockReason ?? undefined}
                        onClick={() => void handlePublishPost(post.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#123B78] px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleReviewTip(post.id, "rejected")
                        }
                        disabled={post.moderationStatus === "rejected"}
                        className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        ) : activeTab === "media" ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#17243A]">
                  Official Newsroom Media Library
                </h2>
                <p className="text-xs text-[#667085]">
                  {myPerms.canUploadOfficialMedia
                    ? "Upload verified field photography for articles and broadcasts."
                    : "Locked: Website Manager has not granted official media upload permission to your Reporter account."}
                </p>
              </div>
              <label
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold transition-opacity",
                  myPerms.canUploadOfficialMedia
                    ? "cursor-pointer bg-[#123B78] text-white hover:opacity-90"
                    : "cursor-not-allowed bg-[#FFFFFF] text-[#667085]"
                )}
              >
                <Upload className="h-4 w-4" />
                <span>
                  {myPerms.canUploadOfficialMedia
                    ? "Upload Official Media"
                    : "Upload Locked"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={!myPerms.canUploadOfficialMedia}
                  onChange={handleUploadOfficialMedia}
                  className="hidden"
                />
              </label>
            </div>

            {mediaLoadError && (
              <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {mediaLoadError}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {mediaLibrary.map((item) => (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-[#E8EDF5] bg-white"
                >
                  <img
                    src={item.url}
                    alt={item.label}
                    className="h-44 w-full object-cover"
                  />
                  <div className="p-4 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#17243A]">
                        {item.label}
                      </p>
                      <p className="text-[10px] text-[#667085]">{item.tag}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setArtImageUrl(item.url);
                          setActiveTab("articles");
                          showToast("Selected media for article composer");
                        }}
                        className="rounded-full bg-[#F4F6FA] px-3 py-1 text-[10px] font-bold text-[#17243A]"
                      >
                        Use
                      </button>
                      {item.assetId &&
                        myPerms.canUploadOfficialMedia &&
                        (isManager || item.ownerId === currentUser.id) && (
                          <button
                            type="button"
                            disabled={(item.usageCount ?? 0) > 0}
                            title={
                              (item.usageCount ?? 0) > 0
                                ? "Remove this asset from its articles first."
                                : "Delete uploaded media"
                            }
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Delete this uploaded media asset?"
                                )
                              ) {
                                void handleDeleteMedia(item.assetId!);
                              }
                            }}
                            className="rounded-full border border-red-200 px-3 py-1 text-[10px] font-bold text-red-700 disabled:opacity-40"
                          >
                            Delete
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : activeTab === "events" ? (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-base font-extrabold text-[#17243A]">
                Scheduled Karavali Events ({events.length})
              </h2>
              {events.map((evt) => (
                <div
                  key={evt.id}
                  className="rounded-2xl border border-[#E8EDF5] bg-white p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#667085]">
                      {evt.localityName} • {evt.venue}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#17243A]">
                      {evt.title}
                    </p>
                    <p className="mt-1 text-xs text-[#667085]">
                      {evt.organizer} • {evt.rsvpCount} RSVPs •{" "}
                      {new Intl.DateTimeFormat(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(evt.startsAt))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#F4F6FA] px-3 py-1 text-[10px] font-bold capitalize text-[#17243A]">
                      {evt.status ?? "published"}
                    </span>
                    <button
                      type="button"
                      disabled={!myPerms.canManageEvents}
                      onClick={() => handleEditEvent(evt)}
                      className="rounded-full border border-[#E8EDF5] px-3 py-1 text-[10px] font-bold text-[#17243A] disabled:opacity-40"
                    >
                      Edit
                    </button>
                    {evt.status !== "cancelled" && (
                      <button
                        type="button"
                        disabled={!myPerms.canManageEvents}
                        onClick={() => handleCancelEvent(evt.id)}
                        className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-[10px] font-bold text-red-700 disabled:opacity-40"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <h3 className="pt-2 font-display text-sm font-extrabold text-[#17243A]">
                Published Civic Bulletins ({announcements.length})
              </h3>
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-[#E8EDF5] bg-white p-4"
                >
                  <p className="text-[10px] font-bold uppercase text-[#667085]">
                    {a.localityName} • {a.urgency}
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#17243A]">
                    {a.title}
                  </p>
                  <p className="mt-1 text-xs text-[#667085]">{a.summary}</p>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <form
                onSubmit={handleSaveEvent}
                className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3"
              >
                <h2 className="font-display text-base font-extrabold text-[#17243A]">
                  {eventEditingId ? "Edit Local Event" : "Create Local Event"}
                </h2>
                {!myPerms.canManageEvents && (
                  <p className="text-xs text-[#667085]">
                    Event management permission has not been granted to your account.
                  </p>
                )}
                <input required value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} placeholder="Event title" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <textarea required rows={3} value={eventDescription} onChange={(e) => setEventDescription(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <select required value={eventLocalityId} onChange={(e) => setEventLocalityId(e.target.value)} className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs">
                  <option value="">Select locality</option>
                  {localities.map((locality) => <option key={locality.id} value={locality.id}>{locality.name}</option>)}
                </select>
                <select value={eventCategory} onChange={(e) => setEventCategory(e.target.value as PostCategory)} className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs">
                  {(Object.keys(CATEGORY_META) as PostCategory[]).map((category) => <option key={category} value={category}>{CATEGORY_META[category].label}</option>)}
                </select>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-[11px] font-bold text-[#667085]">Starts
                    <input type="datetime-local" required value={eventStartsAt} onChange={(e) => setEventStartsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs" />
                  </label>
                  <label className="text-[11px] font-bold text-[#667085]">Ends (optional)
                    <input type="datetime-local" value={eventEndsAt} onChange={(e) => setEventEndsAt(e.target.value)} className="mt-1 w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs" />
                  </label>
                </div>
                <input required value={eventVenue} onChange={(e) => setEventVenue(e.target.value)} placeholder="Venue" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <input required value={eventOrganizer} onChange={(e) => setEventOrganizer(e.target.value)} placeholder="Organiser" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <input type="url" value={eventImageUrl} onChange={(e) => setEventImageUrl(e.target.value)} placeholder="Cover image URL (optional)" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <select value={eventStatus} onChange={(e) => setEventStatus(e.target.value as "draft" | "published")} className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs">
                  <option value="draft">Save as draft</option>
                  <option value="published">Publish event</option>
                </select>
                <div className="flex gap-2">
                  <button type="submit" disabled={!myPerms.canManageEvents} className="flex-1 rounded-full bg-[#123B78] py-2.5 text-xs font-extrabold text-white disabled:opacity-40">
                    {eventEditingId ? "Save Changes" : "Save Event"}
                  </button>
                  {eventEditingId && <button type="button" onClick={resetEventForm} className="rounded-full border border-[#E8EDF5] px-4 py-2 text-xs font-bold">Cancel edit</button>}
                </div>
              </form>
              <form onSubmit={handlePublishBulletin} className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-extrabold text-[#17243A]">Publish Civic Bulletin</h3>
                <input type="text" required value={evtTitle} onChange={(e) => setEvtTitle(e.target.value)} placeholder="Notice title" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <textarea rows={3} required value={evtSummary} onChange={(e) => setEvtSummary(e.target.value)} placeholder="Notice details" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <input type="text" required value={evtIssuer} onChange={(e) => setEvtIssuer(e.target.value)} placeholder="Issuer" className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none" />
                <select value={evtUrgency} onChange={(e) => setEvtUrgency(e.target.value as "notice" | "advisory" | "urgent")} className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none">
                  <option value="notice">Notice</option><option value="advisory">Advisory</option><option value="urgent">Urgent Alert</option>
                </select>
                <button type="submit" className="w-full rounded-full bg-[#123B78] py-2.5 text-xs font-extrabold text-white">Publish Bulletin</button>
              </form>
            </div>
          </div>
        ) : activeTab === "directory" ? (
          <div className="space-y-6">
            {/* Safe Sample-to-Real Content Transition Panel */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  Pre-Launch Sample Transition
                </p>
                <h2 className="font-display text-base font-extrabold text-[#17243A]">
                  Manage Sample Content Safely
                </h2>
                <p className="mt-1 text-xs text-[#667085]">
                  Unpublish or remove only records marked <span className="font-mono font-bold">SAMPLE</span>. Real articles, real users, comments, and bookmarks are never modified.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSampleCleanup("unpublish")}
                  className="rounded-full border border-[#17243A] bg-white px-4 py-2 text-xs font-bold text-[#17243A] hover:bg-[#17243A] hover:text-white transition-colors"
                >
                  Unpublish All Sample Content
                </button>
                <button
                  type="button"
                  onClick={() => void handleSampleCleanup("delete")}
                  className="rounded-full bg-[#E3131B] px-4 py-2 text-xs font-bold text-white hover:bg-[#b83b24] transition-colors"
                >
                  Delete Sample-Only Records
                </button>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <form
                onSubmit={handleSaveBusiness}
                className="lg:col-span-5 rounded-2xl border border-[#E8EDF5] bg-white p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-extrabold text-[#17243A]">
                    {bizEditingId ? "Edit Business Listing" : "Add Directory Listing"}
                  </h3>
                  {bizEditingId && (
                    <button
                      type="button"
                      onClick={() => setBizEditingId(null)}
                      className="text-xs font-bold text-[#667085] underline"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  placeholder="Business Name *"
                  className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={bizCategory}
                    onChange={(e) => setBizCategory(e.target.value)}
                    placeholder="Category *"
                    className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                  />
                  <select
                    value={bizLocalityId || localities[0]?.id || ""}
                    onChange={(e) => setBizLocalityId(e.target.value)}
                    className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                  >
                    {localities.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  required
                  value={bizDescription}
                  onChange={(e) => setBizDescription(e.target.value)}
                  placeholder="Description *"
                  className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                />
                <input
                  type="text"
                  required
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  placeholder="Address *"
                  className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={bizPhone}
                    onChange={(e) => setBizPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                  />
                  <input
                    type="text"
                    value={bizHours}
                    onChange={(e) => setBizHours(e.target.value)}
                    placeholder="Hours (e.g. 9 AM – 8 PM)"
                    className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-[#17243A]">
                  <input
                    type="checkbox"
                    checked={bizVerified}
                    onChange={(e) => setBizVerified(e.target.checked)}
                    className="accent-[#123B78]"
                  />
                  Verified Local Business
                </label>
                <button
                  type="submit"
                  className="w-full rounded-full bg-[#123B78] py-2.5 text-xs font-extrabold text-white hover:bg-[#0E2F60]"
                >
                  {bizEditingId ? "Update Listing" : "Add Business"}
                </button>
              </form>

              <div className="lg:col-span-7 rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-extrabold text-[#17243A]">
                  Business Directory ({businesses.length})
                </h3>
                <div className="max-h-125 space-y-2.5 overflow-y-auto pr-1">
                  {businesses.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8EDF5] p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 font-mono text-[9px] font-bold uppercase",
                              b.contentOrigin === "sample"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-[#F4F6FA] text-[#123B78]"
                            )}
                          >
                            {b.contentOrigin === "sample" ? "SAMPLE" : "REAL"}
                          </span>
                          <span className="font-bold text-[#17243A] truncate">
                            {b.name}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-[#667085]">
                          {b.localityName} · {b.category} · {b.address}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setBizEditingId(b.id);
                            setBizName(b.name);
                            setBizCategory(b.category);
                            setBizLocalityId(b.localityId);
                            setBizDescription(b.description);
                            setBizPhone(b.phone);
                            setBizAddress(b.address);
                            setBizHours(b.hours);
                            setBizVerified(b.isVerified);
                            setBizImageUrl(b.imageUrl ?? "/images/photos/pethri-town.jpg");
                          }}
                          className="rounded-full border border-[#E8EDF5] px-3 py-1 text-[10px] font-bold text-[#17243A]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBusiness(b.id)}
                          className="rounded-full border border-[#E3131B]/30 px-3 py-1 text-[10px] font-bold text-[#E3131B]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === "audit" ? (
          <div className="space-y-6">
            <div className="rounded-2xl border border-[#E8EDF5] bg-white p-6">
              <div className="flex items-center justify-between pb-3 border-b border-[#E8EDF5]">
                <div>
                  <h2 className="font-display text-base font-extrabold text-[#17243A]">
                    Security &amp; Publishing Audit Trail
                  </h2>
                  <p className="text-xs text-[#667085]">
                    Immutable audit records of all editorial operations, staff permission changes, and publishing events.
                  </p>
                </div>
                <span className="rounded-full bg-[#F4F6FA] px-3 py-1 font-mono text-[10px] font-extrabold text-[#123B78]">
                  {auditLogs.length} Records
                </span>
              </div>

              {auditLogs.length === 0 ? (
                <p className="mt-4 text-xs text-[#667085]">
                  No audit log entries recorded yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#E8EDF5]">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-3 first:pt-0 last:pb-0 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase rounded bg-[#FFFFFF] px-2 py-0.5 text-[#123B78] border border-[#E8EDF5]">
                            {log.action}
                          </span>
                          <span className="font-bold text-[#17243A]">
                            {log.entityTable} • ID: {String(log.entityId).slice(0, 16)}
                          </span>
                        </div>
                        <p className="text-[#667085] text-[11px]">
                          {log.summary || JSON.stringify(log.metadata || {})}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono text-[10px] text-[#667085]">
                          <RelativeTime iso={log.createdAt} />
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
              <h3 className="font-display text-sm font-extrabold text-[#17243A]">
                Editorial Verification &amp; Status History ({moderationLogs.length})
              </h3>
              {moderationLogs.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  No source verification or publication actions recorded.
                </p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {moderationLogs.map((entry) => (
                    <div
                      key={String(entry.id)}
                      className="rounded-xl border border-[#E8EDF5] p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold uppercase text-[#123B78]">
                          {String(entry.action ?? "editorial action")}
                        </span>
                        <span className="font-mono text-[10px] text-[#667085]">
                          {entry.createdAt ? (
                            <RelativeTime iso={String(entry.createdAt)} />
                          ) : null}
                        </span>
                      </div>
                      <p className="text-[#667085]">
                        Post {String(entry.targetId ?? "")} · actor{" "}
                        {String(entry.moderatorRole ?? "staff")} ·{" "}
                        {String(entry.previousStatus ?? "—")} →{" "}
                        {String(entry.newStatus ?? "—")}
                      </p>
                      {typeof entry.sourceUrl === "string" && (
                        <a
                          href={entry.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all font-semibold text-[#0E2F60] underline"
                        >
                          {entry.sourceUrl}
                        </a>
                      )}
                      {typeof entry.evidenceNote === "string" && (
                        <p className="text-[#667085]">{entry.evidenceNote}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-extrabold text-[#17243A]">
                  Permission Grant History ({permissionHistory.length})
                </h3>
                {permissionHistory.length === 0 ? (
                  <p className="text-xs text-[#667085]">No permission changes recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {permissionHistory.map((ph) => (
                      <div
                        key={ph.id}
                        className="rounded-xl bg-[#FFFFFF] p-3 border border-[#E8EDF5] text-xs space-y-1"
                      >
                        <p className="font-bold text-[#17243A]">{ph.summary}</p>
                        <p className="text-[10px] text-[#667085] font-mono">
                          <RelativeTime iso={ph.createdAt} />
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                <h3 className="font-display text-sm font-extrabold text-[#17243A]">
                  Article Revision &amp; Review Logs ({articleRevisions.length})
                </h3>
                {articleRevisions.length === 0 ? (
                  <p className="text-xs text-[#667085]">No article revisions recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {articleRevisions.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl bg-[#FFFFFF] p-3 border border-[#E8EDF5] text-xs space-y-1"
                      >
                        <p className="font-bold text-[#17243A]">{rev.headline}</p>
                        <p className="text-[11px] text-[#667085]">
                          Rev #{rev.revisionNumber} • Status: {rev.moderationStatus} • Tier: {rev.verificationTier}
                        </p>
                        <p className="text-[10px] text-[#667085] font-mono">
                          <RelativeTime iso={rev.createdAt} />
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "civic" ? (
          <div className="space-y-4">
            <section className="space-y-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-[#17243A]">
                  Private Civic Reports ({civicReports.length})
                </h2>
                <p className="text-xs text-[#667085]">
                  Reports are private. “Verified” means checked by Pethri; “Forwarded” does not imply official acknowledgement.
                </p>
              </div>
              {myPerms.canReviewTips ? (
                civicReports.map((report) => {
                  const nextStatus: Record<string, string> = {
                    submitted: "under_review",
                    open: "under_review",
                    under_review: "verified",
                    triaged: "verified",
                    verified: "forwarded",
                    forwarded: "in_progress",
                    in_progress: "resolved",
                  };
                  const next = nextStatus[report.status];
                  return (
                  <article key={report.id} className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase text-[#123B78]">{report.localityName}</p>
                        <h3 className="mt-1 text-sm font-extrabold text-[#17243A]">{report.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#667085]">{report.description}</p>
                      </div>
                      <span className="rounded-full bg-[#F4F6FA] px-3 py-1 text-[10px] font-extrabold capitalize text-[#123B78]">{report.status.replaceAll("_", " ")}</span>
                    </div>
                    {report.isPublicVerified && <p className="text-xs font-bold text-[#123B78]">Pethri editorial verification recorded.</p>}
                    {report.officialAcknowledgedAt && <p className="text-xs font-bold text-[#123B78]">Official acknowledgement confirmed by {report.authorityName}.</p>}
                    {report.attachments.map((attachment) => (
                      <a key={attachment.id} href={attachment.url} target="_blank" rel="noreferrer" className="mr-2 inline-flex rounded-full border border-[#E8EDF5] px-3 py-1 text-[10px] font-bold text-[#123B78] hover:border-[#0E2F60]">{attachment.fileName}</a>
                    ))}
                    <label className="block text-[11px] font-bold text-[#667085]">
                      Assigned reporter
                      <select
                        value={assignmentByReport[report.id] ?? report.assignedTo ?? ""}
                        onChange={(event) => setAssignmentByReport((previous) => ({ ...previous, [report.id]: event.target.value }))}
                        className="mt-1 w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {profiles.filter((profile) => ["correspondent", "journalist", "editor", "admin"].includes(profile.role) && !profile.isSuspended).map((profile) => (
                          <option key={profile.id} value={profile.id}>{profile.fullName}</option>
                        ))}
                      </select>
                    </label>
                    <textarea
                      rows={2}
                      value={notesByPost[report.id] ?? report.resolutionNotes ?? ""}
                      onChange={(event) => setNotesByPost((previous) => ({ ...previous, [report.id]: event.target.value }))}
                      placeholder="Private status update / resolution note"
                      className="w-full rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs"
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        value={authorityByReport[report.id] ?? ""}
                        onChange={(event) => setAuthorityByReport((previous) => ({ ...previous, [report.id]: event.target.value }))}
                        placeholder="Authority name (only after confirmed response)"
                        className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs"
                      />
                      <input
                        value={referenceByReport[report.id] ?? ""}
                        onChange={(event) => setReferenceByReport((previous) => ({ ...previous, [report.id]: event.target.value }))}
                        placeholder="Official confirmation reference"
                        className="rounded-xl border border-[#E8EDF5] px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {next && (
                        <button type="button" onClick={() => handleCivicStatus(report.id, next)} className="rounded-full border border-[#E8EDF5] px-3 py-1.5 text-[10px] font-bold capitalize text-[#123B78] hover:border-[#0E2F60]">
                          Move to {next.replaceAll("_", " ")}
                        </button>
                      )}
                    </div>
                    {report.history.length > 0 && (
                      <p className="text-[10px] text-[#667085]">
                        Latest update: {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(report.history[report.history.length - 1].created_at))}
                      </p>
                    )}
                  </article>
                );
              })
              ) : (
                <div className="rounded-2xl border border-[#E8EDF5] bg-white p-4 text-xs text-[#667085]">
                  Civic report review permission has not been granted to your account.
                </div>
              )}
            </section>
            {reports.length === 0 ? (
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-10 text-center text-sm text-[#667085]">
                No civic or user flags open.
              </div>
            ) : (
              reports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-[#E8EDF5] bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase",
                          rep.status === "open"
                            ? "bg-[#0E2F60] text-white"
                            : "bg-[#F4F6FA] text-[#123B78]"
                        )}
                      >
                        {rep.status}
                      </span>
                      <span className="text-xs font-bold text-[#17243A]">
                        {rep.reason}
                      </span>
                      <span className="text-[11px] text-[#667085]">
                        by @{rep.reporterUsername} •{" "}
                        <RelativeTime iso={rep.createdAt} />
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#17243A]">
                      {rep.postHeadline}
                    </p>
                    {rep.details && (
                      <p className="text-xs text-[#667085]">{rep.details}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => handleResolveReport(rep.id, "resolved")}
                      className="rounded-full bg-[#123B78] px-4 py-1.5 text-xs font-bold text-white"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveReport(rep.id, "dismissed")}
                      className="rounded-full border border-[#E8EDF5] px-4 py-1.5 text-xs font-bold text-[#17243A]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : activeTab === "comments" ? (
          <div className="space-y-3">
            {commentsLoading ? (
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-10 text-center text-sm text-[#667085]">
                Loading comments…
              </div>
            ) : allComments.length === 0 ? (
              <div className="rounded-2xl border border-[#E8EDF5] bg-white p-10 text-center text-sm text-[#667085]">
                No reader comments to moderate.
              </div>
            ) : (
              allComments.map((c) => {
                const isHidden = c.isHidden;
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-4",
                      isHidden
                        ? "border-amber-200 bg-amber-50/50 opacity-75"
                        : "border-[#E8EDF5] bg-white"
                    )}
                  >
                    <div className="space-y-1 max-w-2xl">
                      <p className="text-[10px] font-bold uppercase text-[#667085]">
                        On: {c.postHeadline}
                      </p>
                      <p className="text-xs font-bold text-[#17243A]">
                        {c.authorName} (@{c.authorUsername}) •{" "}
                        <RelativeTime iso={c.createdAt} />
                      </p>
                      <p className="text-sm text-[#17243A]/85">{c.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleComment(c)}
                      className={cn(
                        "rounded-full px-4 py-1.5 text-xs font-bold",
                        isHidden
                          ? "bg-[#F4F6FA] text-[#123B78]"
                          : "bg-[#123B78] text-white"
                      )}
                    >
                      {isHidden ? "Restore Comment" : "Hide Comment"}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          /* Staff & Permission Management (Website Manager full control) */
          <div className="space-y-4">
            {!isManager && (
              <div className="rounded-2xl border border-[#E8EDF5] bg-[#FFFFFF] p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#17243A]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    Only the <strong>Website Manager</strong> can grant or
                    revoke individual staff permissions.
                  </span>
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {profiles.map((prof) => {
                const perms = permissionsMap[prof.id] ?? {
                  canPublishArticles:
                    prof.role === "editor" || prof.role === "admin",
                  canUploadOfficialMedia:
                    prof.role === "editor" || prof.role === "admin",
                  canStartBroadcasts:
                    prof.role === "editor" || prof.role === "admin",
                  canPublishBreaking:
                    prof.role === "editor" || prof.role === "admin",
                  canModerateComments:
                    prof.role === "editor" || prof.role === "admin",
                  canManageEvents:
                    prof.role === "editor" || prof.role === "admin",
                  canReviewTips:
                    prof.role === "editor" || prof.role === "admin",
                };
                return (
                  <div
                    key={prof.id}
                    className="rounded-2xl border border-[#E8EDF5] bg-white p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={prof.avatarUrl}
                          alt={prof.fullName}
                          className="h-11 w-11 rounded-full object-cover"
                        />
                        <div>
                          <p className="text-sm font-bold text-[#17243A]">
                            {prof.fullName}
                          </p>
                          <p className="text-xs text-[#667085]">
                            @{prof.username} • {prof.homeLocalityName}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-[#17243A]">
                        {getStudioRoleLabel(prof.role)}
                      </span>
                    </div>

                    <div className="border-t border-[#E8EDF5] pt-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#667085]">
                          Assigned Role
                        </span>
                        <select
                          aria-label={`Role for ${prof.fullName}`}
                          disabled={!isManager}
                          value={prof.role}
                          onChange={(e) =>
                            handleStaffRoleUpdate(
                              prof.id,
                              e.target.value as UserRole
                            )
                          }
                          className="rounded-lg border border-[#E8EDF5] bg-[#FFFFFF] px-2.5 py-1 text-xs font-bold outline-none disabled:opacity-50"
                        >
                          <option value="citizen">Public Member</option>
                          <option value="correspondent">
                            Reporter (Correspondent)
                          </option>
                          <option value="journalist">
                            Reporter (Staff Journalist)
                          </option>
                          <option value="editor">Editor</option>
                          <option value="admin">Website Manager</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={!isManager || prof.id === currentUser.id}
                        onClick={() => handleStaffSuspension(prof)}
                        className={cn(
                          "rounded-full px-3 py-1.5 text-[10px] font-bold disabled:opacity-40",
                          prof.isSuspended
                            ? "bg-[#F4F6FA] text-[#123B78]"
                            : "border border-red-200 bg-red-50 text-red-700"
                        )}
                      >
                        {prof.isSuspended ? "Reactivate Account" : "Suspend Account"}
                      </button>

                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            {
                              key: "canPublishArticles",
                              label: "Publish Articles",
                            },
                            {
                              key: "canUploadOfficialMedia",
                              label: "Upload Official Media",
                            },
                            {
                              key: "canStartBroadcasts",
                              label: "Start Live Broadcasts",
                            },
                            {
                              key: "canPublishBreaking",
                              label: "Publish Breaking News",
                            },
                            {
                              key: "canModerateComments",
                              label: "Moderate Comments",
                            },
                            {
                              key: "canManageEvents",
                              label: "Manage Events",
                            },
                            {
                              key: "canReviewTips",
                              label: "Review Tips & Reports",
                            },
                          ] as const
                        ).map((perm) => (
                          <button
                            key={perm.key}
                            type="button"
                            disabled={
                              !isManager ||
                              (prof.role !== "correspondent" &&
                                prof.role !== "journalist")
                            }
                            onClick={() =>
                              toggleStaffPermission(prof.id, perm.key)
                            }
                            className={cn(
                              "rounded-full px-3 py-1 text-[10px] font-bold transition-colors disabled:opacity-40",
                              perms[perm.key]
                                ? "bg-[#123B78] text-white"
                                : "bg-[#FFFFFF] text-[#667085] border border-[#E8EDF5]"
                            )}
                          >
                            {perms[perm.key] ? "✓ " : "+ "}
                            {perm.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
