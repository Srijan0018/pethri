import { NextRequest, NextResponse } from "next/server";
import { hasActorPermission, resolveRequestActor } from "@/lib/server-auth";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { isDemoModeEnabled } from "@/lib/server-config";
import {
  getLiveBroadcast,
  listLiveStreams,
  listLocalities,
  listPlaylists,
  listProfiles,
  postLiveChatMessage,
  sendLiveReaction,
  togglePlaylistSubscription,
  updateLiveBroadcast,
} from "@/lib/store";
import { getEventsRepository, toggleEventRsvpRepository } from "@/lib/repositories/events";
import {
  toggleFollowLocalityRepository,
  toggleFollowReporterRepository,
  toggleFollowTopicRepository,
} from "@/lib/repositories/engagement";
import { isUuid, isValidCategory } from "@/lib/repositories/validation";
import {
  alignItemLocalityId,
  getLocalitySlugFromId,
  resolveDemoLocalityFilter,
} from "@/lib/localities";

export async function GET(req: NextRequest) {
  const locality = req.nextUrl.searchParams.get("locality") ?? undefined;
  const eventsResult = await getEventsRepository({ locality });

  if (isServerSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Broadcast service unavailable." },
        { status: 503 }
      );
    }

    let resolvedLocalityId: string | undefined = locality;
    if (resolvedLocalityId && resolvedLocalityId !== "all" && !isUuid(resolvedLocalityId)) {
      const slug = getLocalitySlugFromId(resolvedLocalityId);
      if (slug) {
        const { data: locRow } = await supabase
          .from("localities")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        resolvedLocalityId = locRow?.id;
      } else {
        resolvedLocalityId = undefined;
      }
    }

    let broadcastQuery = supabase
      .from("live_broadcasts")
      .select(
        "id, title, summary, channel_name, locality_id, host_id, is_live, viewer_count, reactions_count, poster_url, started_at, ended_at, locality:localities(name)"
      )
      .order("started_at", { ascending: false })
      .limit(10);
    if (resolvedLocalityId && resolvedLocalityId !== "all") {
      broadcastQuery = broadcastQuery.eq("locality_id", resolvedLocalityId);
    }

    const [broadcastRes, playlistRes, profileRes] = await Promise.all([
      broadcastQuery,
      supabase
        .from("playlists")
        .select("id, slug, title, description, cover_url, subscribers_count")
        .order("subscribers_count", { ascending: false }),
      supabase
        .from("profiles")
        .select(
          "id, username, full_name, avatar_url, bio, role, home_locality_id, is_verified_reporter, is_suspended, followers_count, created_at"
        )
        .eq("is_verified_reporter", true)
        .eq("is_suspended", false)
        .limit(50),
    ]);

    if (broadcastRes.error) {
      if (isDemoModeEnabled()) {
        return NextResponse.json({
          broadcast: getLiveBroadcast(),
          liveStreams: listLiveStreams(locality),
          playlists: listPlaylists(),
          events: eventsResult.events,
          profiles: listProfiles(),
        });
      }
      return NextResponse.json(
        { error: broadcastRes.error.message },
        { status: 503 }
      );
    }
    if (playlistRes.error) {
      if (isDemoModeEnabled()) {
        return NextResponse.json({
          broadcast: getLiveBroadcast(),
          liveStreams: listLiveStreams(locality),
          playlists: listPlaylists(),
          events: eventsResult.events,
          profiles: listProfiles(),
        });
      }
      return NextResponse.json(
        { error: playlistRes.error.message },
        { status: 503 }
      );
    }
    if (profileRes.error) {
      if (isDemoModeEnabled()) {
        return NextResponse.json({
          broadcast: getLiveBroadcast(),
          liveStreams: listLiveStreams(locality),
          playlists: listPlaylists(),
          events: eventsResult.events,
          profiles: listProfiles(),
        });
      }
      return NextResponse.json(
        { error: profileRes.error.message },
        { status: 503 }
      );
    }

    const streams = (broadcastRes.data ?? []).map((b) => {
      const loc = Array.isArray(b.locality) ? b.locality[0] : b.locality;
      return {
        id: b.id,
        title: b.title,
        summary: b.summary,
        channelName: b.channel_name,
        localityId: b.locality_id ?? "",
        localityName: (loc as { name?: string } | null)?.name ?? "Karavali",
        category: "news" as const,
        streamSourceKind: "official_newsroom" as const,
        hostName: "Pethri Newsroom Desk",
        hostUsername: "pethri_desk",
        isLive: b.is_live,
        viewerCount: b.viewer_count ?? 0,
        reactionsCount: b.reactions_count ?? 0,
        posterUrl: b.poster_url ?? "/images/photos/pethri-town.jpg",
        startedAt: b.started_at,
        chatMessages: [],
      };
    });

    const playlists = (playlistRes.data ?? []).map((pl) => ({
      id: pl.id,
      slug: pl.slug,
      title: pl.title,
      description: pl.description,
      coverUrl: pl.cover_url ?? "/images/photos/pethri-town.jpg",
      subscribersCount: pl.subscribers_count ?? 0,
      subscribedByMe: false,
    }));

    const profiles = (profileRes.data ?? []).map((p) => ({
      id: p.id,
      username: p.username,
      fullName: p.full_name,
      avatarUrl: p.avatar_url ?? "/images/scenes/avatar-roshan.svg",
      bio: p.bio ?? "",
      role: p.role,
      homeLocalityId: p.home_locality_id ?? "",
      homeLocalityName: "",
      isVerifiedReporter: p.is_verified_reporter,
      isSuspended: p.is_suspended,
      joinedAt: p.created_at,
      contributionsCount: 0,
      followersCount: p.followers_count ?? 0,
    }));

    const activeLocalities = await listLocalities();
    const demoLocalityFilter = resolveDemoLocalityFilter(
      locality,
      activeLocalities
    );
    const finalStreams =
      streams.length > 0
        ? streams
        : isDemoModeEnabled()
          ? listLiveStreams(demoLocalityFilter).map((s) =>
              alignItemLocalityId(s, activeLocalities)
            )
          : [];
    const finalPlaylists =
      playlists.length > 0
        ? playlists
        : isDemoModeEnabled()
          ? listPlaylists()
          : [];
    const finalProfiles =
      profiles.length > 0
        ? profiles
        : isDemoModeEnabled()
          ? listProfiles()
          : [];

    return NextResponse.json({
      broadcast:
        finalStreams.find((s) => s.isLive) ??
        finalStreams[0] ??
        (isDemoModeEnabled() ? getLiveBroadcast() : null),
      liveStreams: finalStreams,
      playlists: finalPlaylists,
      events: eventsResult.events,
      profiles: finalProfiles,
    });
  }

  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Broadcast service unavailable." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    broadcast: getLiveBroadcast(),
    liveStreams: listLiveStreams(locality),
    playlists: listPlaylists(),
    events: eventsResult.events,
    profiles: listProfiles().map((p) => ({
      ...p,
    })),
  });
}

export async function POST(req: NextRequest) {
  try {
    const actor = await resolveRequestActor(req);
    if (!actor) {
      return NextResponse.json(
        { error: "Unauthorized: sign in to interact." },
        { status: 401 }
      );
    }
    if (actor.profile.isSuspended) {
      return NextResponse.json(
        { error: "Forbidden: suspended accounts cannot perform this action." },
        { status: 403 }
      );
    }

    const body = await req.json();

    if (body.action === "update_broadcast") {
      if (!hasActorPermission(actor, "live")) {
        return NextResponse.json(
          {
            error:
              "Forbidden: only authorised staff with active live broadcast permission can operate Live Broadcasts.",
          },
          { status: 403 }
        );
      }

      if (isServerSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json(
            { error: "Broadcast service unavailable." },
            { status: 503 }
          );
        }
        const { data: broadcast, error } = await supabase
          .from("live_broadcasts")
          .insert({
            title: String(body.title ?? "Pethri Live Desk").slice(0, 200),
            summary: String(body.summary ?? "").slice(0, 2000),
            locality_id: body.localityId || null,
            host_id: actor.profile.id,
            is_live: Boolean(body.isLive),
            ended_at: body.isLive ? null : new Date().toISOString(),
          })
          .select()
          .single();
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
        return NextResponse.json({ broadcast });
      }

      const result = updateLiveBroadcast({
        actorId: actor.profile.id,
        isLive: body.isLive,
        title: body.title,
        summary: body.summary,
        localityId: body.localityId,
      });
      if (result.error) {
        return NextResponse.json({ error: result.error }, { status: 403 });
      }
      return NextResponse.json({ broadcast: result.broadcast });
    }

    if (body.action === "create_community_stream") {
      return NextResponse.json(
        {
          error:
            "Forbidden: public users cannot start public live broadcasts. Only authorised Pethri newsroom staff can operate live broadcasts.",
        },
        { status: 403 }
      );
    }

    if (body.action === "send_live_chat") {
      if (isServerSupabaseConfigured() && isUuid(body.streamId)) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json(
            { error: "Live chat unavailable." },
            { status: 503 }
          );
        }
        const { error } = await supabase.from("live_chat_messages").insert({
          broadcast_id: body.streamId,
          sender_id: actor.profile.id,
          message_text: String(body.text ?? "").trim().slice(0, 500),
        });
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 400 });
        }
        return NextResponse.json({ sent: true });
      }
      if (!isDemoModeEnabled()) {
        return NextResponse.json({ error: "Live chat unavailable." }, { status: 503 });
      }
      const stream = postLiveChatMessage(body.streamId, {
        senderName: actor.profile.fullName,
        senderHandle: actor.profile.username,
        text: body.text ?? "",
      });
      if (!stream) {
        return NextResponse.json({ error: "Stream not found" }, { status: 404 });
      }
      return NextResponse.json({ stream });
    }

    if (body.action === "send_live_reaction") {
      if (isServerSupabaseConfigured() && isUuid(body.streamId)) {
        return NextResponse.json({ reacted: true });
      }
      if (!isDemoModeEnabled()) {
        return NextResponse.json({ error: "Live reactions unavailable." }, { status: 503 });
      }
      const stream = sendLiveReaction(body.streamId);
      if (!stream) {
        return NextResponse.json({ error: "Stream not found" }, { status: 404 });
      }
      return NextResponse.json({ stream });
    }

    if (body.action === "toggle_event_rsvp") {
      const result = await toggleEventRsvpRepository(body.eventId, actor.profile.id);
      return NextResponse.json(result);
    }

    if (
      body.action === "toggle_playlist_subscription" ||
      body.action === "toggle_playlist_subscribe"
    ) {
      if (isServerSupabaseConfigured() && isUuid(body.playlistId)) {
        const supabase = await createSupabaseServerClient();
        if (!supabase) {
          return NextResponse.json(
            { error: "Playlists service unavailable." },
            { status: 503 }
          );
        }
        const { data: existing, error: lookupErr } = await supabase
          .from("playlist_subscriptions")
          .select("playlist_id")
          .eq("playlist_id", body.playlistId)
          .eq("user_id", actor.profile.id)
          .maybeSingle();
        if (lookupErr) {
          return NextResponse.json({ error: lookupErr.message }, { status: 400 });
        }
        const subRes = existing
          ? await supabase
              .from("playlist_subscriptions")
              .delete()
              .eq("playlist_id", body.playlistId)
              .eq("user_id", actor.profile.id)
          : await supabase
              .from("playlist_subscriptions")
              .insert({ playlist_id: body.playlistId, user_id: actor.profile.id });
        if (subRes.error) {
          return NextResponse.json(
            { error: subRes.error.message },
            { status: 400 }
          );
        }
        return NextResponse.json({ subscribed: !existing });
      }
      const playlist = togglePlaylistSubscription(body.playlistId);
      if (!playlist) {
        return NextResponse.json(
          { error: "Playlist not found" },
          { status: 404 }
        );
      }
      return NextResponse.json({ playlist });
    }

    if (body.action === "toggle_follow_locality") {
      const result = await toggleFollowLocalityRepository(body.localityId, actor.profile.id);
      return NextResponse.json(result);
    }

    if (body.action === "toggle_follow_profile") {
      const result = await toggleFollowReporterRepository(body.profileId, actor.profile.id);
      return NextResponse.json(result);
    }

    if (body.action === "toggle_follow_topic") {
      if (typeof body.categorySlug !== "string" || !isValidCategory(body.categorySlug)) {
        return NextResponse.json({ error: "Invalid topic." }, { status: 400 });
      }
      const result = await toggleFollowTopicRepository(
        body.categorySlug,
        actor.profile.id
      );
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Malformed request" },
      { status: 400 }
    );
  }
}
