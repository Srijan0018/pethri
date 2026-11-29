import { NextRequest, NextResponse } from "next/server";
import { resolveRequestActorForApi } from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { listReportsRepository, submitContentFlagRepository } from "@/lib/repositories/reports";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  const resolution = await resolveRequestActorForApi(req);
  if (resolution.response) return resolution.response;
  const actor = resolution.actor;
  const isStaff = Boolean(
    actor && !actor.profile.isSuspended && actor.profile.role !== "citizen"
  );
  if (!isStaff) {
    return NextResponse.json(
      { error: "Forbidden: only editorial staff can view moderation reports." },
      { status: actor ? 403 : 401 }
    );
  }
  try {
    const result = await listReportsRepository();
    return NextResponse.json(result);
  } catch (err: unknown) {
    return serviceUnavailableResponse("content_reports.read", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`reports-post:${ip}`, 10, 60);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many report submissions. Please wait before submitting again." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to submit a report." },
        { status: 401 }
      );
    }
    if (actor.profile.isSuspended) {
      return NextResponse.json(
        { error: "Forbidden: suspended accounts cannot submit reports." },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (!body.postId || !body.reason) {
      return NextResponse.json(
        { error: "Post ID and reason are required." },
        { status: 400 }
      );
    }

    const result = await submitContentFlagRepository({
      postId: body.postId,
      reason: body.reason,
      details: body.details ?? "",
      reporterId: actor.profile.id,
      reporterUsername: actor.profile.username,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("content_reports.submit", err);
  }
}
