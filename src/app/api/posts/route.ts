import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { authorizePostCreateRequest } from "@/lib/repositories/post-create";
import { createPostRepository, getPostsRepository } from "@/lib/repositories/posts";
import { parsePagination, sanitizeText } from "@/lib/repositories/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";
import type { EditorialSourceType, PostCategory, PostFormat } from "@/types/pethri";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const locality = searchParams.get("locality") ?? undefined;
    const category = searchParams.get("category") ?? undefined;
    const verification = searchParams.get("verification") ?? undefined;
    const sourceKind = searchParams.get("sourceKind") ?? undefined;
    const sourceType = searchParams.get("sourceType") ?? undefined;
    const moderationStatus = searchParams.get("status") ?? undefined;
    const playlistSlug = searchParams.get("playlistSlug") ?? undefined;
    const search = searchParams.get("search") ?? undefined;
    const sortBy = searchParams.get("sortBy") === "oldest" ? "oldest" : "newest";
    const onlyMoments = searchParams.get("moments") === "true";
    const requestedPending = searchParams.get("includePending") === "true";
    const authorId = searchParams.get("authorId") ?? undefined;
    const { limit, offset } = parsePagination(searchParams);

    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;

    const canSeePending = Boolean(
      requestedPending &&
        actor &&
        !actor.profile.isSuspended &&
        (actor.profile.role !== "citizen" ||
          (authorId && authorId === actor.profile.id))
    );

    const canSeeEditorialMetadata = Boolean(
      actor &&
        !actor.profile.isSuspended &&
        actor.authSource === "supabase" &&
        actor.profile.role !== "citizen"
    );

    const result = await getPostsRepository({
      locality,
      category,
      verification,
      sourceKind,
      sourceType: canSeePending ? sourceType : undefined,
      moderationStatus: canSeePending ? moderationStatus : undefined,
      playlistSlug,
      search,
      onlyMoments,
      includePending: canSeePending,
      authorId,
      viewerId: actor?.profile.id,
      includeEditorialMetadata: canSeeEditorialMetadata,
      sortBy,
      limit,
      offset,
    });

    return NextResponse.json(result, {
      headers: actor
        ? { "Cache-Control": "private, no-store" }
        : { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    });
  } catch (err: unknown) {
    return serviceUnavailableResponse("posts.read", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`posts-post:${ip}`, 15, 60);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many submission attempts. Please slow down and try again shortly." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to submit news tips or publish stories." },
        { status: 401 }
      );
    }
    if (actor.profile.isSuspended) {
      return NextResponse.json(
        { error: "Forbidden: suspended accounts cannot submit or publish content." },
        { status: 403 }
      );
    }

    const body = await req.json();

    const authDecision = authorizePostCreateRequest(
      actor,
      body,
      isServerSupabaseConfigured()
    );
    if (!authDecision.ok) {
      return NextResponse.json(
        { error: authDecision.error },
        { status: authDecision.status }
      );
    }

    const submittedMedia = Array.isArray(body.media) ? body.media : [];
    const media =
      submittedMedia.length > 0
        ? submittedMedia
        : typeof body.imageUrl === "string" && body.imageUrl.trim()
          ? [{ mediaType: "image", url: body.imageUrl.trim() }]
          : [];
    const format: PostFormat =
      body.format ??
      (body.isMoment
        ? "moment_video"
        : media.length > 1
          ? "carousel"
          : media.length === 1
            ? "photo"
            : "dispatch");

    const sourceType: EditorialSourceType =
      body.sourceType === "original_reporting" ||
      body.sourceType === "official_source" ||
      body.sourceType === "external_article"
        ? body.sourceType
        : "external_article";

    const result = await createPostRepository({
      authorId: actor.profile.id,
      authorProfile: actor.profile,
      localityId: body.localityId,
      category: body.category as PostCategory,
      format,
      sourceKind:
        body.publishMode === "sponsored"
          ? "sponsored"
          : body.publishMode === "newsroom"
            ? "newsroom"
            : "citizen",
      sourceType,
      sourceDetails:
        body.sourceDetails && typeof body.sourceDetails === "object"
          ? body.sourceDetails
          : undefined,
      headline: sanitizeText(body.headline, 300),
      headlineKn: body.headlineKn ? sanitizeText(body.headlineKn, 300) : undefined,
      body: sanitizeText(body.body, 10000),
      bodyKn: body.bodyKn ? sanitizeText(body.bodyKn, 10000) : undefined,
      isBreaking: Boolean(body.isBreaking),
      isDeveloping: Boolean(body.isDeveloping),
      isMoment: Boolean(body.isMoment),
      media,
      approxLandmark: sanitizeText(body.approxLandmark, 200),
      sharePreciseLocation: Boolean(body.sharePreciseLocation),
      preciseLat: body.sharePreciseLocation ? body.preciseLat : null,
      preciseLng: body.sharePreciseLocation ? body.preciseLng : null,
      sourceAttribution: body.sourceAttribution
        ? sanitizeText(body.sourceAttribution, 200)
        : undefined,
      sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
      publisherName: body.publisherName
        ? sanitizeText(body.publisherName, 200)
        : undefined,
      originalPublishedAt:
        typeof body.originalPublishedAt === "string" &&
        body.originalPublishedAt.trim()
          ? body.originalPublishedAt.trim()
          : undefined,
      contentLanguage:
        body.contentLanguage === "en" ||
        body.contentLanguage === "kn" ||
        body.contentLanguage === "bilingual"
          ? body.contentLanguage
          : undefined,
      editorialClassification: "UNVERIFIED",
      tags: Array.isArray(body.tags) ? body.tags : undefined,
      moderationStatus:
        body.moderationStatus === "pending" ? "pending" : "draft",
      publishMode: body.publishMode,
    });

    if (actor.authSource === "supabase" && !hasActorPermission(actor, "tip_review")) {
      return NextResponse.json(result, { status: 201 });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("posts.create", err);
  }
}
