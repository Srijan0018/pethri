"use client";

import React, { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Megaphone,
  Phone,
  ShieldCheck,
  Share2,
  Store,
  Users,
} from "lucide-react";
import {
  AnimatedNavPill,
  MaskedHeadlineReveal,
  StaggerGroup,
  StaggerItem,
} from "@/components/MotionPrimitives";
import { usePethri } from "@/components/PethriProvider";
import { shareContent } from "@/lib/share";
import { RelativeTime } from "@/components/RelativeTime";
import { CATEGORY_META, cn, isLocalImageSrc } from "@/lib/utils";
import type { LocalEvent, PostCategory } from "@/types/pethri";

type DirectoryTab = "events" | "businesses" | "announcements";

function parseDirectoryTab(value: string | null): DirectoryTab {
  if (value === "businesses" || value === "announcements" || value === "events") {
    return value;
  }
  return "events";
}

function EventsAndDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = parseDirectoryTab(searchParams.get("tab"));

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
    showToast,
  } = usePethri();
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [prevUrlTab, setPrevUrlTab] = useState<DirectoryTab>(urlTab);
  const [tab, setTab] = useState<DirectoryTab>(urlTab);
  if (urlTab !== prevUrlTab) {
    setPrevUrlTab(urlTab);
    setTab(urlTab);
  }
  const [eventCategory, setEventCategory] = useState<PostCategory | "all">("all");
  const [eventTime, setEventTime] = useState<"upcoming" | "past">("upcoming");
  const [eventError, setEventError] = useState<string | null>(null);
  const [loadedEventQuery, setLoadedEventQuery] = useState("");
  const eventQuery = `${activeLocalityId}|${eventCategory}|${eventTime}`;

  const handleSelectTab = (nextTab: DirectoryTab) => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("tab", nextTab);
    router.replace(`/directory?${nextParams.toString()}`, { scroll: false });
  };

  useEffect(() => {
    let active = true;
    const eventParams = new URLSearchParams({ time: eventTime, limit: "50" });
    if (activeLocalityId !== "all") {
      eventParams.set("locality", activeLocalityId);
    }
    if (eventCategory !== "all") {
      eventParams.set("category", eventCategory);
    }
    fetch(`/api/events?${eventParams.toString()}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Unable to load events.");
        if (active) {
          setEvents(d.events ?? []);
          setEventError(null);
          setLoadedEventQuery(eventQuery);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setEvents([]);
          setEventError(
            error instanceof Error ? error.message : "Unable to load events."
          );
          setLoadedEventQuery(eventQuery);
        }
      });
    return () => {
      active = false;
    };
  }, [activeLocalityId, eventCategory, eventTime, eventQuery]);

  const eventsLoading = loadedEventQuery !== eventQuery;
  const visibleEventError =
    loadedEventQuery === eventQuery ? eventError : null;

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
          prev.map((event) => (event.id === eventId ? data.event : event))
        );
      }
      showToast(
        data.rsvped ? "RSVP confirmed for event" : "RSVP cancelled",
        "info"
      );
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(
        (data as { error?: string }).error ?? "Unable to update event RSVP.",
        "error"
      );
    }
  };

  const handleEventShare = async (event: LocalEvent) => {
    try {
      const result = await shareContent({
        title: event.title,
        text: event.title,
        url: `${window.location.origin}/events/${event.id}`,
      });
      if (result === "cancelled") return;
      showToast(
        result === "shared" ? "Event shared" : "Event link copied to clipboard",
        "info"
      );
    } catch {
      showToast(
        "Unable to share this event. Please try copying its URL.",
        "error"
      );
    }
  };

  return (
    <div className="mx-auto max-w-360 px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8EDF5] pb-5">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#123B78]">
            KARAVALI EVENTS, CULTURE &amp; LOCAL ECONOMY
          </p>
          <MaskedHeadlineReveal>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#17243A]">
              Events, Directory &amp; Official Bulletins
            </h1>
          </MaskedHeadlineReveal>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#E8EDF5] bg-white p-1">
          <button
            type="button"
            onClick={() => handleSelectTab("events")}
            className={cn(
              "relative z-0 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
              tab === "events"
                ? "text-white"
                : "text-[#667085] hover:text-[#17243A]"
            )}
          >
            {tab === "events" && <AnimatedNavPill layoutId="directory-tab-pill" />}
            <Calendar className="h-3.5 w-3.5" />
            Events ({events.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab("businesses")}
            className={cn(
              "relative z-0 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
              tab === "businesses"
                ? "text-white"
                : "text-[#667085] hover:text-[#17243A]"
            )}
          >
            {tab === "businesses" && (
              <AnimatedNavPill layoutId="directory-tab-pill" />
            )}
            <Store className="h-3.5 w-3.5" />
            Businesses ({businesses.length})
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab("announcements")}
            className={cn(
              "relative z-0 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
              tab === "announcements"
                ? "text-white"
                : "text-[#667085] hover:text-[#17243A]"
            )}
          >
            {tab === "announcements" && (
              <AnimatedNavPill layoutId="directory-tab-pill" />
            )}
            <Megaphone className="h-3.5 w-3.5" />
            Notices ({announcements.length})
          </button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveLocalityId("all")}
          className={cn(
            "min-h-11 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors",
            activeLocalityId === "all"
              ? "bg-[#123B78] border-[#123B78] text-white"
              : "bg-white border-[#E8EDF5] text-[#17243A] hover:border-[#0E2F60]"
          )}
        >
          All Karavali
        </button>
        {localities.map((loc) => (
          <button
            key={loc.id}
            type="button"
            onClick={() => setActiveLocalityId(loc.id)}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors",
              activeLocalityId === loc.id
                ? "bg-[#0E2F60] border-[#0E2F60] text-white"
                : "bg-white border-[#E8EDF5] text-[#17243A] hover:border-[#0E2F60]"
            )}
          >
            {loc.name}
          </button>
        ))}
      </div>

      {tab === "events" ? (
        <>
          <div className="flex flex-wrap gap-2">
            <div className="flex gap-2">
              {(["upcoming", "past"] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setEventTime(range)}
                  className={cn(
                    "min-h-11 rounded-full border px-4 py-1.5 text-xs font-bold capitalize",
                    eventTime === range
                      ? "border-[#123B78] bg-[#123B78] text-white"
                      : "border-[#E8EDF5] bg-white text-[#17243A]"
                  )}
                >
                  {range} events
                </button>
              ))}
            </div>
            <select
              aria-label="Filter events by category"
              value={eventCategory}
              onChange={(event) =>
                setEventCategory(event.target.value as PostCategory | "all")
              }
              className="min-h-11 rounded-full border border-[#E8EDF5] bg-white px-3 py-1.5 text-xs font-bold text-[#17243A]"
            >
              <option value="all">All categories</option>
              {(Object.keys(CATEGORY_META) as PostCategory[]).map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_META[category].label}
                </option>
              ))}
            </select>
          </div>
          {visibleEventError && (
            <p
              role="alert"
              className="rounded-2xl border border-[#E3131B]/30 bg-white p-4 text-sm text-[#E3131B]"
            >
              {visibleEventError}
            </p>
          )}
          {eventsLoading ? (
            <div className="grid gap-4 md:grid-cols-3" aria-label="Loading events">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-56 animate-pulse rounded-3xl border border-[#E8EDF5] bg-white"
                />
              ))}
            </div>
          ) : !visibleEventError && events.length === 0 ? (
            <div className="rounded-3xl border border-[#E8EDF5] bg-white p-8 text-center text-sm text-[#667085]">
              No {eventTime} events match these filters.
            </div>
          ) : (
            <StaggerGroup
              className="grid gap-4 md:grid-cols-3"
              stagger={0.5}
              scrollScrub
            >
              {events.map((evt) => (
                <StaggerItem key={evt.id}>
                  <div className="h-full rounded-3xl border-2 border-[#123B78]/60 bg-white p-6 flex flex-col justify-between shadow-[0_14px_34px_-22px_rgba(227,19,27,0.65)] transition-all duration-300 hover:-translate-y-1 hover:border-[#123B78] hover:shadow-[0_22px_42px_-20px_rgba(227,19,27,0.78)]">
                    <div>
                      {evt.imageUrl && (
                        <Image
                          src={evt.imageUrl}
                          alt=""
                          width={640}
                          height={320}
                          unoptimized={!isLocalImageSrc(evt.imageUrl)}
                          className="mb-4 h-40 w-full rounded-2xl object-cover"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase text-[#123B78]">
                          {evt.localityName}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
                            CATEGORY_META[evt.category].pill
                          )}
                        >
                          {CATEGORY_META[evt.category].short}
                        </span>
                      </div>
                      <h2 className="mt-2 font-editorial text-2xl text-[#17243A]">
                        <Link
                          href={`/events/${evt.id}`}
                          className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E2F60]"
                        >
                          {evt.title}
                        </Link>
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-[#667085]">
                        {evt.description}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-[#123B78]">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Intl.DateTimeFormat(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(evt.startsAt))}
                      </p>
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-[#667085]">
                        <MapPin className="h-3.5 w-3.5 text-[#123B78]" />
                        {evt.venue}
                      </p>
                      <p className="mt-1 text-[11px] text-[#667085]">
                        Organizer: {evt.organizer}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#E8EDF5] pt-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#667085]">
                        <Users className="h-4 w-4 text-[#123B78]" />
                        {evt.rsvpCount} attending
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEventShare(evt)}
                          aria-label={`Share ${evt.title}`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#E8EDF5] text-[#17243A] hover:border-[#0E2F60] hover:text-[#0E2F60] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E2F60]"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEventRsvp(evt.id)}
                          className={cn(
                            "min-h-11 rounded-full px-4 text-xs font-bold transition-colors border",
                            evt.rsvpedByMe
                              ? "bg-[#0E2F60] border-[#0E2F60] text-white"
                              : "border-[#E8EDF5] bg-white text-[#17243A] hover:border-[#0E2F60] hover:text-[#0E2F60]"
                          )}
                        >
                          {evt.rsvpedByMe ? "Going ✓" : "RSVP Going"}
                        </button>
                      </div>
                    </div>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          )}
        </>
      ) : tab === "businesses" ? (
        directoryLoading ? (
          <div
            className="grid gap-5 md:grid-cols-2"
            aria-label="Loading local businesses"
          >
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-44 animate-pulse rounded-3xl border border-[#E8EDF5] bg-white"
              />
            ))}
          </div>
        ) : directoryError ? (
          <div
            role="alert"
            className="rounded-3xl border border-[#E3131B]/30 bg-white p-6 text-sm text-[#E3131B] flex flex-wrap items-center justify-between gap-3"
          >
            <span>{directoryError}</span>
            <button
              type="button"
              onClick={() => void refreshDirectory()}
              className="rounded-full bg-[#E3131B] px-4 py-1.5 text-xs font-bold text-white"
            >
              Retry
            </button>
          </div>
        ) : businesses.length === 0 ? (
          <div className="rounded-3xl border border-[#E8EDF5] bg-white p-10 text-center space-y-2">
            <p className="font-display text-lg font-bold text-[#17243A]">
              No businesses listed for this locality yet
            </p>
            <p className="text-xs text-[#667085]">
              Select All Karavali above to browse businesses across the coast.
            </p>
          </div>
        ) : (
          <StaggerGroup
            key={`biz-${activeLocalityId}-${businesses.length}`}
            className="grid gap-5 md:grid-cols-2"
          >
            {businesses.map((biz) => (
              <StaggerItem key={biz.id}>
                <div className="h-full overflow-hidden rounded-3xl border border-[#E8EDF5] bg-white flex flex-col sm:flex-row hover:border-[#0E2F60]/45 transition-colors">
                  {biz.imageUrl && (
                    <Image
                      src={biz.imageUrl}
                      alt={biz.name}
                      width={352}
                      height={240}
                      unoptimized={!isLocalImageSrc(biz.imageUrl)}
                      className="h-44 sm:h-auto sm:w-44 object-cover shrink-0"
                    />
                  )}
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[10px] font-bold text-[#123B78]">
                            {biz.category}
                          </span>
                          {biz.localityName && (
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#667085]">
                              {biz.localityName}
                            </span>
                          )}
                        </div>
                        {biz.isVerified && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#123B78]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified
                          </span>
                        )}
                      </div>
                      <h2 className="mt-2 font-display text-lg font-extrabold text-[#17243A]">
                        {biz.name}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-[#667085]">
                        {biz.description}
                      </p>
                    </div>
                    <div className="mt-4 space-y-1.5 border-t border-[#E8EDF5] pt-3 text-xs text-[#667085]">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#123B78]" />
                        <span>{biz.address}</span>
                      </p>
                      {biz.hours.trim() && (
                        <p className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#123B78]" />
                          <span>{biz.hours}</span>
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
                      {biz.websiteUrl && (
                        <p className="flex items-center gap-1.5 font-bold text-[#123B78]">
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <a
                            href={biz.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline truncate"
                          >
                            {biz.websiteUrl.replace(/^https?:\/\//, "")}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </StaggerItem>
            ))}
          </StaggerGroup>
        )
      ) : directoryLoading ? (
        <div
          className="grid gap-4 md:grid-cols-2"
          aria-label="Loading official notices"
        >
          {[0, 1].map((slot) => (
            <div
              key={slot}
              className="h-36 animate-pulse rounded-3xl border border-[#E8EDF5] bg-white"
            />
          ))}
        </div>
      ) : directoryError ? (
        <div
          role="alert"
          className="rounded-3xl border border-[#E3131B]/30 bg-white p-6 text-sm text-[#E3131B] flex flex-wrap items-center justify-between gap-3"
        >
          <span>{directoryError}</span>
          <button
            type="button"
            onClick={() => void refreshDirectory()}
            className="rounded-full bg-[#E3131B] px-4 py-1.5 text-xs font-bold text-white"
          >
            Retry
          </button>
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded-3xl border border-[#E8EDF5] bg-white p-10 text-center space-y-2">
          <p className="font-display text-lg font-bold text-[#17243A]">
            No active civic bulletins right now
          </p>
          <p className="text-xs text-[#667085]">
            Official advisories for this locality will appear here when issued.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {announcements.map((ann) => (
            <div
              key={ann.id}
              className="rounded-3xl border border-[#E8EDF5] bg-white p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase",
                      ann.urgency === "urgent"
                        ? "bg-[#E3131B] text-white"
                        : "bg-[#F4F6FA] text-[#123B78]"
                    )}
                  >
                    {ann.urgency}
                  </span>
                  <span className="text-xs font-bold text-[#123B78]">
                    {ann.localityName}
                  </span>
                </div>
                <span className="text-[11px] text-[#667085]">
                  <RelativeTime iso={ann.createdAt} />
                </span>
              </div>
              <h2 className="mt-2 font-editorial text-2xl text-[#17243A]">
                {ann.title}
              </h2>
              <p className="mt-1.5 text-sm text-[#667085]">{ann.summary}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#123B78]">
                  Issued by: {ann.issuer}
                </p>
                {ann.sourceUrl && (
                  <a
                    href={ann.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0E2F60] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Official Portal
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function EventsAndDirectoryPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-360 px-4 py-12 text-center text-sm text-[#667085]">
          Loading Karavali events and directory...
        </div>
      }
    >
      <EventsAndDirectoryContent />
    </Suspense>
  );
}
