"use client";

import React, { useState } from "react";
import { LocateFixed, MapPin, Navigation, RotateCcw, Shield } from "lucide-react";
import { usePethri } from "@/components/PethriProvider";
import { CATEGORY_META, cn } from "@/lib/utils";
import type { Locality, PostItem } from "@/types/pethri";

interface LocalityMapProps {
  localities: Locality[];
  posts: PostItem[];
  localityCounts?: Record<string, number>;
  selectedLocalityId: string;
  onSelectLocality: (id: string) => void;
}

export function LocalityMap({
  localities,
  posts,
  localityCounts,
  selectedLocalityId,
  onSelectLocality,
}: LocalityMapProps) {
  const { language } = usePethri();
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const getLocalityCount = (loc: Locality) => {
    if (localityCounts && typeof localityCounts[loc.id] === "number") {
      return localityCounts[loc.id];
    }
    return posts.filter(
      (p) =>
        p.localityId === loc.id ||
        p.localityName.toLowerCase() === loc.name.toLowerCase()
    ).length;
  };

  const totalPostsCount = localityCounts
    ? Object.values(localityCounts).reduce((sum, count) => sum + count, 0) ||
      posts.length
    : posts.length;

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation is not supported in this browser.");
      return;
    }
    if (localities.length === 0) {
      setGpsStatus("Locality pins are still loading.");
      return;
    }
    setLocating(true);
    setGpsStatus("Requesting location permission...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        let closest = localities[0];
        let minDist = Infinity;
        for (const loc of localities) {
          const dist = Math.hypot(
            loc.centerLat - latitude,
            loc.centerLng - longitude
          );
          if (dist < minDist) {
            minDist = dist;
            closest = loc;
          }
        }
        setLocating(false);
        if (closest) {
          onSelectLocality(closest.id);
          setGpsStatus(
            `Centered near ${closest.name} (kept private on your device)`
          );
        }
      },
      () => {
        setLocating(false);
        setGpsStatus(
          "Location permission declined — browse manually by selecting any Karavali pin."
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-[#83B99A]/65 bg-[#123B78] text-white shadow-[0_24px_70px_-42px_rgba(20,88,55,0.78)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 px-5 py-3.5">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#F4F6FA]">
            Interactive Karavali Belt Map
          </p>
          <p className="text-[11px] text-[#F4F6FA]/80">
            Tap Mangaluru, Udupi, Manipal, Kundapura, or Pethri to filter local
            stories.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedLocalityId !== "all" && (
            <button
              type="button"
              onClick={() => onSelectLocality("all")}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>All Karavali</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E0F3DC] px-3.5 py-1.5 text-xs font-extrabold text-[#174D32] hover:bg-[#BFE8C5] transition-colors disabled:opacity-60"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            <span>{locating ? "Locating..." : "Find Nearest Locality"}</span>
          </button>
        </div>
      </div>

      {gpsStatus && (
        <div className="flex items-center gap-2 bg-[#E9F5E8] px-5 py-2 text-[11px] font-semibold text-[#194A32]">
          <Shield className="h-3.5 w-3.5 shrink-0 text-[#26784C]" />
          <span>{gpsStatus}</span>
        </div>
      )}

      <div className="relative isolate h-100 sm:h-115 w-full overflow-hidden bg-[#EAF5E5]">
        <div
          aria-hidden="true"
          className="karavali-map-field absolute inset-0"
        />
        <div
          aria-hidden="true"
          className="karavali-map-grid pointer-events-none absolute inset-0 opacity-70"
        />
        <svg
          viewBox="0 0 1000 500"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="karavali-sea-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6CC7D0" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#B9E6D8" stopOpacity="0.72" />
            </linearGradient>
          </defs>
          <path
            d="M0 0 L175 0 Q140 130 165 250 T210 500 L0 500 Z"
            fill="url(#karavali-sea-gradient)"
            opacity="0.9"
          />
          <path
            d="M240 80 L280 150 L380 310 L620 420"
            stroke="#155B3C"
            strokeWidth="3.5"
            strokeDasharray="8 6"
            className="karavali-map-route"
            fill="none"
            opacity="0.72"
          />
          <path
            d="M320 230 L540 210 L680 290 L380 310"
            stroke="#F7FFF0"
            strokeWidth="2.5"
            strokeDasharray="5 5"
            fill="none"
            opacity="0.82"
          />
          <path
            d="M250 115 C365 78 430 110 520 92 S705 97 815 58"
            stroke="#2B8054"
            strokeWidth="1.5"
            fill="none"
            opacity="0.2"
          />
          <path
            d="M315 385 C425 345 480 380 560 355 S715 353 835 318"
            stroke="#F7FFF0"
            strokeWidth="1.5"
            fill="none"
            opacity="0.55"
          />
        </svg>

        <div className="absolute left-4 top-4 rounded-full border border-[#8BB998]/60 bg-[#F8FFF2]/85 px-3 py-1 backdrop-blur-md text-[10px] font-mono text-[#245B3A] shadow-sm">
          <div className="flex items-center gap-1.5">
            <Navigation className="h-3 w-3 text-[#26784C]" />
            <span>KARAVALI COAST • 12.91°N – 13.62°N</span>
          </div>
        </div>

        {localities.map((loc) => {
          const count = getLocalityCount(loc);
          const isSelected = selectedLocalityId === loc.id;
          const hasBreaking = posts.some(
            (p) =>
              (p.localityId === loc.id ||
                p.localityName.toLowerCase() === loc.name.toLowerCase()) &&
              p.isBreaking
          );
          const label =
            language === "kn" && loc.nameKn ? loc.nameKn : loc.name;

          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocality(isSelected ? "all" : loc.id)}
              style={{ left: `${loc.mapX}%`, top: `${loc.mapY}%` }}
              className="group absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none z-10"
            >
              {(isSelected || hasBreaking) && (
                <span
                  className={cn(
                    "absolute inset-0 -m-2 rounded-full animate-ping opacity-40",
                    hasBreaking ? "bg-[#E3131B]" : "bg-[#38A765]"
                  )}
                />
              )}
              <div
                className={cn(
                  "relative flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold shadow-lg transition-all duration-300 group-hover:scale-105",
                  isSelected
                    ? "border-[#D8F3D8]/80 bg-linear-to-r from-[#145B3A] to-[#31945A] text-white ring-4 ring-[#77D99A]/35 scale-110 shadow-[0_10px_28px_-10px_rgba(18,80,48,0.75)]"
                    : loc.isPrimary
                      ? "border-[#79A982]/70 bg-[#EAF4D7] text-[#245434]"
                      : "border-[#74AA83]/65 bg-[#F8FFF3]/95 text-[#204832] hover:border-[#176A43] hover:bg-[#24794D] hover:text-white"
                )}
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px]",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-[#DCEEDB] text-[#276241]"
                  )}
                >
                  {count}
                </span>
              </div>
            </button>
          );
        })}

        {posts
          .filter((p) => p.sharePreciseLocation && p.publicLat)
          .map((p) => {
            const loc = localities.find((l) => l.id === p.localityId);
            if (!loc) return null;
            return (
              <div
                key={`gps-${p.id}`}
                style={{
                  left: `${Math.min(92, loc.mapX + 7)}%`,
                  top: `${Math.min(88, loc.mapY + 6)}%`,
                }}
                title={`Consented GPS Report: ${p.headline}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#6CA77D]/70 bg-[#F3FBEA]/95 px-2.5 py-0.5 text-[9px] font-extrabold text-[#17573A] shadow-md"
              >
                GPS • {CATEGORY_META[p.category].short}
              </div>
            );
          })}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar bg-linear-to-r from-[#0E4935] via-[#176748] to-[#104537] px-4 py-3">
        <button
          type="button"
          onClick={() => onSelectLocality("all")}
          className={cn(
            "shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition-colors",
            selectedLocalityId === "all"
              ? "bg-[#D7F2B7] text-[#17442F] shadow-[0_4px_14px_-5px_rgba(0,0,0,0.45)]"
              : "bg-white/10 text-[#F4FFF1] hover:bg-white/20"
          )}
        >
          All Karavali ({totalPostsCount})
        </button>
        {localities.map((loc) => {
          const count = getLocalityCount(loc);
          const label =
            language === "kn" && loc.nameKn ? loc.nameKn : loc.name;
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocality(loc.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition-colors",
                selectedLocalityId === loc.id
                  ? "bg-[#D7F2B7] text-[#17442F] shadow-[0_4px_14px_-5px_rgba(0,0,0,0.45)]"
                  : "bg-white/10 text-[#F4FFF1] hover:bg-white/20"
              )}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>
    </div>
  );
}
