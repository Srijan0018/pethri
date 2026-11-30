import { NextRequest, NextResponse } from "next/server";
import { resolveRequestActorForApi } from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { listLocalities } from "@/lib/store";
import { isDemoModeEnabled } from "@/lib/server-config";
import { sanitizeText } from "@/lib/repositories/validation";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET() {
  try {
    if (!isServerSupabaseConfigured()) {
      if (isDemoModeEnabled()) {
        return NextResponse.json({ localities: await listLocalities() });
      }
      return NextResponse.json(
        { error: "Locality service unavailable." },
        { status: 503 }
      );
    }
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Locality service unavailable." },
        { status: 503 }
      );
    }

    const { data, error } = await supabase
      .from("localities")
      .select(
        "id, slug, name, name_kn, taluk, district, pincode, center_lat, center_lng, description, active_reporters, is_primary"
      )
      .order("is_primary", { ascending: false })
      .order("name", { ascending: true });

    if (error) {
      return serviceUnavailableResponse("localities.read", error);
    }

    return NextResponse.json({
      localities: (data ?? []).map((loc) => ({
        id: loc.id,
        slug: loc.slug,
        name: loc.name,
        nameKn: loc.name_kn ?? "",
        taluk: loc.taluk ?? "",
        district: loc.district ?? "",
        pincode: loc.pincode ?? "",
        centerLat: loc.center_lat,
        centerLng: loc.center_lng,
        mapX: 50,
        mapY: 50,
        description: loc.description ?? "",
        activeReporters: loc.active_reporters ?? 0,
        isPrimary: Boolean(loc.is_primary),
      })),
    });
  } catch (error) {
    return serviceUnavailableResponse("localities.read.exception", error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor || actor.authSource !== "supabase") {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (actor.profile.isSuspended || actor.profile.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden: Website Manager role required to update localities." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase required." }, { status: 503 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Locality service unavailable." }, { status: 503 });
    }

    const body = await req.json();
    const id = sanitizeText(body.id, 80);
    if (!id) {
      return NextResponse.json({ error: "Locality ID is required." }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.nameKn === "string") {
      updates.name_kn = sanitizeText(body.nameKn, 120) || null;
    }
    if (typeof body.description === "string") {
      updates.description = sanitizeText(body.description, 600);
    }
    if (typeof body.pincode === "string") {
      updates.pincode = sanitizeText(body.pincode, 12);
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: "No locality fields provided." }, { status: 400 });
    }

    const { error } = await supabase
      .from("localities")
      .update(updates)
      .eq("id", id);

    if (error) {
      return serviceUnavailableResponse("localities.update", error);
    }

    return NextResponse.json({ updated: true, id });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("localities.update.exception", error);
  }
}
