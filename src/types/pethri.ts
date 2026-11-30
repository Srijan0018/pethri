import type {
  EditorialSourceDetails,
  EditorialSourceType,
} from "@/lib/editorial-verification";

export type { EditorialSourceDetails, EditorialSourceType };

export type UserRole =
  | "citizen"
  | "correspondent"
  | "journalist"
  | "editor"
  | "admin";

export type PostCategory =
  | "news"
  | "church"
  | "weddings"
  | "agriculture"
  | "sports"
  | "civic"
  | "celebrations";

export type PostFormat =
  | "article"
  | "photo"
  | "carousel"
  | "moment_video"
  | "dispatch";

export type VerificationTier = "community" | "reviewed" | "verified";

export type ModerationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "flagged"
  | "draft"
  | "archived";

export type ContentOrigin = "sample" | "real";

export type EditorialClassification = "REAL" | "SAMPLE" | "UNVERIFIED";

export type ContentLanguage = "en" | "kn" | "bilingual";

export type PostSourceKind = "newsroom" | "citizen" | "sponsored";

export interface CorrectionEntry {
  id: string;
  summary: string;
  correctedBy: string;
  correctedAt: string;
}

export interface SponsorInfo {
  advertiserName: string;
  disclosure: string;
}

export interface Locality {
  id: string;
  slug: string;
  name: string;
  nameKn?: string;
  taluk: string;
  district: string;
  pincode: string;
  centerLat: number;
  centerLng: number;
  mapX: number;
  mapY: number;
  description: string;
  activeReporters: number;
  followersCount?: number;
  followedByMe?: boolean;
  isPrimary?: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  bio: string;
  role: UserRole;
  homeLocalityId: string;
  homeLocalityName: string;
  isVerifiedReporter: boolean;
  isSuspended?: boolean;
  joinedAt: string;
  contributionsCount: number;
  followersCount: number;
  followedByMe?: boolean;
}

export interface PostMediaItem {
  id: string;
  mediaType: "image" | "video";
  url: string;
  posterUrl?: string;
  aspectRatio: "4:5" | "16:9" | "1:1" | "9:16";
  caption?: string;
  attribution?: string;
  durationSeconds?: number;
}

export interface CommentItem {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  content: string;
  isHidden?: boolean;
  moderationNote?: string | null;
  createdAt: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  author: Pick<
    UserProfile,
    "id" | "username" | "fullName" | "avatarUrl" | "role" | "isVerifiedReporter"
  >;
  localityId: string;
  localityName: string;
  category: PostCategory;
  format: PostFormat;
  sourceKind: PostSourceKind;
  sponsorInfo?: SponsorInfo;
  headline: string;
  headlineKn?: string;
  body: string;
  bodyKn?: string;
  isBreaking: boolean;
  isMoment: boolean;
  playlistSlug?: string;
  verificationTier: VerificationTier;
  moderationStatus: ModerationStatus;
  moderationNotes?: string;
  corrections: CorrectionEntry[];
  reviewedBy?: string;
  reviewedAt?: string;
  sharePreciseLocation: boolean;
  publicLat?: number | null;
  publicLng?: number | null;
  approxLandmark?: string;
  media: PostMediaItem[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  likedByMe?: boolean;
  bookmarkedByMe?: boolean;
  comments: CommentItem[];
  contentOrigin?: ContentOrigin;
  sourceType?: EditorialSourceType;
  sourceDetails?: EditorialSourceDetails;
  isDeveloping?: boolean;
  sourceAttribution?: string;
  sourceUrl?: string | null;
  publisherName?: string | null;
  originalPublishedAt?: string | null;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  sourceEvidenceNote?: string | null;
  contentLanguage?: ContentLanguage;
  editorialClassification?: EditorialClassification;
  needsUrlVerification?: boolean;
  sourceLookupQuery?: string | null;
  tags?: string[];
  archivedAt?: string | null;
  updatedAt?: string | null;
  isDemoData?: boolean;
  createdAt: string;
}

export interface LiveChatMessage {
  id: string;
  streamId: string;
  senderName: string;
  senderHandle: string;
  text: string;
  sentAt: string;
}

export interface LiveBroadcast {
  id: string;
  title: string;
  summary: string;
  channelName: string;
  localityId: string;
  localityName: string;
  category: PostCategory;
  streamSourceKind: "official_newsroom" | "community";
  hostName: string;
  hostUsername: string;
  isLive: boolean;
  viewerCount: number;
  reactionsCount: number;
  posterUrl: string;
  startedAt: string;
  chatMessages: LiveChatMessage[];
}

export interface ChannelPlaylist {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: PostCategory;
  episodeCount: number;
  coverUrl: string;
  subscribersCount: number;
  subscribedByMe?: boolean;
}

export interface LocalEvent {
  id: string;
  localityId: string;
  localityName: string;
  title: string;
  description?: string;
  category: PostCategory;
  startsAt: string;
  endsAt?: string | null;
  venue: string;
  organizer: string;
  imageUrl?: string | null;
  status?: "draft" | "published" | "cancelled";
  rsvpCount: number;
  rsvpedByMe?: boolean;
  sourceUrl?: string | null;
  contentOrigin?: ContentOrigin;
  isDemoData?: boolean;
}

export interface ContentReport {
  id: string;
  postId: string;
  postHeadline: string;
  reporterUsername: string;
  reason: string;
  details: string;
  status: "open" | "investigating" | "resolved" | "dismissed";
  createdAt: string;
}

export interface LocalBusiness {
  id: string;
  localityId: string;
  localityName: string;
  name: string;
  category: string;
  description: string;
  phone: string;
  address: string;
  hours: string;
  isVerified: boolean;
  imageUrl?: string;
  websiteUrl?: string | null;
  sourceUrl?: string | null;
  contentOrigin?: ContentOrigin;
  isDemoData?: boolean;
}

export interface CommunityAnnouncement {
  id: string;
  localityId?: string;
  localityName: string;
  title: string;
  summary: string;
  issuer: string;
  urgency: "notice" | "advisory" | "urgent";
  validUntil: string;
  sourceUrl?: string | null;
  createdAt: string;
  isDemoData?: boolean;
}

export interface NotificationItem {
  id: string;
  localityId?: string;
  localityName: string;
  title: string;
  message: string;
  href: string;
  isRead: boolean;
  createdAt: string;
}

export interface StudioStaffPermissionsRecord {
  profileId: string;
  canPublishArticles: boolean;
  canUploadOfficialMedia: boolean;
  canStartBroadcasts: boolean;
  canPublishBreaking: boolean;
  canModerateComments: boolean;
  canManageEvents: boolean;
  canReviewTips: boolean;
  canVerifySources: boolean;
  canEditAllArticles: boolean;
}

export interface NewsTipAttachmentItem {
  id: string;
  tipId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes?: number | null;
  isConfidential?: boolean;
  signedUrl?: string | null;
  createdAt: string;
}

export interface NewsTipItem {
  id: string;
  localityId: string;
  localityName: string;
  categorySlug: string;
  headline: string;
  details: string;
  approxLandmark?: string;
  status: "new" | "under_review" | "accepted" | "rejected" | string;
  assignedTo?: string | null;
  assignedToName?: string | null;
  reviewNotes?: string | null;
  convertedPostId?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  attachments: NewsTipAttachmentItem[];
  createdAt: string;
}

export interface MediaAssetItem {
  id: string;
  ownerId: string;
  localityId?: string | null;
  localityName?: string;
  publicUrl: string;
  mimeType: string;
  mediaType: "image" | "video" | string;
  visibility: string;
  isOfficial: boolean;
  caption?: string | null;
  attribution?: string | null;
  fileSizeBytes?: number | null;
  usedInPublishedPosts: boolean;
  usageCount: number;
  createdAt: string;
}

export interface StudioCommentItem extends CommentItem {
  postHeadline: string;
  postModerationStatus: ModerationStatus;
  moderatedBy?: string | null;
  moderatedAt?: string | null;
}

export interface ModerationLogEntry {
  id: string;
  targetType: string;
  targetId: string;
  action: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  notes?: string | null;
  moderatorId?: string | null;
  moderatorRole?: string | null;
  sourceUrl?: string | null;
  evidenceNote?: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityTable?: string | null;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}
