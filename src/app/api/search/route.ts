import { NextRequest, NextResponse } from "next/server";
import { getPostsRepository } from "@/lib/repositories/posts";
import { sanitizeText } from "@/lib/repositories/validation";
import { mapSupabaseLocalityRow } from "@/lib/localities";
import { resolveRequestActorForApi } from "@/lib/server-auth";
import { serviceUnavailableResponse } from "@/lib/api-errors";
import { isDemoModeEnabled } from "@/lib/server-config";
import { listLocalities, listProfiles } from "@/lib/store";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const query = sanitizeText(req.nextUrl.searchParams.get("q"), 100);
  const locality = sanitizeText(req.nextUrl.searchParams.get("locality"), 100);
  const category = sanitizeText(req.nextUrl.searchParams.get("category"), 40);
  const verification = sanitizeText(
    req.nextUrl.searchParams.get("verification"),
    40
  );
  const limitValue = Number.parseInt(
    req.nextUrl.searchParams.get("limit") ?? "20",
    10
  );
  const limit = Number.isFinite(limitValue)
    ? Math.max(1, Math.min(limitValue, 50))
    : 20;

  try {
    const resolution = await resolveRequestActorForApi(req);
    if (resolution.response) return resolution.response;
    const actor = resolution.actor;

    const [postResult, allPostsResult, localities, profiles] = await Promise.all([
      getPostsRepository({
        search: query || undefined,
        locality: locality || undefined,
        category: category || undefined,
        verification: verification || undefined,
        viewerId: actor?.profile.id,
        limit,
      }),
      getPostsRepository({
        viewerId: actor?.profile.id,
        limit: 50,
      }),
      listLocalities(),
      Promise.resolve(listProfiles()),
    ]);

    const localityCounts: Record<string, number> = {};
    for (const post of allPostsResult.posts) {
      const matchedLoc = localities.find(
        (loc) =>
          loc.id === post.localityId ||
          loc.name.toLowerCase() === post.localityName.toLowerCase()
      );
      const key = matchedLoc?.id ?? post.localityId;
      localityCounts[key] = (localityCounts[key] ?? 0) + 1;
    }

    let matchingLocalities = localities.filter((item) => {
      const match =
        `${item.name} ${item.nameKn ?? ""} ${item.taluk} ${item.district}`
          .toLowerCase()
          .includes(query.toLowerCase());
      return !query || match;
    });

    const demoReporters = profiles
      .filter((profile) => profile.isVerifiedReporter && !profile.isSuspended)
      .filter(
        (profile) =>
          !query ||
          `${profile.fullName} ${profile.username} ${profile.homeLocalityName}`
            .toLowerCase()
            .includes(query.toLowerCase())
      )
      .slice(0, 12);

    let matchingReporters = demoReporters;

    if (isServerSupabaseConfigured()) {
      try {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          const searchTerm = query.replace(/[,%_()\\"']/g, " ");
          let localityRequest = supabase
            .from("localities")
            .select(
              "id, slug, name, name_kn, taluk, district, pincode, center_lat, center_lng, description, active_reporters, is_primary"
            )
            .limit(12);
          let reporterRequest = supabase
            .from("public_reporter_profiles")
            .select(
              "id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, followers_count, created_at"
            )
            .eq("is_verified_reporter", true)
            .limit(12);
          if (query) {
            localityRequest = localityRequest.or(
              `name.ilike.%${searchTerm}%,name_kn.ilike.%${searchTerm}%,taluk.ilike.%${searchTerm}%`
            );
            reporterRequest = reporterRequest.or(
              `full_name.ilike.%${searchTerm}%,username.ilike.%${searchTerm}%`
            );
          }
          const [localityResult, reporterResult] = await Promise.all([
            localityRequest,
            reporterRequest,
          ]);
          if (localityResult.error) throw localityResult.error;
          if (reporterResult.error) throw reporterResult.error;

          if ((localityResult.data ?? []).length > 0) {
            matchingLocalities = (localityResult.data ?? []).map((item, idx) =>
              mapSupabaseLocalityRow(item, idx)
            );
          }

          const reporterRows = reporterResult.data ?? [];
          if (reporterRows.length > 0 || !isDemoModeEnabled()) {
            const followedIds = new Set<string>();
            if (actor && reporterRows.length > 0) {
              const { data: followRows, error: followError } = await supabase
                .from("user_follows")
                .select("target_profile_id")
                .eq("follower_id", actor.profile.id)
                .in(
                  "target_profile_id",
                  reporterRows.map((row) => row.id)
                );
              if (followError) throw followError;
              followRows?.forEach((row) =>
                followedIds.add(row.target_profile_id)
              );
            }

            matchingReporters = reporterRows.map((item) => ({
              id: item.id,
              username: item.username,
              fullName: item.full_name,
              avatarUrl: item.avatar_url ?? "/images/scenes/avatar-roshan.svg",
              bio: item.bio ?? "",
              role: item.role,
              homeLocalityId: item.home_locality_id ?? "",
              homeLocalityName:
                localities.find((loc) => loc.id === item.home_locality_id)
                  ?.name ?? "Karavali",
              isVerifiedReporter: item.is_verified_reporter,
              joinedAt: item.created_at ?? "",
              contributionsCount: 0,
              followersCount: item.followers_count ?? 0,
              followedByMe: followedIds.has(item.id),
            }));
          }
        }
      } catch (supabaseError) {
        if (!isDemoModeEnabled()) {
          throw supabaseError;
        }
      }
    } else if (!isDemoModeEnabled()) {
      return NextResponse.json(
        { error: "Search service is unavailable." },
        { status: 503 }
      );
    }

    return NextResponse.json({
      posts: postResult.posts,
      total: postResult.total,
      localities: matchingLocalities,
      reporters: matchingReporters,
      localityCounts,
    });
  } catch (error) {
    return serviceUnavailableResponse("search.read", error);
  }
}
