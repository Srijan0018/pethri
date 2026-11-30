import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { isDemoModeEnabled } from "@/lib/server-config";
import {
  createCitizenPost,
  createNewsroomDispatch,
  listLocalities,
  listPosts as listStorePosts,
} from "@/lib/store";
import {
  isMissingColumnError,
  isUuid,
  isValidCategory,
  isValidSourceKind,
  isValidVerification,
  matchesMomentFilter,
  sanitizeText,
} from "@/lib/repositories/validation";
import { insertPostWithClient } from "@/lib/repositories/post-create";
import {
  alignItemLocalityId,
  getLocalitySlugFromId,
  resolveDemoLocalityFilter,
} from "@/lib/localities";
import type {
  ContentLanguage,
  EditorialClassification,
  EditorialSourceDetails,
  EditorialSourceType,
  ModerationStatus,
  PostCategory,
  PostFormat,
  PostItem,
  PostMediaItem,
  PostSourceKind,
  UserRole,
  VerificationTier,
} from "@/types/pethri";

interface SupabaseMediaRow {
  id: string;
  media_type: "image" | "video";
  public_url: string;
  poster_url: string | null;
  aspect_ratio: string | null;
  caption?: string | null;
  attribution?: string | null;
  duration_seconds: number | null;
}

interface SupabaseCorrectionRow {
  id: string;
  summary: string;
  corrected_by: string;
  created_at: string;
}

interface SupabaseCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author?: {
    username: string;
    full_name: string;
    avatar_url: string | null;
  } | Array<{
    username: string;
    full_name: string;
    avatar_url: string | null;
  }> | null;
}

interface SupabasePostRow {
  id: string;
  author_id: string | null;
  locality_id: string;
  category: string;
  format: string;
  source_kind: string;
  sponsor_advertiser: string | null;
  sponsor_disclosure: string | null;
  headline: string;
  headline_kn: string | null;
  body: string;
  body_kn: string | null;
  is_breaking: boolean;
  is_developing?: boolean | null;
  is_moment: boolean;
  playlist_slug: string | null;
  verification_tier: string;
  moderation_status: ModerationStatus;
  moderation_notes?: string | null;
  share_precise_location: boolean;
  precise_lat: number | null;
  precise_lng: number | null;
  approx_landmark: string | null;
  likes_count: number | null;
  comments_count: number | null;
  shares_count: number | null;
  content_origin: "sample" | "real" | null;
  source_type?: EditorialSourceType | null;
  source_details?: EditorialSourceDetails | null;
  source_attribution: string | null;
  source_url?: string | null;
  publisher_name?: string | null;
  original_published_at?: string | null;
  verified_at?: string | null;
  verified_by?: string | null;
  source_evidence_note?: string | null;
  content_language?: string | null;
  editorial_classification?: string | null;
  needs_url_verification?: boolean | null;
  source_lookup_query?: string | null;
  tags: string[] | null;
  archived_at: string | null;
  updated_at?: string | null;
  created_at: string;
  author?: {
    id: string;
    username: string;
    full_name: string;
    avatar_url: string | null;
    role: UserRole;
    is_verified_reporter: boolean;
  } | null;
  locality?: { id: string; name: string } | null;
  media?: SupabaseMediaRow[] | null;
  corrections?: SupabaseCorrectionRow[] | null;
  comments?: SupabaseCommentRow[] | null;
}

interface MediaInputItem {
  mediaType?: "image" | "video";
  url?: string;
  storagePath?: string;
  posterUrl?: string | null;
  aspectRatio?: string;
  caption?: string | null;
  attribution?: string | null;
  durationSeconds?: number | null;
}

function normalizeMediaInput(
  media: MediaInputItem[] | undefined
): Array<Omit<PostMediaItem, "id">> {
  return (media ?? []).flatMap((item) => {
    if (!item.url) return [];
    const aspectRatio =
      item.aspectRatio === "16:9" ||
      item.aspectRatio === "1:1" ||
      item.aspectRatio === "9:16"
        ? item.aspectRatio
        : "4:5";
    return [{
      mediaType: item.mediaType ?? "image",
      url: item.url,
      posterUrl: item.posterUrl ?? undefined,
      aspectRatio,
      caption: item.caption ?? undefined,
      attribution: item.attribution ?? undefined,
      durationSeconds: item.durationSeconds ?? undefined,
    }];
  });
}

const VALID_MODERATION_STATUSES = new Set([
  "draft",
  "pending",
  "approved",
  "rejected",
  "flagged",
  "archived",
]);

const VALID_SOURCE_TYPES = new Set([
  "external_article",
  "original_reporting",
  "official_source",
]);

export interface ListPostsQuery {
  postId?: string;
  locality?: string;
  category?: string;
  verification?: string;
  sourceKind?: string;
  sourceType?: string;
  moderationStatus?: string;
  playlistSlug?: string;
  search?: string;
  onlyMoments?: boolean;
  includePending?: boolean;
  includeEditorialMetadata?: boolean;
  authorId?: string;
  viewerId?: string;
  sortBy?: "newest" | "oldest";
  limit?: number;
  offset?: number;
}

export async function getPostsRepository(query: ListPostsQuery) {
  const validCat = query.category && isValidCategory(query.category) ? query.category : undefined;
  const validVer = query.verification && isValidVerification(query.verification) ? query.verification : undefined;
  const validSrc = query.sourceKind && isValidSourceKind(query.sourceKind) ? query.sourceKind : undefined;
  const validModStatus =
    query.moderationStatus && VALID_MODERATION_STATUSES.has(query.moderationStatus)
      ? query.moderationStatus
      : undefined;
  const validSourceType =
    query.sourceType && VALID_SOURCE_TYPES.has(query.sourceType)
      ? query.sourceType
      : undefined;

  let supabaseClient = null;
  if (isServerSupabaseConfigured()) {
    try {
      supabaseClient = await createSupabaseServerClient();
    } catch {
      supabaseClient = null;
    }
  }

  const skipSupabaseForNonUuidId =
    (Boolean(query.postId) && !isUuid(query.postId)) ||
    (Boolean(query.authorId) && !isUuid(query.authorId));

  if (supabaseClient && !skipSupabaseForNonUuidId) {
    try {
      let resolvedLocalityId = query.locality;
      if (
        resolvedLocalityId &&
        resolvedLocalityId !== "all" &&
        !isUuid(resolvedLocalityId)
      ) {
        const slug = getLocalitySlugFromId(resolvedLocalityId);
        if (slug) {
          const { data: locRow } = await supabaseClient
            .from("localities")
            .select("id")
            .eq("slug", slug)
            .maybeSingle();
          resolvedLocalityId = locRow?.id ?? undefined;
        } else {
          resolvedLocalityId = undefined;
        }
      }

      const buildPostSelect = (withMediaMeta: boolean) => {
        const mediaCols = withMediaMeta
          ? "id, media_type, public_url, poster_url, aspect_ratio, caption, attribution, duration_seconds, sort_order"
          : "id, media_type, public_url, poster_url, aspect_ratio, duration_seconds, sort_order";

        const basePostSelect = `
          id,
          author_id,
          locality_id,
          category,
          format,
          source_kind,
          sponsor_advertiser,
          sponsor_disclosure,
          headline,
          headline_kn,
          body,
          body_kn,
          is_breaking,
          is_moment,
          playlist_slug,
          verification_tier,
          moderation_status,
          share_precise_location,
          precise_lat,
          precise_lng,
          approx_landmark,
          likes_count,
          comments_count,
          shares_count,
          content_origin,
          source_attribution,
          tags,
          archived_at,
          created_at,
          author:profiles!posts_author_id_fkey(id, username, full_name, avatar_url, role, is_verified_reporter),
          locality:localities!posts_locality_id_fkey(id, name),
          media:post_media(${mediaCols}),
          corrections:post_corrections(id, summary, corrected_by, created_at),
          comments:comments(id, post_id, author_id, content, created_at, author:profiles!comments_author_id_fkey(username, full_name, avatar_url))
        `;

        const publicPostSelect = `
          source_url,
          publisher_name,
          original_published_at,
          verified_at,
          content_language,
          editorial_classification,
          ${basePostSelect.trim()}
        `;

        const extendedLegacyPostSelect = `
          moderation_notes,
          verified_by,
          source_evidence_note,
          needs_url_verification,
          source_lookup_query,
          ${publicPostSelect.trim()}
        `;

        const extendedStudioPostSelect = `
          source_type,
          source_details,
          is_developing,
          updated_at,
          ${extendedLegacyPostSelect.trim()}
        `;

        return {
          basePostSelect,
          publicPostSelect,
          extendedLegacyPostSelect,
          extendedStudioPostSelect,
        };
      };

      const buildPostQuery = (selectClause: string, useSourceTypeFilter = true) => {
        let req = supabaseClient
          .from("posts")
          .select(selectClause, { count: "exact" })
          .order("created_at", { ascending: query.sortBy === "oldest" });

        if (resolvedLocalityId && resolvedLocalityId !== "all") {
          req = req.eq("locality_id", resolvedLocalityId);
        }
        if (query.postId) {
          req = req.eq("id", query.postId);
        }
        if (validCat) {
          req = req.eq("category", validCat);
        }
        if (validVer) {
          req = req.eq("verification_tier", validVer);
        }
        if (validSrc) {
          req = req.eq("source_kind", validSrc);
        }
        if (useSourceTypeFilter && validSourceType) {
          req = req.eq("source_type", validSourceType);
        }
        req = req.eq("is_moment", Boolean(query.onlyMoments));
        if (!query.includePending) {
          req = req.eq("moderation_status", "approved");
        } else if (validModStatus) {
          req = req.eq("moderation_status", validModStatus);
        }
        if (query.authorId) {
          req = req.eq("author_id", query.authorId);
        }
        if (query.search?.trim()) {
          const s = sanitizeText(query.search, 100)
            .replace(/[,%_()\\"']/g, " ")
            .replace(/\s+/g, " ")
            .trim();
          if (s) {
            req = req.or(`headline.ilike.%${s}%,body.ilike.%${s}%`);
          }
        }

        const limit = query.limit ?? 20;
        const offset = query.offset ?? 0;
        return req.range(offset, offset + limit - 1);
      };

      const fullSelects = buildPostSelect(true);
      const legacySelects = buildPostSelect(false);

      let { data, error, count } = await buildPostQuery(
        query.includeEditorialMetadata
          ? fullSelects.extendedStudioPostSelect
          : fullSelects.publicPostSelect
      );
      if (isMissingColumnError(error)) {
        ({ data, error, count } = await buildPostQuery(
          query.includeEditorialMetadata
            ? legacySelects.extendedLegacyPostSelect
            : legacySelects.publicPostSelect,
          false
        ));
      }
      if (isMissingColumnError(error)) {
        ({ data, error, count } = await buildPostQuery(
          legacySelects.publicPostSelect,
          false
        ));
      }
      if (isMissingColumnError(error)) {
        ({ data, error, count } = await buildPostQuery(
          legacySelects.basePostSelect,
          false
        ));
      }

      if (error) {
        throw error;
      }

      if (Array.isArray(data)) {
        const postRows = data as unknown as SupabasePostRow[];
        const postIds = postRows.map((row) => row.id);
        const likedPostIds = new Set<string>();
        const bookmarkedPostIds = new Set<string>();
        if (query.viewerId && postIds.length > 0) {
          const [likesResult, bookmarksResult] = await Promise.all([
            supabaseClient
              .from("post_likes")
              .select("post_id")
              .eq("user_id", query.viewerId)
              .in("post_id", postIds),
            supabaseClient
              .from("bookmarks")
              .select("post_id")
              .eq("user_id", query.viewerId)
              .in("post_id", postIds),
          ]);
          if (likesResult.error) throw likesResult.error;
          if (bookmarksResult.error) throw bookmarksResult.error;
          likesResult.data?.forEach((row) => likedPostIds.add(row.post_id));
          bookmarksResult.data?.forEach((row) =>
            bookmarkedPostIds.add(row.post_id)
          );
        }
        const posts: PostItem[] = postRows.map((row) => ({
          id: row.id,
          authorId: row.author_id ?? "pethri-desk",
          author: {
            id: row.author?.id ?? row.author_id ?? "pethri-desk",
            username:
              row.author?.username ??
              (row.content_origin === "sample" ? "pethri_sample" : "pethri_desk"),
            fullName:
              row.author?.full_name ??
              row.publisher_name ??
              (row.content_origin === "sample"
                ? "Pethri Sample Desk"
                : "Pethri Editorial Desk"),
            avatarUrl: row.author?.avatar_url ?? "/images/photos/pethri-town.jpg",
            role: row.author?.role ?? "editor",
            isVerifiedReporter: row.author ? Boolean(row.author.is_verified_reporter) : true,
          },
          localityId: row.locality_id,
          localityName: row.locality?.name ?? "Karavali",
          category: row.category as PostCategory,
          format: row.format as PostFormat,
          sourceKind: row.source_kind as PostSourceKind,
          sponsorInfo: row.sponsor_advertiser
            ? { advertiserName: row.sponsor_advertiser, disclosure: row.sponsor_disclosure ?? "Sponsored" }
            : undefined,
          headline: row.headline,
          headlineKn: row.headline_kn ?? undefined,
          body: row.body,
          bodyKn: row.body_kn ?? undefined,
          isBreaking: Boolean(row.is_breaking),
          isDeveloping: Boolean(row.is_developing),
          isMoment: Boolean(row.is_moment),
          playlistSlug: row.playlist_slug ?? undefined,
          verificationTier: row.verification_tier as VerificationTier,
          moderationStatus: row.moderation_status,
          moderationNotes: query.includeEditorialMetadata
            ? row.moderation_notes ?? undefined
            : undefined,
          corrections: (row.corrections ?? []).map((c) => ({
            id: c.id,
            summary: c.summary,
            correctedBy: c.corrected_by,
            correctedAt: c.created_at,
          })),
          sharePreciseLocation: Boolean(row.share_precise_location),
          publicLat: row.share_precise_location ? row.precise_lat : null,
          publicLng: row.share_precise_location ? row.precise_lng : null,
          approxLandmark: row.approx_landmark ?? undefined,
          media: (row.media ?? []).map((m) => ({
            id: m.id,
            mediaType: m.media_type,
            url: m.public_url,
            posterUrl: m.poster_url ?? undefined,
            aspectRatio: (
              m.aspect_ratio === "16:9" ||
              m.aspect_ratio === "1:1" ||
              m.aspect_ratio === "9:16"
                ? m.aspect_ratio
                : "4:5"
            ) as PostMediaItem["aspectRatio"],
            caption: m.caption ?? undefined,
            attribution: m.attribution ?? undefined,
            durationSeconds: m.duration_seconds ?? undefined,
          })),
          likesCount: row.likes_count ?? 0,
          commentsCount: row.comments_count ?? 0,
          sharesCount: row.shares_count ?? 0,
          comments: (row.comments ?? []).map((comment) => {
            const commentAuthor = Array.isArray(comment.author)
              ? comment.author[0]
              : comment.author;
            return {
              id: comment.id,
              postId: comment.post_id,
              authorId: comment.author_id,
              authorName: commentAuthor?.full_name ?? "Pethri Reader",
              authorUsername: commentAuthor?.username ?? "reader",
              authorAvatar:
                commentAuthor?.avatar_url ?? "/images/photos/pethri-town.jpg",
              content: comment.content,
              createdAt: comment.created_at,
            };
          }),
          likedByMe: likedPostIds.has(row.id),
          bookmarkedByMe: bookmarkedPostIds.has(row.id),
          contentOrigin: row.content_origin ?? "real",
          sourceType: row.source_type ?? "external_article",
          sourceDetails: query.includeEditorialMetadata
            ? row.source_details ?? {}
            : undefined,
          sourceAttribution: row.source_attribution ?? undefined,
          sourceUrl: row.source_url ?? null,
          publisherName: row.publisher_name ?? null,
          originalPublishedAt: row.original_published_at ?? null,
          verifiedAt: row.verified_at ?? null,
          verifiedBy: query.includeEditorialMetadata
            ? row.verified_by ?? null
            : null,
          sourceEvidenceNote: query.includeEditorialMetadata
            ? row.source_evidence_note ?? null
            : null,
          contentLanguage: (row.content_language as ContentLanguage) ??
            (row.headline_kn || row.body_kn ? "bilingual" : "en"),
          editorialClassification:
            (row.editorial_classification as EditorialClassification) ??
            (row.content_origin === "sample" ? "SAMPLE" : "REAL"),
          needsUrlVerification: Boolean(row.needs_url_verification),
          sourceLookupQuery: row.source_lookup_query ?? null,
          tags: Array.isArray(row.tags) ? row.tags : [],
          archivedAt: row.archived_at ?? null,
          updatedAt: row.updated_at ?? null,
          isDemoData: row.content_origin === "sample",
          createdAt: row.created_at,
        }));

        return { posts, total: count ?? posts.length, isDatabaseConnected: true };
      }
    } catch (error) {
      throw error;
    }
  }

  // If Supabase query failed or is not available:
  if (isServerSupabaseConfigured() || !isDemoModeEnabled()) {
    throw new Error(
      "Service Unavailable: Database connection failed and demo fallback is disabled when Supabase is configured."
    );
  }

  // Fallback ONLY allowed when DEMO_MODE is enabled
  const activeLocalities = await listLocalities();
  const demoLocalityFilter = resolveDemoLocalityFilter(
    query.locality,
    activeLocalities
  );
  const storeResult = await listStorePosts({
    locality: demoLocalityFilter,
    category: validCat ?? "all",
    verification: validVer ?? "all",
    sourceKind: validSrc ?? "all",
    playlistSlug: query.playlistSlug,
    search: query.search,
    onlyMoments: query.onlyMoments,
    includePending: query.includePending,
    authorId: query.authorId,
    viewerId: query.viewerId,
  });

  const filteredPosts = storeResult.posts
    .filter(
      (post) =>
        matchesMomentFilter(post.isMoment, Boolean(query.onlyMoments)) &&
        (!query.postId || post.id === query.postId) &&
        (!validModStatus || post.moderationStatus === validModStatus) &&
        (!validSourceType || (post.sourceType ?? "external_article") === validSourceType)
    )
    .map((post) => alignItemLocalityId(post, activeLocalities));

  if (query.sortBy === "oldest") {
    filteredPosts.reverse();
  }

  const offset = query.offset ?? 0;
  const limit = query.limit ?? 20;
  const pagedPosts = filteredPosts.slice(offset, offset + limit);

  return {
    posts: pagedPosts,
    total: filteredPosts.length,
    isDatabaseConnected: false,
    isDemoFallback: true,
  };
}

export async function createPostRepository(params: {
  authorId: string;
  authorProfile: unknown;
  localityId: string;
  category: PostCategory;
  headline: string;
  headlineKn?: string;
  body: string;
  bodyKn?: string;
  format?: PostFormat;
  sourceKind?: PostSourceKind;
  sourceType?: EditorialSourceType;
  sourceDetails?: EditorialSourceDetails;
  isBreaking?: boolean;
  isDeveloping?: boolean;
  isMoment?: boolean;
  media?: MediaInputItem[];
  approxLandmark?: string;
  sharePreciseLocation?: boolean;
  preciseLat?: number;
  preciseLng?: number;
  sourceAttribution?: string;
  sourceUrl?: string;
  publisherName?: string;
  originalPublishedAt?: string;
  contentLanguage?: ContentLanguage;
  editorialClassification?: EditorialClassification;
  tags?: string[];
  moderationStatus?: "pending" | "draft";
  verificationTier?: VerificationTier;
  publishMode?: "newsroom" | "citizen" | "sponsored";
}) {
  let supabaseClient = null;
  if (isServerSupabaseConfigured()) {
    try {
      supabaseClient = await createSupabaseServerClient();
    } catch {
      supabaseClient = null;
    }
  }

  if (supabaseClient) {
    return insertPostWithClient(supabaseClient, params);
  }

  if (isServerSupabaseConfigured() || !isDemoModeEnabled()) {
    throw new Error(
      "Service Unavailable: Database insert failed and demo fallback is disabled when Supabase is configured."
    );
  }

  // Fallback in demo mode
  if (params.publishMode === "newsroom" || params.publishMode === "sponsored") {
    const post = createNewsroomDispatch({
      authorId: params.authorId,
      localityId: params.localityId,
      category: params.category,
      format: params.format ?? "dispatch",
      sourceKind: params.publishMode === "sponsored" ? "sponsored" : "newsroom",
      headline: params.headline,
      body: params.body,
      isBreaking: Boolean(params.isBreaking),
      isMoment: Boolean(params.isMoment),
      media: normalizeMediaInput(params.media),
      approxLandmark: params.approxLandmark,
    });
    return { post, isDatabaseConnected: false, isDemoFallback: true };
  } else {
    const post = createCitizenPost({
      authorId: params.authorId,
      localityId: params.localityId,
      category: params.category,
      format: params.format ?? "photo",
      headline: params.headline,
      body: params.body,
      isMoment: Boolean(params.isMoment),
      media: normalizeMediaInput(params.media),
      approxLandmark: params.approxLandmark,
      sharePreciseLocation: Boolean(params.sharePreciseLocation),
      preciseLat: params.preciseLat,
      preciseLng: params.preciseLng,
    });
    return { post, isDatabaseConnected: false, isDemoFallback: true };
  }
}
