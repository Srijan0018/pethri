import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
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
import {
  isMissingColumnError,
  isUuid,
  sanitizeHttpUrl,
  sanitizeText,
} from "@/lib/repositories/validation";
import {
  getLocalitySlugFromId,
  mapSupabaseLocalityRow,
} from "@/lib/localities";

interface SupabaseBusinessRow {
  id: string;
  locality_id: string;
  name: string;
  category: string;
  description: string;
  phone: string | null;
  address: string;
  hours: string | null;
  is_verified: boolean;
  featured_image_url: string | null;
  website_url?: string | null;
  source_url?: string | null;
  content_origin?: "sample" | "real" | null;
}

interface SupabaseAnnouncementRow {
  id: string;
  locality_id: string | null;
  title: string;
  summary: string;
  issuer: string;
  urgency: "notice" | "advisory" | "urgent";
  valid_until: string | null;
  source_url?: string | null;
  content_origin?: "sample" | "real" | null;
  created_at: string;
}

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
      return NextResponse.json(
        { error: "Directory database client is unavailable." },
        { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }
    const localityQuery = supabase
      .from("localities")
      .select("id, slug, name, name_kn, taluk, district, pincode, center_lat, center_lng, description, active_reporters, is_primary")
      .order("name");

    let resolvedLocalityId: string | undefined = locality;
    if (resolvedLocalityId && resolvedLocalityId !== "all" && !isUuid(resolvedLocalityId)) {
      const slug = getLocalitySlugFromId(resolvedLocalityId);
      if (slug) {
        const { data: locMatch, error: localityLookupError } = await supabase
          .from("localities")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (localityLookupError) {
          return serviceUnavailableResponse(
            "directory.locality_lookup",
            localityLookupError
          );
        }
        resolvedLocalityId = locMatch?.id;
      } else {
        resolvedLocalityId = undefined;
      }
    }

    const buildBizQuery = (cols: string) => {
      let q = supabase.from("businesses").select(cols).order("name");
      if (resolvedLocalityId && resolvedLocalityId !== "all") {
        q = q.eq("locality_id", resolvedLocalityId);
      }
      return q;
    };
    const buildAnnQuery = (cols: string) => {
      let q = supabase
        .from("announcements")
        .select(cols)
        .order("created_at", { ascending: false })
        .or(`valid_until.is.null,valid_until.gte.${new Date().toISOString()}`);
      if (resolvedLocalityId && resolvedLocalityId !== "all") {
        q = q.eq("locality_id", resolvedLocalityId);
      }
      return q;
    };

    const bizBaseCols =
      "id, locality_id, name, category, description, phone, address, hours, is_verified, featured_image_url, content_origin";
    const annBaseCols =
      "id, locality_id, title, summary, issuer, urgency, valid_until, content_origin, created_at";

    const [localityResult, initialBusinessResult, initialAnnouncementResult] =
      await Promise.all([
        localityQuery,
        buildBizQuery(`${bizBaseCols}, website_url, source_url`),
        buildAnnQuery(`${annBaseCols}, source_url`),
      ]);
    let businessResult = initialBusinessResult;
    let announcementResult = initialAnnouncementResult;

    if (
      businessResult.error &&
      /does not exist|PGRST204|42703/i.test(
        `${businessResult.error.code ?? ""} ${businessResult.error.message}`
      )
    ) {
      businessResult = await buildBizQuery(bizBaseCols);
    }
    if (
      announcementResult.error &&
      /does not exist|PGRST204|42703/i.test(
        `${announcementResult.error.code ?? ""} ${announcementResult.error.message}`
      )
    ) {
      announcementResult = await buildAnnQuery(annBaseCols);
    }

    const error =
      localityResult.error ?? businessResult.error ?? announcementResult.error;
    if (error) {
      return serviceUnavailableResponse("directory.read", error);
    }

    const localityNames = new Map(
      (localityResult.data ?? []).map((item) => [item.id, item.name])
    );

    const mappedBusinesses = (
      (businessResult.data ?? []) as unknown as SupabaseBusinessRow[]
    ).map((item) => ({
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
      imageUrl: item.featured_image_url ?? undefined,
      websiteUrl: item.website_url ?? null,
      sourceUrl: item.source_url ?? null,
      contentOrigin: item.content_origin ?? "real",
      isDemoData: item.content_origin === "sample",
    }));

    const mappedAnnouncements = (
      (announcementResult.data ?? []) as unknown as SupabaseAnnouncementRow[]
    ).map((item) => ({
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
      sourceUrl: item.source_url ?? null,
      createdAt: item.created_at,
      isDemoData: item.content_origin === "sample",
    }));

    const mappedLocalities = (localityResult.data ?? []).map((item, idx) =>
      mapSupabaseLocalityRow(item, idx)
    );

    return NextResponse.json(
      {
        localities: mappedLocalities,
        businesses: mappedBusinesses,
        announcements: mappedAnnouncements,
        isDatabaseConnected: true,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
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
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to perform this action." },
        { status: 401 }
      );
    }

    const body = await req.json();
    if (body.action === "create_announcement") {
      if (actor.profile.isSuspended || !hasActorPermission(actor, "publish")) {
        return NextResponse.json(
          { error: "Forbidden: publishing permission is required for bulletins." },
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
        if (error) return serviceUnavailableResponse("directory.announcement.create", error);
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
      if (
        actor.profile.isSuspended ||
        (actor.profile.role !== "editor" && actor.profile.role !== "admin")
      ) {
        return NextResponse.json(
          { error: "Forbidden: Editor or Website Manager access is required." },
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
        const baseBizInsert = {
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
        };
        const cleanWebsiteUrl = sanitizeHttpUrl(body.websiteUrl);
        const insertPayload: Record<string, unknown> = cleanWebsiteUrl
          ? { ...baseBizInsert, website_url: cleanWebsiteUrl, source_url: cleanWebsiteUrl }
          : { ...baseBizInsert };
        let { data, error } = await supabase
          .from("businesses")
          .insert(insertPayload)
          .select()
          .single();
        if (isMissingColumnError(error)) {
          ({ data, error } = await supabase
            .from("businesses")
            .insert(baseBizInsert)
            .select()
            .single());
        }
        if (error) return serviceUnavailableResponse("directory.business.create", error);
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
        if (typeof body.websiteUrl === "string") {
          const cleanWebsite = sanitizeHttpUrl(body.websiteUrl);
          updates.website_url = cleanWebsite;
          updates.source_url = cleanWebsite;
        }
        if (Object.keys(updates).length === 0) {
          return NextResponse.json(
            { error: "At least one business field is required." },
            { status: 400 }
          );
        }

        const { data, error } = await supabase
          .from("businesses")
          .update(updates)
          .eq("id", body.id)
          .select()
          .maybeSingle();
        if (error) return serviceUnavailableResponse("directory.business.update", error);
        if (!data) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }
        return NextResponse.json({ business: data });
      }

      if (body.action === "delete_business") {
        if (!body.id) {
          return NextResponse.json({ error: "Business ID is required." }, { status: 400 });
        }
        const { data, error } = await supabase
          .from("businesses")
          .delete()
          .eq("id", body.id)
          .select("id")
          .maybeSingle();
        if (error) return serviceUnavailableResponse("directory.business.delete", error);
        if (!data) {
          return NextResponse.json({ error: "Business not found." }, { status: 404 });
        }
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
          if (pRes.error) return serviceUnavailableResponse("directory.samples.archive_posts", pRes.error);
          if (eRes.error) return serviceUnavailableResponse("directory.samples.archive_events", eRes.error);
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
          if (err) return serviceUnavailableResponse("directory.samples.delete", err);
          return NextResponse.json({ mode: "delete", ok: true });
        }
      }
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    return serviceUnavailableResponse("directory.action", error);
  }
}
