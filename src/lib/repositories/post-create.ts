import type {
  ContentLanguage,
  EditorialClassification,
  EditorialSourceDetails,
  EditorialSourceType,
  PostCategory,
  PostFormat,
  PostSourceKind,
  UserRole,
  VerificationTier,
} from "@/types/pethri";

export interface PostCreateActor {
  profile: {
    id: string;
    role: UserRole;
    isSuspended?: boolean;
  };
  authSource: "supabase" | "demo";
  permissions: {
    publish: boolean;
    breaking: boolean;
  };
}

export interface PostCreateRequestBody {
  headline?: unknown;
  body?: unknown;
  localityId?: unknown;
  category?: unknown;
  moderationStatus?: unknown;
  publishMode?: unknown;
  isBreaking?: unknown;
}

export type PostCreateAuthDecision =
  | { ok: true }
  | { ok: false; status: 400 | 401 | 403 | 503; error: string };

export function hasPostCreatePermission(
  actor: PostCreateActor,
  permission: "publish" | "breaking"
): boolean {
  if (actor.profile.isSuspended) return false;
  if (actor.profile.role === "admin" || actor.profile.role === "editor") {
    return true;
  }
  return actor.permissions[permission];
}

export function authorizePostCreateRequest(
  actor: PostCreateActor | null,
  body: PostCreateRequestBody,
  supabaseConfigured: boolean
): PostCreateAuthDecision {
  if (!actor) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized: sign in to submit news tips or publish stories.",
    };
  }
  if (actor.profile.isSuspended) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: suspended accounts cannot submit or publish content.",
    };
  }
  if (!body.headline || !body.body || !body.localityId || !body.category) {
    return {
      ok: false,
      status: 400,
      error: "Headline, description, locality, and category are required.",
    };
  }
  if (body.moderationStatus === "approved") {
    return {
      ok: false,
      status: 400,
      error:
        "New articles must be saved as drafts and published through the separate review action.",
    };
  }

  if (body.publishMode === "newsroom" || body.publishMode === "sponsored") {
    if (actor.authSource !== "supabase") {
      return {
        ok: false,
        status: 401,
        error:
          "Newsroom articles require an authenticated Supabase staff session.",
      };
    }
    if (!supabaseConfigured) {
      return {
        ok: false,
        status: 503,
        error:
          "Newsroom article creation requires the configured Supabase workflow.",
      };
    }
    if (actor.profile.role === "citizen") {
      return {
        ok: false,
        status: 403,
        error:
          "Forbidden: only accredited newsroom staff can create newsroom or sponsored drafts.",
      };
    }
    if (
      body.publishMode === "sponsored" &&
      !hasPostCreatePermission(actor, "publish")
    ) {
      return {
        ok: false,
        status: 403,
        error:
          "Forbidden: only authorised staff with active publishing permission can create sponsored articles.",
      };
    }
  }

  if (body.isBreaking && !hasPostCreatePermission(actor, "breaking")) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: breaking news requires explicit editorial permission.",
    };
  }

  return { ok: true };
}

export interface PostMediaInputItem {
  mediaType?: "image" | "video";
  url?: string;
  storagePath?: string;
  posterUrl?: string | null;
  aspectRatio?: string;
  caption?: string | null;
  attribution?: string | null;
  durationSeconds?: number | null;
}

export interface PostInsertParams {
  authorId: string;
  localityId: string;
  category: PostCategory;
  headline: string;
  headlineKn?: string;
  body: string;
  bodyKn?: string;
  format?: PostFormat;
  isBreaking?: boolean;
  isDeveloping?: boolean;
  isMoment?: boolean;
  media?: PostMediaInputItem[];
  approxLandmark?: string;
  sharePreciseLocation?: boolean;
  preciseLat?: number;
  preciseLng?: number;
  sourceType?: EditorialSourceType;
  sourceDetails?: EditorialSourceDetails;
  sourceAttribution?: string;
  sourceUrl?: string;
  publisherName?: string;
  originalPublishedAt?: string;
  contentLanguage?: ContentLanguage;
  editorialClassification?: EditorialClassification;
  tags?: string[];
  moderationStatus?: "pending" | "draft";
  publishMode?: "newsroom" | "citizen" | "sponsored";
}

export interface SupabaseErrorLike {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

export interface SupabasePostInsertClient {
  from: (table: string) => {
    insert: (
      values: Record<string, unknown> | Array<Record<string, unknown>>
    ) => PromiseLike<{ error: SupabaseErrorLike | null }> & {
      select: (columns: string) => {
        single: () => PromiseLike<{
          data: Record<string, unknown> | null;
          error: SupabaseErrorLike | null;
        }>;
      };
    };
  };
}

function cleanText(val: unknown, maxLength: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLength);
}

function cleanHttpUrl(val: unknown, maxLength = 500): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim().slice(0, maxLength);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function sanitizeSourceDetails(
  details?: EditorialSourceDetails
): Record<string, string | null> {
  if (!details || typeof details !== "object") return {};
  const result: Record<string, string | null> = {};
  const entries: Array<[keyof EditorialSourceDetails, number]> = [
    ["reporterName", 200],
    ["reportingLocation", 200],
    ["reportingNotes", 1500],
    ["fieldObservations", 1500],
    ["interviewDetails", 1500],
    ["evidenceReference", 500],
    ["issuingOrganisation", 200],
    ["referenceNumber", 160],
    ["documentDate", 64],
    ["pressReleaseTitle", 300],
    ["documentUrl", 1000],
  ];
  for (const [key, maxLen] of entries) {
    const val = details[key];
    if (typeof val === "string" && val.trim()) {
      result[key] =
        key === "documentUrl" ? cleanHttpUrl(val, maxLen) : cleanText(val, maxLen);
    }
  }
  return result;
}

function missingColumn(err: SupabaseErrorLike | null | undefined): boolean {
  if (!err) return false;
  return /does not exist|PGRST204|42703/i.test(
    `${err.code ?? ""} ${err.message ?? ""}`
  );
}

export async function insertPostWithClient(
  supabaseClient: SupabasePostInsertClient,
  params: PostInsertParams
) {
  const isNewsroom =
    params.publishMode === "newsroom" || params.publishMode === "sponsored";
  const targetStatus = isNewsroom
    ? params.moderationStatus === "pending"
      ? "pending"
      : "draft"
    : (params.moderationStatus ?? "pending");
  const targetTier: VerificationTier = isNewsroom ? "reviewed" : "community";
  const cleanSourceUrl = cleanHttpUrl(params.sourceUrl);
  const resolvedSourceType: EditorialSourceType =
    params.sourceType === "original_reporting" ||
    params.sourceType === "official_source" ||
    params.sourceType === "external_article"
      ? params.sourceType
      : "external_article";

  const baseInsert: Record<string, unknown> = {
    author_id: params.authorId,
    locality_id: params.localityId,
    category: params.category,
    format: params.format ?? "photo",
    source_kind: isNewsroom
      ? params.publishMode === "sponsored"
        ? "sponsored"
        : "newsroom"
      : ("citizen" satisfies PostSourceKind),
    headline: cleanText(params.headline, 300),
    ...(params.headlineKn
      ? { headline_kn: cleanText(params.headlineKn, 300) }
      : {}),
    body: cleanText(params.body, 10000),
    ...(params.bodyKn ? { body_kn: cleanText(params.bodyKn, 10000) } : {}),
    is_breaking: Boolean(params.isBreaking),
    is_moment: Boolean(params.isMoment),
    verification_tier: targetTier,
    moderation_status: targetStatus,
    content_origin: "real",
    source_attribution: params.sourceAttribution
      ? cleanText(params.sourceAttribution, 200)
      : null,
    tags: Array.isArray(params.tags)
      ? params.tags
          .slice(0, 10)
          .map((t) => cleanText(t, 40))
          .filter(Boolean)
      : [],
    approx_landmark: cleanText(params.approxLandmark, 200),
    share_precise_location: Boolean(params.sharePreciseLocation),
    precise_lat: params.sharePreciseLocation ? params.preciseLat : null,
    precise_lng: params.sharePreciseLocation ? params.preciseLng : null,
  };

  const extendedLegacyInsert: Record<string, unknown> = {
    ...baseInsert,
    source_url: cleanSourceUrl,
    publisher_name: params.publisherName
      ? cleanText(params.publisherName, 200)
      : null,
    original_published_at: params.originalPublishedAt ?? null,
    needs_url_verification: true,
    content_language:
      params.contentLanguage ??
      (params.headlineKn || params.bodyKn ? "bilingual" : "en"),
    editorial_classification: "UNVERIFIED",
  };

  const extendedStudioInsert: Record<string, unknown> = {
    ...extendedLegacyInsert,
    source_type: resolvedSourceType,
    source_details: sanitizeSourceDetails(params.sourceDetails),
    is_developing: Boolean(params.isDeveloping),
  };

  const runPostInsert = (payload: Record<string, unknown>) =>
    supabaseClient.from("posts").insert(payload).select("id").single();

  let { data, error } = await runPostInsert(extendedStudioInsert);
  if (missingColumn(error)) {
    ({ data, error } = await runPostInsert(extendedLegacyInsert));
  }
  if (missingColumn(error)) {
    ({ data, error } = await runPostInsert(baseInsert));
  }
  if (error) {
    throw error;
  }

  const insertedId =
    data && typeof data === "object" && typeof data.id === "string"
      ? data.id
      : null;

  if (insertedId) {
    if (Array.isArray(params.media) && params.media.length > 0) {
      const validMedia = params.media.filter(
        (item) => item && typeof item.url === "string" && item.url.trim()
      );
      if (validMedia.length > 0) {
        const baseMediaRows = validMedia.map((item, idx) => ({
          post_id: insertedId,
          media_type: item.mediaType === "video" ? "video" : "image",
          storage_path:
            typeof item.storagePath === "string" && item.storagePath
              ? item.storagePath
              : item.url,
          public_url: item.url,
          poster_url: item.posterUrl ?? null,
          aspect_ratio: item.aspectRatio ?? "4:5",
          duration_seconds:
            typeof item.durationSeconds === "number"
              ? item.durationSeconds
              : null,
          sort_order: idx,
        }));
        const extendedMediaRows = baseMediaRows.map((row, idx) => ({
          ...row,
          caption: validMedia[idx]?.caption
            ? cleanText(validMedia[idx].caption, 240)
            : null,
          attribution: validMedia[idx]?.attribution
            ? cleanText(validMedia[idx].attribution, 200)
            : null,
        }));
        let mediaResult = await supabaseClient
          .from("post_media")
          .insert(extendedMediaRows);
        if (missingColumn(mediaResult.error)) {
          mediaResult = await supabaseClient
            .from("post_media")
            .insert(baseMediaRows);
        }
        if (mediaResult.error) {
          throw mediaResult.error;
        }
      }
    }
    return { post: { id: insertedId }, isDatabaseConnected: true };
  }

  throw new Error("Database insert returned no created record ID.");
}
