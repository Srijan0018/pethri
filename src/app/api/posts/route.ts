import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { createPostRepository, getPostsRepository } from "@/lib/repositories/posts";
import { parsePagination, sanitizeText } from "@/lib/repositories/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";
import type { PostCategory, PostFormat } from "@/types/pethri";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const locality = searchParams.get("locality") ?? undefined;
    const category = searchParams.get("category") ?? undefined;
    const verification = searchParams.get("verification") ?? undefined;
    const sourceKind = searchParams.get("sourceKind") ?? undefined;
    const playlistSlug = searchParams.get("playlistSlug") ?? undefined;
    const search = searchParams.get("search") ?? undefined;
    const onlyMoments = searchParams.get("moments") === "true";
    const requestedPending = searchParams.get("includePending") === "true";
    const authorId = searchParams.get("authorId") ?? undefined;
    const { limit, offset } = parsePagination(searchParams);

    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;

    const result = await getPostsRepository({
      locality,
      category,
      verification,
      sourceKind,
      playlistSlug,
      search,
      onlyMoments,
      includePending:
        requestedPending &&
        Boolean(
          actor &&
            (actor.profile.role !== "citizen" ||
              (authorId && authorId === actor.profile.id))
        ),
      authorId,
      viewerId: actor?.profile.id,
      includeEditorialMetadata: Boolean(
        actor &&
          actor.authSource === "supabase" &&
          hasActorPermission(actor, "tip_review")
      ),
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

    if (!body.headline || !body.body || !body.localityId || !body.category) {
      return NextResponse.json(
        { error: "Headline, description, locality, and category are required." },
        { status: 400 }
      );
    }
    if (body.moderationStatus === "approved") {
      return NextResponse.json(
        { error: "New articles must be saved as drafts and published through the separate review action." },
        { status: 400 }
      );
    }

    const media = Array.isArray(body.media) ? body.media : [];
    const format: PostFormat =
      body.format ??
      (body.isMoment
        ? "moment_video"
        : media.length > 1
          ? "carousel"
          : media.length === 1
            ? "photo"
            : "dispatch");

    // Authorised Newsroom Publishing (strictly ignores body.authorId and checks session actor permission)
    if (body.publishMode === "newsroom" || body.publishMode === "sponsored") {
      if (actor.authSource !== "supabase") {
        return NextResponse.json(
          { error: "Newsroom articles require an authenticated Supabase staff session." },
          { status: 401 }
        );
      }
      if (!isServerSupabaseConfigured()) {
        return NextResponse.json(
          { error: "Newsroom article creation requires the configured Supabase workflow." },
          { status: 503 }
        );
      }
      if (!hasActorPermission(actor, "publish")) {
        return NextResponse.json(
          {
            error:
              "Forbidden: only authorised staff with active publishing permission can publish newsroom or sponsored articles.",
          },
          { status: 403 }
        );
      }
    }
    if (body.isBreaking && !hasActorPermission(actor, "breaking")) {
      return NextResponse.json(
        { error: "Forbidden: breaking news requires explicit editorial permission." },
        { status: 403 }
      );
    }

    const result = await createPostRepository({
      authorId: actor.profile.id,
      authorProfile: actor.profile,
      localityId: body.localityId,
      category: body.category as PostCategory,
      format,
      sourceKind: body.publishMode === "sponsored" ? "sponsored" : body.publishMode === "newsroom" ? "newsroom" : "citizen",
      headline: sanitizeText(body.headline, 300),
      headlineKn: body.headlineKn ? sanitizeText(body.headlineKn, 300) : undefined,
      body: sanitizeText(body.body, 10000),
      bodyKn: body.bodyKn ? sanitizeText(body.bodyKn, 10000) : undefined,
      isBreaking: Boolean(body.isBreaking),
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
        typeof body.originalPublishedAt === "string" && body.originalPublishedAt.trim()
          ? body.originalPublishedAt.trim()
          : undefined,
      contentLanguage:
        body.contentLanguage === "en" ||
        body.contentLanguage === "kn" ||
        body.contentLanguage === "bilingual"
          ? body.contentLanguage
          : undefined,
      editorialClassification:
        body.editorialClassification === "REAL" ||
        body.editorialClassification === "SAMPLE" ||
        body.editorialClassification === "UNVERIFIED"
          ? body.editorialClassification
          : undefined,
      tags: Array.isArray(body.tags) ? body.tags : undefined,
      moderationStatus: body.moderationStatus === "draft" ? "draft" : undefined,
      publishMode: body.publishMode,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("posts.create", err);
  }
}
