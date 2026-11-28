import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasActorPermission, resolveRequestActor } from "@/lib/server-auth";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { sanitizeText } from "@/lib/repositories/validation";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function POST(req: NextRequest) {
  const actor = await resolveRequestActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (!hasActorPermission(actor, "media")) {
    return NextResponse.json(
      { error: "Forbidden: official media upload permission required." },
      { status: 403 }
    );
  }
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Media upload requires Supabase Storage configuration." },
      { status: 503 }
    );
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Storage service unavailable." },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const caption = sanitizeText(String(formData.get("caption") ?? ""), 200);
    const localityId = sanitizeText(String(formData.get("localityId") ?? ""), 80);

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }
    const mime = file.type.toLowerCase();
    if (!ALLOWED_MIME.has(mime)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, and WebP images are supported." },
        { status: 400 }
      );
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const ext = mime.split("/")[1].replace("jpeg", "jpg");
    const storagePath = `editorial/${actor.profile.id}/${randomUUID()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabase.storage
      .from("public-editorial-media")
      .upload(storagePath, buffer, { contentType: mime, upsert: false });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 400 });
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("public-editorial-media").getPublicUrl(storagePath);

    await supabase.from("media_assets").insert({
      owner_id: actor.profile.id,
      locality_id: localityId || null,
      bucket_name: "public-editorial-media",
      storage_path: storagePath,
      public_url: publicUrl,
      mime_type: mime,
      media_type: "image",
      visibility: "public",
      is_official: true,
      caption: caption || file.name,
    });

    return NextResponse.json(
      {
        url: publicUrl,
        storagePath,
        label: caption || file.name,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 500 }
    );
  }
}
