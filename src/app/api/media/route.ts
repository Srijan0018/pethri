import { NextRequest, NextResponse } from "next/server";
import {
  hasActorPermission,
  resolveRequestActorForApi,
} from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { getOwnedEditorialStoragePath } from "@/lib/media-storage";
import { isMissingColumnError, sanitizeText } from "@/lib/repositories/validation";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (actor.profile.isSuspended || actor.profile.role === "citizen") {
      return NextResponse.json({ error: "Accredited staff access required." }, { status: 403 });
    }

    if (!isServerSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Media library requires Supabase." },
        { status: 503 }
      );
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Media service unavailable." }, { status: 503 });
    }

    type MediaAssetRow = {
      id: string;
      owner_id: string;
      locality_id: string | null;
      public_url: string;
      mime_type: string;
      media_type: string;
      visibility: string;
      is_official: boolean;
      caption: string | null;
      attribution?: string | null;
      file_size_bytes?: number | null;
      created_at: string;
    };

    const fullSelect =
      "id, owner_id, locality_id, public_url, mime_type, media_type, visibility, is_official, caption, attribution, file_size_bytes, created_at";
    const legacySelect =
      "id, owner_id, locality_id, public_url, mime_type, media_type, visibility, is_official, caption, created_at";

    let data: MediaAssetRow[] | null = null;
    let error: { code?: string; message: string } | null = null;
    const initialResult = await supabase
      .from("media_assets")
      .select(fullSelect)
      .order("created_at", { ascending: false })
      .limit(200);
    data = initialResult.data as MediaAssetRow[] | null;
    error = initialResult.error;
    if (isMissingColumnError(error)) {
      const legacy = await supabase
        .from("media_assets")
        .select(legacySelect)
        .order("created_at", { ascending: false })
        .limit(200);
      data = legacy.data as MediaAssetRow[] | null;
      error = legacy.error;
    }

    if (error) {
      return serviceUnavailableResponse("media.list", error);
    }

    const rows = (data ?? []) as MediaAssetRow[];
    const urls = [...new Set(rows.map((r) => r.public_url).filter(Boolean))];
    const localityIds = [
      ...new Set(rows.map((r) => r.locality_id).filter((v): v is string => Boolean(v))),
    ];

    const [
      { data: localities, error: localityError },
      { data: postMediaUsage, error: usageError },
    ] = await Promise.all([
      localityIds.length
        ? supabase.from("localities").select("id, name").in("id", localityIds)
        : Promise.resolve({
            data: [] as Array<{ id: string; name: string }>,
            error: null,
          }),
      urls.length
        ? supabase
            .from("post_media")
            .select("public_url, post:posts!post_media_post_id_fkey(moderation_status)")
            .in("public_url", urls)
        : Promise.resolve({
            data: [] as Array<{
              public_url: string;
              post?: { moderation_status?: string } | Array<{ moderation_status?: string }> | null;
            }>,
            error: null,
          }),
    ]);
    if (localityError) {
      return serviceUnavailableResponse("media.localities.read", localityError);
    }
    if (usageError) {
      return serviceUnavailableResponse("media.usage.read", usageError);
    }

    const localityMap = new Map(
      (localities ?? []).map((loc) => [loc.id, loc.name])
    );

    const usageMap = new Map<string, { count: number; published: boolean }>();
    for (const usage of postMediaUsage ?? []) {
      const current = usageMap.get(usage.public_url) ?? { count: 0, published: false };
      current.count += 1;
      const postObj = Array.isArray(usage.post) ? usage.post[0] : usage.post;
      if (postObj?.moderation_status === "approved") {
        current.published = true;
      }
      usageMap.set(usage.public_url, current);
    }

    const assets = rows.map((row) => {
      const usage = usageMap.get(row.public_url);
      return {
        id: row.id,
        ownerId: row.owner_id,
        localityId: row.locality_id,
        localityName: row.locality_id ? localityMap.get(row.locality_id) ?? "" : "",
        publicUrl: row.public_url,
        mimeType: row.mime_type,
        mediaType: row.media_type,
        visibility: row.visibility,
        isOfficial: Boolean(row.is_official),
        caption: row.caption ?? null,
        attribution: row.attribution ?? null,
        fileSizeBytes: row.file_size_bytes ?? null,
        usedInPublishedPosts: Boolean(usage?.published),
        usageCount: usage?.count ?? 0,
        createdAt: row.created_at,
      };
    });

    return NextResponse.json(
      { assets },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    return serviceUnavailableResponse("media.list", err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;
    if (!actor) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (!hasActorPermission(actor, "media")) {
      return NextResponse.json(
        { error: "Forbidden: official media permission required." },
        { status: 403 }
      );
    }
    if (!isServerSupabaseConfigured()) {
      return NextResponse.json({ error: "Media service unavailable." }, { status: 503 });
    }

    const assetId = sanitizeText(req.nextUrl.searchParams.get("id"), 80);
    if (!assetId) {
      return NextResponse.json({ error: "Asset ID is required." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ error: "Media service unavailable." }, { status: 503 });
    }

    const { data: asset, error: lookupError } = await supabase
      .from("media_assets")
      .select("id, owner_id, public_url, bucket_name, is_official")
      .eq("id", assetId)
      .maybeSingle();

    if (lookupError) {
      return serviceUnavailableResponse("media.delete.lookup", lookupError);
    }
    if (!asset) {
      return NextResponse.json({ error: "Media asset not found." }, { status: 404 });
    }
    if (
      asset.bucket_name !== "public-editorial-media" ||
      !asset.is_official
    ) {
      return NextResponse.json(
        { error: "Only official public media can be removed from this library." },
        { status: 409 }
      );
    }
    if (actor.profile.role !== "admin" && asset.owner_id !== actor.profile.id) {
      return NextResponse.json(
        { error: "Only the uploader or a Website Manager may remove this media asset." },
        { status: 403 }
      );
    }

    const { data: linkedMedia, error: linkErr } = await supabase
      .from("post_media")
      .select("post:posts!post_media_post_id_fkey(moderation_status)")
      .eq("public_url", asset.public_url)
      .limit(50);

    if (linkErr) {
      return serviceUnavailableResponse("media.delete.usage_check", linkErr);
    }

    if ((linkedMedia ?? []).length > 0) {
      return NextResponse.json(
        { error: "Remove this asset from its articles before deleting it." },
        { status: 409 }
      );
    }

    const storagePath = getOwnedEditorialStoragePath(
      asset.public_url,
      asset.bucket_name,
      asset.owner_id
    );
    if (!storagePath) {
      return NextResponse.json(
        { error: "The media object's storage location could not be verified." },
        { status: 409 }
      );
    }

    const { error: storageError } = await supabase.storage
      .from(asset.bucket_name)
      .remove([storagePath]);
    if (storageError) {
      return serviceUnavailableResponse("media.delete.storage", storageError);
    }

    const { error: deleteError } = await supabase
      .from("media_assets")
      .delete()
      .eq("id", assetId);

    if (deleteError) {
      return serviceUnavailableResponse("media.delete", deleteError);
    }

    return NextResponse.json({ deletedId: assetId });
  } catch (err) {
    return serviceUnavailableResponse("media.delete", err);
  }
}
