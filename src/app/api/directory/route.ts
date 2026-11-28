import { NextRequest, NextResponse } from "next/server";
import { resolveRequestActor } from "@/lib/server-auth";
import {
  createAnnouncement,
  listAnnouncements,
  listBusinesses,
  listLocalities,
} from "@/lib/store";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { isDemoModeEnabled } from "@/lib/server-config";
import { isUuid, sanitizeText } from "@/lib/repositories/validation";
import {
  alignItemLocalityId,
  getLocalitySlugFromId,
  mapSupabaseLocalityRow,
  resolveDemoLocalityFilter,
} from "@/lib/localities";

async function getDemoDirectoryResponse(locality?: string) {
  const localities = await listLocalities();
  return NextResponse.json({
    localities,
    businesses: listBusinesses(locality),
    announcements: listAnnouncements(locality),
    isDatabaseConnected: false,
    isDemoFallback: true,
  });
}

export async function GET(req: NextRequest) {
  const locality = req.nextUrl.searchParams.get("locality") ?? undefined;
  if (isServerSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      if (isDemoModeEnabled()) return getDemoDirectoryResponse(locality);
      return NextResponse.json({ error: "Directory service unavailable." }, { status: 503 });
    }
    const localityQuery = supabase
      .from("localities")
      .select("id, slug, name, name_kn, taluk, district, pincode, center_lat, center_lng, description, active_reporters, is_primary")
      .order("name");

    let resolvedLocalityId: string | undefined = locality;
    if (resolvedLocalityId && resolvedLocalityId !== "all" && !isUuid(resolvedLocalityId)) {
      const slug = getLocalitySlugFromId(resolvedLocalityId);
      if (slug) {
        const { data: locMatch } = await supabase
          .from("localities")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        resolvedLocalityId = locMatch?.id;
      } else {
        resolvedLocalityId = undefined;
      }
    }

    let businessQuery = supabase
      .from("businesses")
      .select("id, locality_id, name, category, description, phone, address, hours, is_verified, featured_image_url, content_origin")
      .order("name");
    let announcementQuery = supabase
      .from("announcements")
      .select("id, locality_id, title, summary, issuer, urgency, valid_until, content_origin, created_at")
      .order("created_at", { ascending: false });
    announcementQuery = announcementQuery.or(
      `valid_until.is.null,valid_until.gte.${new Date().toISOString()}`
    );
    if (resolvedLocalityId && resolvedLocalityId !== "all") {
      businessQuery = businessQuery.eq("locality_id", resolvedLocalityId);
      announcementQuery = announcementQuery.eq("locality_id", resolvedLocalityId);
    }
    const [localityResult, businessResult, announcementResult] =
      await Promise.all([localityQuery, businessQuery, announcementQuery]);
    const error =
      localityResult.error ?? businessResult.error ?? announcementResult.error;
    if (error) {
      if (isDemoModeEnabled()) return getDemoDirectoryResponse(locality);
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if ((localityResult.data ?? []).length === 0 && isDemoModeEnabled()) {
      return getDemoDirectoryResponse(locality);
    }
    const localityNames = new Map(
      (localityResult.data ?? []).map((item) => [item.id, item.name])
    );

    let mappedBusinesses = (businessResult.data ?? []).map((item) => ({
      id: item.id,
      localityId: item.locality_id,
      localityName: localityNames.get(item.locality_id) ?? "",
      name: item.name,
      category: item.category,
      description: item.description,
      phone: item.phone ?? "",
      address: item.address,
      hours: item.hours ?? "",
      isVerified: item.is_verified,
      imageUrl: item.featured_image_url,
      contentOrigin: item.content_origin ?? "real",
      isDemoData: item.content_origin === "sample",
    }));

    let mappedAnnouncements = (announcementResult.data ?? []).map((item) => ({
      id: item.id,
      localityId: item.locality_id ?? undefined,
      localityName: item.locality_id
        ? localityNames.get(item.locality_id) ?? "Karavali"
        : "Karavali",
      title: item.title,
      summary: item.summary,
      issuer: item.issuer,
      urgency: item.urgency,
      validUntil: item.valid_until ?? "",
      createdAt: item.created_at,
      isDemoData: item.content_origin === "sample",
    }));

    const mappedLocalities = (localityResult.data ?? []).map((item, idx) =>
      mapSupabaseLocalityRow(item, idx)
    );
    if (isDemoModeEnabled()) {
      const demoLocFilter = resolveDemoLocalityFilter(locality, mappedLocalities);
      if (mappedBusinesses.length === 0) {
        const { count: totalBusinesses } = await supabase
          .from("businesses")
          .select("id", { count: "exact", head: true });
        if ((totalBusinesses ?? 0) === 0) {
          mappedBusinesses = listBusinesses(demoLocFilter).map((item) =>
            alignItemLocalityId(item, mappedLocalities)
          );
        }
      }
      if (mappedAnnouncements.length === 0) {
        const { count: totalAnnouncements } = await supabase
          .from("announcements")
          .select("id", { count: "exact", head: true });
        if ((totalAnnouncements ?? 0) === 0) {
          mappedAnnouncements = listAnnouncements(demoLocFilter).map((item) =>
            alignItemLocalityId(item, mappedLocalities)
          );
        }
      }
    }

    return NextResponse.json(
      {
        localities: mappedLocalities,
        businesses: mappedBusinesses,
        announcements: mappedAnnouncements,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  }
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Directory service unavailable." }, { status: 503 });
  }
  return getDemoDirectoryResponse(locality);
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveRequestActor(req);
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to perform this action." },
        { status: 401 }
      );
    }

    const body = await req.json();
    if (body.action === "create_announcement") {
      if (actor.profile.role === "citizen" || actor.profile.isSuspended) {
        return NextResponse.json(
          { error: "Forbidden: only authorised Pethri staff can publish bulletins." },
          { status: 403 }
        );
      }
      const title = sanitizeText(body.title, 200);
      const summary = sanitizeText(body.summary, 3000);
      const issuer = sanitizeText(body.issuer, 200);
      if (!title || !summary || !issuer) {
        return NextResponse.json(
          { error: "Title, summary, and issuer are required." },
          { status: 400 }
        );
      }
      if (isServerSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json({ error: "Directory service unavailable." }, { status: 503 });
        }
        const urgency =
          body.urgency === "advisory" || body.urgency === "urgent"
            ? body.urgency
            : "notice";
        const { data, error } = await supabase
          .from("announcements")
          .insert({
            locality_id: typeof body.localityId === "string" ? body.localityId : null,
            title,
            summary,
            issuer,
            urgency,
            created_by: actor.profile.id,
          })
          .select()
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 503 });
        }
        return NextResponse.json({ announcement: data }, { status: 201 });
      }
      if (!isDemoModeEnabled()) {
        return NextResponse.json({ error: "Directory service unavailable." }, { status: 503 });
      }
      const announcement = createAnnouncement({
        localityId: body.localityId,
        title,
        summary,
        issuer,
        urgency: body.urgency ?? "notice",
      });
      return NextResponse.json({ announcement }, { status: 201 });
    }

    if (
      body.action === "create_business" ||
      body.action === "update_business" ||
      body.action === "delete_business" ||
      body.action === "sample_cleanup"
    ) {
      if (actor.profile.role === "citizen" || actor.profile.isSuspended) {
        return NextResponse.json(
          { error: "Forbidden: authorised Pethri staff access required." },
          { status: 403 }
        );
      }
      if (!isServerSupabaseConfigured()) {
        return NextResponse.json(
          { error: "Directory & sample management requires Supabase." },
          { status: 503 }
        );
      }
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Directory service unavailable." },
          { status: 503 }
        );
      }

      if (body.action === "create_business") {
        const name = sanitizeText(body.name, 200);
        const category = sanitizeText(body.category, 100);
        const description = sanitizeText(body.description, 2000);
        const address = sanitizeText(body.address, 300);
        if (!name || !category || !description || !address || !body.localityId) {
          return NextResponse.json(
            { error: "Name, category, locality, description, and address are required." },
            { status: 400 }
          );
        }
        const { data, error } = await supabase
          .from("businesses")
          .insert({
            locality_id: body.localityId,
            name,
            category,
            description,
            phone: sanitizeText(body.phone, 40) || null,
            address,
            hours: sanitizeText(body.hours, 120) || null,
            is_verified: Boolean(body.isVerified),
            featured_image_url: sanitizeText(body.imageUrl, 500) || null,
            content_origin: "real",
          })
          .select()
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ business: data }, { status: 201 });
      }

      if (body.action === "update_business") {
        if (!body.id) {
          return NextResponse.json({ error: "Business ID is required." }, { status: 400 });
        }
        const updates: Record<string, unknown> = {};
        if (typeof body.name === "string" && body.name.trim()) updates.name = sanitizeText(body.name, 200);
        if (typeof body.category === "string" && body.category.trim()) updates.category = sanitizeText(body.category, 100);
        if (typeof body.description === "string" && body.description.trim()) updates.description = sanitizeText(body.description, 2000);
        if (typeof body.address === "string" && body.address.trim()) updates.address = sanitizeText(body.address, 300);
        if (typeof body.phone === "string") updates.phone = sanitizeText(body.phone, 40) || null;
        if (typeof body.hours === "string") updates.hours = sanitizeText(body.hours, 120) || null;
        if (typeof body.localityId === "string" && body.localityId) updates.locality_id = body.localityId;
        if (typeof body.isVerified === "boolean") updates.is_verified = body.isVerified;
        if (typeof body.imageUrl === "string") updates.featured_image_url = sanitizeText(body.imageUrl, 500) || null;

        const { data, error } = await supabase
          .from("businesses")
          .update(updates)
          .eq("id", body.id)
          .select()
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ business: data });
      }

      if (body.action === "delete_business") {
        if (!body.id) {
          return NextResponse.json({ error: "Business ID is required." }, { status: 400 });
        }
        const { error } = await supabase.from("businesses").delete().eq("id", body.id);
        if (error) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ deleted: true });
      }

      if (body.action === "sample_cleanup") {
        if (actor.profile.role !== "editor" && actor.profile.role !== "admin") {
          return NextResponse.json(
            { error: "Only Editors or Website Managers can run sample content cleanup." },
            { status: 403 }
          );
        }
        const mode = body.mode === "delete" ? "delete" : "unpublish";
        if (mode === "unpublish") {
          const [pRes, eRes] = await Promise.all([
            supabase
              .from("posts")
              .update({ moderation_status: "archived", archived_at: new Date().toISOString() })
              .eq("content_origin", "sample"),
            supabase
              .from("local_events")
              .update({ status: "draft" })
              .eq("content_origin", "sample"),
          ]);
          if (pRes.error) return NextResponse.json({ error: pRes.error.message }, { status: 400 });
          if (eRes.error) return NextResponse.json({ error: eRes.error.message }, { status: 400 });
          return NextResponse.json({ mode: "unpublish", ok: true });
        } else {
          // Strictly delete ONLY records marked content_origin = 'sample'; real content & users untouched
          const [pRes, eRes, bRes, aRes] = await Promise.all([
            supabase.from("posts").delete().eq("content_origin", "sample"),
            supabase.from("local_events").delete().eq("content_origin", "sample"),
            supabase.from("businesses").delete().eq("content_origin", "sample"),
            supabase.from("announcements").delete().eq("content_origin", "sample"),
          ]);
          const err = pRes.error ?? eRes.error ?? bRes.error ?? aRes.error;
          if (err) return NextResponse.json({ error: err.message }, { status: 400 });
          return NextResponse.json({ mode: "delete", ok: true });
        }
      }
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Malformed request" }, { status: 400 });
  }
}
