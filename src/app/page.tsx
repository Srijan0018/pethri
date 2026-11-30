"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileEdit,
  FileText,
  MapPin,
  Megaphone,
  Phone,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import {
  AnimatedLiveIndicator,
  AnimatedNavPill,
  EditorialReveal,
  GsapImageMask,
  MaskedHeadlineReveal,
  ScrollParallaxLayer,
  StaggerGroup,
  StaggerItem,
} from "@/components/MotionPrimitives";
import { usePethri } from "@/components/PethriProvider";
import { RelativeTime } from "@/components/RelativeTime";
import { VerificationBadge } from "@/components/VerificationBadge";
import { CATEGORY_META, cn } from "@/lib/utils";
import type {
  LocalEvent,
  PostCategory,
  PostItem,
} from "@/types/pethri";

const businessCardAccents = [
  "border-t-[#127B84] from-sea-glass",
  "border-t-[#D98A33] from-coastal-sand",
  "border-t-[#E3131B] from-coral-tint",
  "border-t-[#5678B5] from-[#EEF2FA]",
];

export default function PethriPulseHomePage() {
  const {
    localities,
    businesses,
    announcements,
    directoryLoading,
    directoryError,
    refreshDirectory,
    activeLocalityId,
    setActiveLocalityId,
    requireAuth,
    language,
    dict,
    showToast,
  } = usePethri();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<
    PostCategory | "all"
  >("all");
  const [featuredSelection, setFeaturedSelection] = useState({
    scope: "",
    index: 0,
  });
  const [slideDirection, setSlideDirection] = useState(1);
  const [isCarouselHovered, setIsCarouselHovered] = useState(false);
  const [isCarouselFocused, setIsCarouselFocused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const featuredScopeKey = `${activeLocalityId}:${selectedCategory}`;

  // Load events only when locality changes
  useEffect(() => {
    let active = true;
    const eventParams = new URLSearchParams({ time: "upcoming", limit: "4" });
    if (activeLocalityId !== "all") {
      eventParams.set("locality", activeLocalityId);
    }
    fetch(`/api/events?${eventParams.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.events) {
          setEvents(data.events);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeLocalityId]);

  // Load scoped posts (capped at 18 for fast payload & render)
  useEffect(() => {
    let active = true;
    const loadPosts = async () => {
      setLoading(true);
      setLoadError(null);
      const postParams = new URLSearchParams({ limit: "18" });
      if (activeLocalityId !== "all") {
        postParams.set("locality", activeLocalityId);
      }
      if (selectedCategory !== "all") {
        postParams.set("category", selectedCategory);
      }
      try {
        const postsResponse = await fetch(`/api/posts?${postParams.toString()}`);
        const postsData = await postsResponse.json();
        if (!postsResponse.ok) {
          throw new Error(
            postsData.error ?? "Unable to load the latest local news."
          );
        }
        if (!active) return;
        setPosts(postsData.posts ?? []);
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Unable to load the latest local news."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadPosts();
    return () => {
      active = false;
    };
  }, [activeLocalityId, selectedCategory]);

  const scopedPosts = posts;

  const newsroomPosts = useMemo(
    () => scopedPosts.filter((p) => p.sourceKind === "newsroom"),
    [scopedPosts]
  );
  const reviewedCommunityPosts = useMemo(
    () => scopedPosts.filter((p) => p.sourceKind === "citizen"),
    [scopedPosts]
  );
  const sponsoredPosts = useMemo(
    () => scopedPosts.filter((p) => p.sourceKind === "sponsored"),
    [scopedPosts]
  );
  const nonSponsoredPosts = scopedPosts.filter(
    (p) => p.sourceKind !== "sponsored"
  );

  const leadStory =
    newsroomPosts.find((p) => p.isBreaking) ??
    newsroomPosts[0] ??
    nonSponsoredPosts[0];
  const featuredStories = leadStory
    ? [
        leadStory,
        ...nonSponsoredPosts
          .filter((p) => p.id !== leadStory.id)
          .slice(0, 3),
      ]
    : [];
  const requestedFeaturedIndex =
    featuredSelection.scope === featuredScopeKey ? featuredSelection.index : 0;
  const featuredIndex = Math.min(
    requestedFeaturedIndex,
    Math.max(featuredStories.length - 1, 0)
  );
  const activeFeaturedStory = featuredStories[featuredIndex] ?? featuredStories[0];
  const latestWire = scopedPosts
    .filter((p) => p.sourceKind !== "sponsored" && p.id !== leadStory?.id)
    .slice(0, 5);
  const trendingStories = [...posts]
    .filter((p) => p.sourceKind !== "sponsored")
    .sort((a, b) => b.likesCount + b.sharesCount - (a.likesCount + a.sharesCount))
    .slice(0, 4);

  const changeFeatured = (direction: 1 | -1) => {
    if (featuredStories.length < 2) return;
    setSlideDirection(direction);
    setFeaturedSelection((current) => {
      const currentIndex =
        current.scope === featuredScopeKey ? current.index : 0;
      return {
        scope: featuredScopeKey,
        index:
          (currentIndex + direction + featuredStories.length) %
          featuredStories.length,
      };
    });
  };

  const selectFeatured = (index: number) => {
    if (index === featuredIndex) return;
    setSlideDirection(index > featuredIndex ? 1 : -1);
    setFeaturedSelection({ scope: featuredScopeKey, index });
  };

  useEffect(() => {
    if (
      featuredStories.length < 2 ||
      isCarouselHovered ||
      isCarouselFocused
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setSlideDirection(1);
      setFeaturedSelection((current) => {
        const currentIndex =
          current.scope === featuredScopeKey ? current.index : 0;
        return {
          scope: featuredScopeKey,
          index: (currentIndex + 1) % featuredStories.length,
        };
      });
    }, 4000);

    return () => window.clearInterval(intervalId);
  }, [
    featuredIndex,
    featuredScopeKey,
    featuredStories.length,
    isCarouselFocused,
    isCarouselHovered,
  ]);

  const handleFeaturedTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleFeaturedTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    const endX = event.changedTouches[0]?.clientX;
    touchStartXRef.current = null;
    if (startX === null || endX === undefined) return;
    const distance = endX - startX;
    if (Math.abs(distance) > 48) changeFeatured(distance < 0 ? 1 : -1);
  };

  const getTitle = (p: PostItem) =>
    language === "kn" && p.headlineKn ? p.headlineKn : p.headline;
  const getBody = (p: PostItem) =>
    language === "kn" && p.bodyKn ? p.bodyKn : p.body;

  const handleEventRsvp = async (eventId: string) => {
    if (!requireAuth("RSVP to Karavali events")) return;
    const res = await fetch("/api/broadcast", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_event_rsvp", eventId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.event) {
        setEvents((prev) =>
          prev.map((e) => (e.id === eventId ? data.event : e))
        );
      }
      const isGoing = Boolean(data.rsvped ?? data.event?.rsvpedByMe);
      showToast(
        isGoing
          ? "RSVP confirmed for Karavali event"
          : "RSVP removed",
        "info"
      );
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(
        (data as { error?: string }).error ?? "Unable to update RSVP.",
        "error"
      );
    }
  };

  return (
    <div className="bg-white text-[#17243A]">
      {loadError && (
        <div role="alert" className="mx-auto max-w-360 px-4 sm:px-6 pt-4">
          <p className="rounded-2xl border border-[#E3131B]/30 bg-[#FFF5F5] px-4 py-3 text-sm text-[#B30F19]">
            {loadError}
          </p>
        </div>
      )}

      {/* 1. COMMANDING FULL-BLEED EDITORIAL COVER STAGE (Clean white canvas with breathing room) */}
      <section className="mx-auto max-w-360 px-4 sm:px-6 pt-8 sm:pt-12 pb-8">
        {activeFeaturedStory ? (
          <div
            role="region"
            aria-label="Featured local news"
            aria-roledescription="carousel"
            aria-live="off"
            className="relative grid touch-pan-y overflow-x-clip"
            onMouseEnter={() => setIsCarouselHovered(true)}
            onMouseLeave={() => setIsCarouselHovered(false)}
            onFocusCapture={() => setIsCarouselFocused(true)}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setIsCarouselFocused(false);
              }
            }}
            onTouchStart={handleFeaturedTouchStart}
            onTouchEnd={handleFeaturedTouchEnd}
          >
            <AnimatePresence mode="sync" initial={false} custom={slideDirection}>
              <motion.article
                key={activeFeaturedStory.id}
                custom={slideDirection}
                variants={{
                  enter: (direction: number) => ({
                    x: direction > 0 ? 28 : -28,
                  }),
                  center: { x: 0 },
                  exit: (direction: number) => ({
                    x: direction > 0 ? -28 : 28,
                  }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
                style={{ backfaceVisibility: "hidden" }}
                className="col-start-1 row-start-1 relative w-full overflow-hidden rounded-2xl sm:rounded-3xl border border-[#E8EDF5] bg-white text-[#17243A] shadow-[0_20px_60px_-40px_rgba(18,59,120,0.3)]"
              >
            <div className="grid lg:grid-cols-12 lg:min-h-135">
              {/* Left 7 cols: Full-Bleed Hero Photography */}
              <Link
                href={`/article/${activeFeaturedStory.id}`}
                className="relative lg:col-span-7 block min-h-57.5 sm:min-h-85 lg:min-h-135 overflow-hidden group"
              >
                <GsapImageMask
                  immediate
                  priority
                  src={
                    activeFeaturedStory.media[0]?.url ?? "/images/photos/pethri-town.jpg"
                  }
                  alt={getTitle(activeFeaturedStory)}
                  sizes="(min-width: 1440px) 840px, (min-width: 1024px) 58vw, calc(100vw - 32px)"
                  className="h-full w-full min-h-57.5 sm:min-h-85 lg:min-h-135"
                />
                <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#17243A]/55 via-transparent to-[#17243A]/10" />
                <div className="absolute top-4 left-4 sm:top-5 sm:left-5 z-10 flex flex-wrap items-center gap-2">
                  {activeFeaturedStory.isBreaking && (
                    <AnimatedLiveIndicator
                      label={dict.sections.breakingNews}
                      showWaveform
                    />
                  )}
                  <span className="rounded-full bg-[#123B78] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                    {activeFeaturedStory.sourceKind === "newsroom"
                      ? dict.sections.newsroomDispatch
                      : dict.sections.communityContributions}
                  </span>
                </div>
              </Link>

              {/* Right 5 cols: Commanding Typography & Editorial Context */}
              <div className="lg:col-span-5 flex flex-col justify-between bg-white p-5 sm:p-8 lg:p-11">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-[#123B78]">
                      <MapPin className="h-3.5 w-3.5" />
                      {activeFeaturedStory.localityName} ·{" "}
                      {language === "kn"
                        ? CATEGORY_META[activeFeaturedStory.category].labelKn
                        : CATEGORY_META[activeFeaturedStory.category].label}
                    </span>
                    <VerificationBadge
                      tier={activeFeaturedStory.verificationTier}
                      compact
                    />
                  </div>

                  <Link href={`/article/${activeFeaturedStory.id}`} className="group block">
                    <MaskedHeadlineReveal key={activeFeaturedStory.id} delay={0.06}>
                      <h1 className="mt-3 sm:mt-5 font-editorial text-2xl sm:text-4xl lg:text-[48px] leading-[1.08] tracking-tight text-[#123B78] group-hover:text-[#E3131B] transition-colors">
                        {getTitle(activeFeaturedStory)}
                      </h1>
                    </MaskedHeadlineReveal>
                  </Link>

                  <p className="mt-3 sm:mt-5 text-xs sm:text-base leading-relaxed text-[#667085] line-clamp-3 sm:line-clamp-4">
                    {getBody(activeFeaturedStory)}
                  </p>

                  {activeFeaturedStory.corrections.length > 0 && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#E8EDF5] bg-[#F4F6FA] px-3 py-1.5 text-xs font-medium text-[#17243A]">
                      <FileEdit className="h-3.5 w-3.5 shrink-0 text-[#E3131B]" />
                      <span>
                        Correction:{" "}
                        {activeFeaturedStory.corrections[0].summary.slice(0, 74)}...
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-6 sm:mt-8 pt-4 sm:pt-6 border-t border-[#E8EDF5] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={activeFeaturedStory.author.avatarUrl}
                      alt={activeFeaturedStory.author.fullName}
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-[#E8EDF5]"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-[#17243A]">
                        {activeFeaturedStory.author.fullName}
                      </p>
                      <p className="text-[#667085]">
                        <RelativeTime iso={activeFeaturedStory.createdAt} />
                      </p>
                    </div>
                  </div>

                  <Link
                    href={`/article/${activeFeaturedStory.id}`}
                    className="inline-flex items-center gap-2 rounded-full bg-[#123B78] px-4 sm:px-5 py-2 sm:py-2.5 text-xs font-extrabold text-white transition-all hover:bg-[#0E2F60]"
                  >
                    {dict.sections.readFullReport}
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
              </motion.article>
            </AnimatePresence>
            {featuredStories.length > 1 && (
              <nav
                aria-label="Featured story controls"
                className="col-start-1 row-start-2 mt-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  {featuredStories.map((story, index) => (
                    <button
                      key={story.id}
                      type="button"
                      aria-label={`Show featured story ${index + 1}`}
                      aria-pressed={index === featuredIndex}
                      onClick={() => selectFeatured(index)}
                      className="flex min-h-8 min-w-8 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123B78]"
                    >
                      <span
                        className={cn(
                          "h-2 rounded-full transition-all",
                          index === featuredIndex
                            ? "w-7 bg-[#E3131B]"
                            : "w-2 bg-[#123B78]/30"
                        )}
                      />
                    </button>
                  ))}
                  <Link
                    href="/feed"
                    className="ml-2 inline-flex items-center gap-1 text-xs font-extrabold text-[#123B78] hover:underline"
                  >
                    {dict.sections.allNews}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#667085]">
                    {String(featuredIndex + 1).padStart(2, "0")} /{" "}
                    {String(featuredStories.length).padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    aria-label="Previous featured story"
                    onClick={() => changeFeatured(-1)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8EDF5] bg-white text-[#123B78] transition-colors hover:border-[#123B78] hover:bg-[#F4F6FA]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next featured story"
                    onClick={() => changeFeatured(1)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8EDF5] bg-white text-[#123B78] transition-colors hover:border-[#123B78] hover:bg-[#F4F6FA]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </nav>
            )}
          </div>
        ) : loading ? (
          <div
            className="grid lg:grid-cols-12 overflow-hidden rounded-2xl sm:rounded-3xl border border-[#E8EDF5] bg-white lg:min-h-135 animate-pulse"
            aria-label="Loading verified local reporting"
          >
            <div className="lg:col-span-7 h-57.5 sm:h-85 lg:h-full bg-[#E8EDF5]" />
            <div className="lg:col-span-5 p-6 sm:p-10 space-y-4">
              <div className="h-3 w-36 rounded bg-[#E8EDF5]" />
              <div className="h-10 w-full rounded bg-[#E8EDF5]" />
              <div className="h-10 w-4/5 rounded bg-[#E8EDF5]" />
              <div className="h-20 w-full rounded bg-[#E8EDF5]" />
            </div>
          </div>
        ) : (
          <div
            className="rounded-2xl sm:rounded-4xl border border-[#E8EDF5] bg-[#F4F6FA] p-10 text-center text-sm text-[#667085]"
            aria-live="polite"
          >
            {dict.sections.noMatchingStories}
          </div>
        )}

        {/* 2. UNIFIED SINGLE-LINE EDITION & BEAT DOCK */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-[#E8EDF5] pb-4">
          {/* Beats */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={cn(
                "relative z-0 shrink-0 px-3.5 py-1.5 text-xs font-bold rounded-full transition-colors",
                selectedCategory === "all"
                  ? "text-white"
                  : "text-[#667085] hover:bg-[#F4F6FA] hover:text-[#17243A]"
              )}
            >
              {selectedCategory === "all" && (
                <AnimatedNavPill
                  layoutId="home-category-pill"
                  className="bg-[#123B78]"
                />
              )}
              {dict.sections.allBeats}
            </button>
            {(Object.keys(CATEGORY_META) as PostCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={cn(
                  "relative z-0 shrink-0 px-3.5 py-1.5 text-xs font-semibold rounded-full transition-colors",
                  selectedCategory === cat
                    ? "text-white"
                    : "text-[#667085] hover:bg-[#F4F6FA] hover:text-[#17243A]"
                )}
              >
                {selectedCategory === cat && (
                  <AnimatedNavPill
                    layoutId="home-category-pill"
                    className="bg-[#123B78]"
                  />
                )}
                {language === "kn"
                  ? CATEGORY_META[cat].labelKn
                  : CATEGORY_META[cat].label}
              </button>
            ))}
          </div>

          {/* Minimal Edition Metrics */}
          <div className="flex items-center gap-5 text-xs text-[#667085] shrink-0">
            <Link
              href="/feed"
              className="inline-flex items-center gap-1.5 hover:text-[#123B78] transition-colors"
            >
              <span className="font-mono font-bold text-[#17243A]">
                {loading ? "—" : scopedPosts.length}
              </span>
              <span>{dict.sections.stories}</span>
            </Link>
            <span className="h-3 w-px bg-[#E8EDF5]" aria-hidden="true" />
            <Link
              href="/directory"
              className="inline-flex items-center gap-1.5 hover:text-[#123B78] transition-colors"
            >
              <span className="font-mono font-bold text-[#17243A]">
                {loading ? "—" : events.length}
              </span>
              <span>{dict.sections.events}</span>
            </Link>
            <span className="h-3 w-px bg-[#E8EDF5]" aria-hidden="true" />
            <Link
              href="/explore"
              className="inline-flex items-center gap-1.5 hover:text-[#123B78] transition-colors"
            >
              <span className="font-mono font-bold text-[#17243A]">
                {directoryLoading ? "—" : localities.length}
              </span>
              <span>{dict.sections.localities}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 3. ASYMMETRIC EDITORIAL WIRE + CONFIDENTIAL DESK */}
      <section className="mx-auto max-w-360 px-4 sm:px-6 py-10 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-12 items-start">
          {/* Left 8 cols: Numbered Architectural Wire (No heavy boxes) */}
          <div className="lg:col-span-8">
            <div className="flex items-baseline justify-between border-b border-[#17243A] pb-3">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#123B78]">
                  {dict.sections.latestWire}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-[#17243A]">
                  {dict.sections.nearbyDevelopments}
                </h2>
              </div>
              <Link
                href="/feed"
                className="inline-flex items-center gap-1 text-xs font-extrabold text-[#123B78] hover:underline"
              >
                {dict.sections.openFeed} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#E8EDF5]">
              {latestWire.map((item, index) => (
                <Link
                  key={item.id}
                  href={`/article/${item.id}`}
                  className="group grid grid-cols-12 items-baseline gap-4 py-5 transition-colors hover:bg-[#F4F6FA]/80 px-2 -mx-2 rounded-xl"
                >
                  <span className="col-span-2 sm:col-span-1 font-mono text-sm font-bold text-[#0E2F60]">
                    0{index + 1}
                  </span>
                  <div className="col-span-10 sm:col-span-11">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            item.isBreaking ? "bg-[#E3131B]" : "bg-[#0E2F60]"
                          )}
                        />
                        {item.localityName} ·{" "}
                        {item.sourceKind === "newsroom"
                          ? dict.sections.editorialLabel
                          : dict.sections.reviewedTipLabel}
                      </span>
                      <span className="font-mono font-normal">
                        <RelativeTime iso={item.createdAt} />
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-editorial text-2xl sm:text-[26px] leading-snug text-[#17243A] group-hover:text-[#123B78] transition-colors">
                      {getTitle(item)}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          {/* Right 4 cols: Confidential Newsroom Monolith */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24">
            <EditorialReveal delay={0.05}>
              <div className="group relative isolate overflow-hidden rounded-3xl border border-[#123B78]/25 bg-[#123B78] p-6 text-white shadow-[0_24px_60px_-36px_rgba(18,59,120,0.75)] transition-transform duration-500 hover:-translate-y-1 sm:p-7">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-20 bg-cover bg-center opacity-80 transition-transform duration-700 group-hover:scale-105"
                  style={{
                    backgroundImage: "url('/images/coastal/karavali-shore.jpg')",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-linear-to-br from-[#123B78]/85 via-[#123B78]/70 to-[#0E2F60]/82"
                />
                <div
                  aria-hidden="true"
                  className="pethri-drift absolute -right-12 -top-12 -z-10 h-40 w-40 rounded-full bg-[#8EDBDD]/25 blur-3xl"
                />
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/90">
                      {dict.sections.editorialIntake}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 font-mono text-[10px] text-white">
                      <ShieldCheck className="h-3 w-3 text-[#B8E9E8]" />
                      {dict.sections.encrypted}
                    </span>
                  </div>

                  <h2 className="mt-4 font-editorial text-3xl leading-[1.12] text-white">
                    {dict.sections.submitTipHeadline}
                  </h2>

                  <p className="mt-3 text-xs leading-relaxed text-white/85">
                    {dict.sections.submitTipDesc}
                  </p>

                  <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/25 pt-5">
                    <span className="text-[11px] text-white/80">
                      {dict.sections.accreditedStaff}
                    </span>
                    <Link
                      href="/report"
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-extrabold text-[#123B78] transition-all hover:scale-[1.03] hover:bg-[#E8EDF5]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#E3131B]" />
                      {dict.actions.reportNews}
                    </Link>
                  </div>
                </div>
              </div>
            </EditorialReveal>
          </aside>
        </div>
      </section>

      <section className="relative isolate overflow-hidden border-y border-[#123B78]/20 py-12 text-white sm:py-14">
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20 bg-cover bg-center opacity-90"
          style={{
            backgroundImage: "url('/images/coastal/kaup-lighthouse.jpg')",
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-b from-[#123B78]/85 via-[#123B78]/55 to-[#0E2F60]/82"
        />
        <div
          aria-hidden="true"
          className="pethri-drift absolute -right-16 top-1/4 -z-10 h-64 w-64 rounded-full bg-[#8EDBDD]/20 blur-3xl"
        />
        <div className="relative z-10 mx-auto max-w-360 px-4 sm:px-6">
          <ScrollParallaxLayer speed={12}>
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/35 pb-6">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#D8F1F1]">
                  {dict.allRegion}
                </p>
                <MaskedHeadlineReveal triggerOnScroll>
                  <h2 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
                    {dict.sections.trendingKaravali}
                  </h2>
                </MaskedHeadlineReveal>
              </div>
              <Link
                href="/feed"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/60 bg-white/10 px-4 py-2 text-xs font-extrabold text-white transition-all hover:scale-[1.03] hover:bg-white hover:text-[#123B78]"
              >
                {dict.sections.allVerifiedStories} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </ScrollParallaxLayer>

          <StaggerGroup className="mt-8 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {trendingStories.map((story, idx) => (
              <StaggerItem key={story.id}>
                <Link
                  href={`/article/${story.id}`}
                  className="group block h-full rounded-2xl border border-white/75 bg-white/95 p-3 shadow-[0_18px_40px_-28px_rgba(8,28,63,0.8)] transition-all duration-300 hover:-translate-y-1 hover:bg-white hover:shadow-xl"
                >
                  <div className="flex items-baseline justify-between mb-3">
                    <span className="font-display text-3xl font-extrabold text-[#E3131B] transition-colors group-hover:text-[#123B78]">
                      0{idx + 1}
                    </span>
                    <span className="rounded-full bg-sea-glass px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#12636A]">
                      {story.localityName}
                    </span>
                  </div>
                  <div className="aspect-16/10 overflow-hidden rounded-xl bg-[#E8EDF5]">
                    <img
                      src={
                        story.media[0]?.url ?? "/images/photos/pethri-town.jpg"
                      }
                      alt={getTitle(story)}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                  </div>
                  <h3 className="mt-3.5 font-editorial text-xl leading-snug text-[#17243A] transition-colors group-hover:text-[#123B78]">
                    {getTitle(story)}
                  </h3>
                  <p className="mt-1.5 text-[11px] text-[#667085]">
                    {story.likesCount} {dict.sections.reactions} ·{" "}
                    {story.commentsCount} {dict.sections.comments}
                  </p>
                </Link>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>
      </section>

      {/* 6. CLEAN 3-COLUMN COMMUNITY, EVENTS & CIVIC BAND */}
      <section className="mx-auto max-w-360 px-4 sm:px-6 py-12 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-12 items-start">
          {/* Col 1 (5 cols): Reviewed Community Reports */}
          <div className="lg:col-span-5">
            <div className="flex items-baseline justify-between border-b border-[#E8EDF5] pb-3 mb-5">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#123B78]">
                  {dict.sections.communityContributions}
                </p>
                <h2 className="mt-0.5 font-display text-xl font-extrabold text-[#17243A]">
                  {dict.sections.reviewedReports}
                </h2>
              </div>
              <Link
                href="/feed?sourceKind=citizen"
                className="text-xs font-bold text-[#0E2F60] hover:underline"
              >
                {dict.sections.viewAll} →
              </Link>
            </div>

            <div className="divide-y divide-[#E8EDF5]">
              {reviewedCommunityPosts
                .filter(
                  (item) =>
                    !featuredStories.some((story) => story.id === item.id)
                )
                .slice(0, 4)
                .map((item) => (
                  <Link
                    key={item.id}
                    href={`/article/${item.id}`}
                    className="group flex items-start gap-4 py-4 first:pt-0 last:pb-0"
                  >
                    <img
                      src={item.media[0]?.url ?? "/images/photos/civic-road.jpg"}
                      alt={getTitle(item)}
                      loading="lazy"
                      decoding="async"
                      className="h-20 w-24 shrink-0 rounded-xl object-cover bg-[#F4F6FA]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase text-[#123B78]">
                          {item.localityName} ·{" "}
                          {language === "kn"
                            ? CATEGORY_META[item.category].labelKn
                            : CATEGORY_META[item.category].short}
                        </span>
                        <VerificationBadge tier={item.verificationTier} compact />
                      </div>
                      <h3 className="mt-1 font-editorial text-lg leading-snug text-[#17243A] group-hover:text-[#123B78] transition-colors line-clamp-2">
                        {getTitle(item)}
                      </h3>
                      <p className="mt-1 text-[11px] text-[#667085]">
                        {item.author.fullName} ·{" "}
                        <RelativeTime iso={item.createdAt} />
                      </p>
                    </div>
                  </Link>
                ))}
            </div>
          </div>

          {/* Col 2 (4 cols): Upcoming Events */}
          <div className="lg:col-span-4">
            <div className="flex items-baseline justify-between border-b border-[#E8EDF5] pb-3 mb-5">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#123B78]">
                  {dict.sections.coastalCalendar}
                </p>
                <h2 className="mt-0.5 font-display text-xl font-extrabold text-[#17243A]">
                  {dict.sections.upcomingEvents}
                </h2>
              </div>
              <Link
                href="/directory"
                className="text-xs font-bold text-[#0E2F60] hover:underline"
              >
                {dict.nav.all} →
              </Link>
            </div>

            <div className="divide-y divide-[#E8EDF5]">
              {events.slice(0, 3).map((evt) => (
                <div key={evt.id} className="py-4 first:pt-0 last:pb-0">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#667085]">
                    {evt.localityName} · {evt.venue}
                  </p>
                  <p className="mt-1 font-editorial text-xl leading-snug text-[#17243A]">
                    {evt.title}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs text-[#667085]">
                      <Users className="h-3.5 w-3.5" />
                      {evt.rsvpCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEventRsvp(evt.id)}
                      className={cn(
                        "rounded-full px-3.5 py-1 text-[11px] font-bold transition-colors border",
                        evt.rsvpedByMe
                          ? "bg-[#17243A] border-[#17243A] text-white"
                          : "border-[#E8EDF5] bg-white text-[#17243A] hover:border-[#0E2F60] hover:text-[#0E2F60]"
                      )}
                    >
                      {evt.rsvpedByMe
                        ? dict.actions.going
                        : dict.actions.interested}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Col 3 (3 cols): Civic Advisories & Map Discovery */}
          <aside className="lg:col-span-3 space-y-6">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-[#E8EDF5] pb-3 mb-4">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#123B78]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{dict.sections.civicAdvisories}</span>
                </span>
                <Link
                  href="/directory?tab=announcements"
                  className="text-[11px] font-bold text-[#0E2F60] hover:underline"
                >
                  {dict.sections.viewAll} →
                </Link>
              </div>
              {directoryLoading ? (
                <div className="space-y-3" aria-label="Loading civic advisories">
                  <div className="h-14 animate-pulse rounded-xl bg-[#F4F6FA]" />
                  <div className="h-14 animate-pulse rounded-xl bg-[#F4F6FA]" />
                </div>
              ) : directoryError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E3131B]/30 bg-[#FFF5F5] p-3 text-xs text-[#B30F19] space-y-2"
                >
                  <p>{directoryError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshDirectory()}
                    className="font-bold underline"
                  >
                    Retry
                  </button>
                </div>
              ) : announcements.length === 0 ? (
                <p className="text-xs text-[#667085]">
                  No active civic advisories for this locality right now.
                </p>
              ) : (
                <div className="space-y-4">
                  {announcements.slice(0, 3).map((ann) => (
                    <div
                      key={ann.id}
                      className={cn(
                        "border-l-2 pl-3 text-xs",
                        ann.urgency === "urgent"
                          ? "border-[#E3131B]"
                          : "border-[#123B78]"
                      )}
                    >
                      <p className="font-bold text-[#17243A] leading-snug">
                        {ann.title}
                      </p>
                      <p className="mt-1 text-[11px] text-[#667085]">
                        {ann.issuer} · {ann.localityName}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#F4F6FA] p-5">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#123B78]">
                <Compass className="h-3.5 w-3.5" />
                <span>{dict.sections.exploreTowns}</span>
              </div>
              {directoryLoading ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[0, 1, 2, 3, 4].map((slot) => (
                    <span
                      key={slot}
                      className="h-6 w-16 animate-pulse rounded-full bg-white/80"
                    />
                  ))}
                </div>
              ) : directoryError ? (
                <p className="mt-3 text-xs text-[#B30F19]">
                  {directoryError}
                </p>
              ) : localities.length === 0 ? (
                <p className="mt-3 text-xs text-[#667085]">
                  No localities available yet.
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {localities.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setActiveLocalityId(l.id)}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-bold rounded-full transition-colors",
                        activeLocalityId === l.id
                          ? "bg-[#17243A] text-white"
                          : "bg-white text-[#17243A] hover:text-[#123B78]"
                      )}
                    >
                      {language === "kn" && l.nameKn ? l.nameKn : l.name}
                    </button>
                  ))}
                </div>
              )}
              <Link
                href="/explore"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#123B78] hover:underline"
              >
                {dict.sections.openMap} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {sponsoredPosts[0] && (
              <div className="border-t border-[#E8EDF5] pt-4">
                <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-wider text-[#667085]">
                  <span className="inline-flex items-center gap-1 text-[#123B78]">
                    <Megaphone className="h-3 w-3" />
                    {dict.sections.sponsoredPartner}
                  </span>
                  <span>{dict.sections.paid}</span>
                </div>
                <Link
                  href={`/article/${sponsoredPosts[0].id}`}
                  className="mt-2 block font-editorial text-lg leading-snug text-[#17243A] hover:text-[#123B78] transition-colors"
                >
                  {language === "kn" && sponsoredPosts[0].headlineKn
                    ? sponsoredPosts[0].headlineKn
                    : sponsoredPosts[0].headline}
                </Link>
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* 7. FEATURED LOCAL BUSINESSES — REAL SUPABASE DIRECTORY */}
      <section className="mx-auto max-w-360 px-4 sm:px-6 pb-14 pt-6 border-t border-[#E8EDF5]">
        <EditorialReveal>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#123B78]">
                KARAVALI LOCAL ECONOMY • DIRECTORY
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#17243A]">
                Featured Local Businesses
              </h2>
            </div>
            <Link
              href="/directory?tab=businesses"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E8EDF5] bg-white px-4 py-2 text-xs font-extrabold text-[#123B78] hover:border-[#0E2F60] hover:bg-[#F4F6FA] transition-colors"
            >
              <Store className="h-3.5 w-3.5" />
              <span>
                Explore All Businesses ({businesses.length})
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {directoryLoading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((slot) => (
                <div
                  key={slot}
                  className="h-56 animate-pulse rounded-3xl border border-[#E8EDF5] bg-[#F4F6FA]"
                />
              ))}
            </div>
          ) : directoryError ? (
            <div
              role="alert"
              className="rounded-3xl border border-[#E3131B]/30 bg-[#FFF5F5] p-6 text-sm text-[#B30F19] flex flex-wrap items-center justify-between gap-3"
            >
              <span>{directoryError}</span>
              <button
                type="button"
                onClick={() => void refreshDirectory()}
                className="rounded-full bg-[#E3131B] px-4 py-1.5 text-xs font-bold text-white"
              >
                Retry Loading Directory
              </button>
            </div>
          ) : businesses.length === 0 ? (
            <div className="rounded-3xl border border-[#E8EDF5] bg-[#F4F6FA] p-8 text-center text-sm text-[#667085]">
              No local businesses listed for this locality yet.{" "}
              <Link
                href="/directory?tab=businesses"
                className="font-bold text-[#123B78] hover:underline"
              >
                View full Karavali directory →
              </Link>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {businesses.slice(0, 4).map((biz, index) => (
                <article
                  key={biz.id}
                  className={cn(
                    "group flex flex-col justify-between overflow-hidden rounded-3xl border border-[#E8EDF5] border-t-4 bg-linear-to-br via-white to-white p-5 shadow-[0_12px_36px_-28px_rgba(17,19,24,0.25)] transition-all duration-300 hover:-translate-y-1 hover:border-[#0E2F60]/50 hover:shadow-[0_24px_50px_-28px_rgba(18,59,120,0.32)]",
                    businessCardAccents[index % businessCardAccents.length]
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[10px] font-bold text-[#123B78]">
                        {biz.category}
                      </span>
                      {biz.isVerified && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#123B78]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 font-display text-lg font-extrabold leading-snug text-[#17243A] group-hover:text-[#123B78] transition-colors">
                      {biz.name}
                    </h3>
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                      {biz.localityName}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-[#667085] line-clamp-3">
                      {biz.description}
                    </p>
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-[#E8EDF5] pt-3 text-[11px] text-[#667085]">
                    <p className="flex items-start gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#123B78] mt-0.5" />
                      <span className="line-clamp-1">{biz.address}</span>
                    </p>
                    {biz.hours.trim() && (
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#123B78]" />
                        <span className="truncate">{biz.hours}</span>
                      </p>
                    )}
                    {biz.phone.trim() && (
                      <p className="flex items-center gap-1.5 font-bold text-[#0E2F60]">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <a href={`tel:${biz.phone}`} className="hover:underline">
                          {biz.phone}
                        </a>
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </EditorialReveal>
      </section>
    </div>
  );
}
