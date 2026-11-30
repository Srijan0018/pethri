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
    <div className="overflow-hidden rounded-3xl border border-[#E8EDF5] bg-[#123B78] text-white shadow-sm">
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
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#123B78] hover:bg-[#0E2F60] hover:text-white transition-colors disabled:opacity-60"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            <span>{locating ? "Locating..." : "Find Nearest Locality"}</span>
          </button>
        </div>
      </div>

      {gpsStatus && (
        <div className="flex items-center gap-2 bg-[#F4F6FA] px-5 py-2 text-[11px] font-semibold text-[#17243A]">
          <Shield className="h-3.5 w-3.5 shrink-0 text-[#123B78]" />
          <span>{gpsStatus}</span>
        </div>
      )}

      <div className="relative h-100 sm:h-115 w-full overflow-hidden bg-[#F4F6FA] bg-primary-grid">
        <svg
          viewBox="0 0 1000 500"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full opacity-80"
          aria-hidden="true"
        >
          {/* Arabian Sea Coastline Silhouette */}
          <path
            d="M0 0 L175 0 Q140 130 165 250 T210 500 L0 500 Z"
            fill="#E8EDF5"
            opacity="0.85"
          />
          {/* Coastal NH-66 Highway Line */}
          <path
            d="M240 80 L280 150 L380 310 L620 420"
            stroke="#123B78"
            strokeWidth="3"
            strokeDasharray="8 6"
            fill="none"
            opacity="0.7"
          />
          {/* Interior Pethri–Brahmavar–Manipal Link */}
          <path
            d="M320 230 L540 210 L680 290 L380 310"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeDasharray="5 5"
            fill="none"
            opacity="0.5"
          />
        </svg>

        <div className="absolute left-4 top-4 rounded-full border border-[#E8EDF5] bg-white/90 px-3 py-1 backdrop-blur-md text-[10px] font-mono text-[#667085]">
          <div className="flex items-center gap-1.5">
            <Navigation className="h-3 w-3 text-[#123B78]" />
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
                    hasBreaking ? "bg-[#E3131B]" : "bg-[#123B78]"
                  )}
                />
              )}
              <div
                className={cn(
                  "relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold shadow-lg transition-all group-hover:scale-105",
                  isSelected
                    ? "bg-[#123B78] text-white ring-4 ring-[#123B78]/15 scale-110"
                    : loc.isPrimary
                      ? "bg-[#F4F6FA] text-[#17243A]"
                      : "bg-white text-[#17243A] hover:bg-[#123B78] hover:text-white"
                )}
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px]",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-[#F4F6FA] text-[#123B78]"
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
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-2.5 py-0.5 text-[9px] font-extrabold text-[#123B78] shadow-md border border-[#E8EDF5]"
              >
                GPS • {CATEGORY_META[p.category].short}
              </div>
            );
          })}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar bg-[#17243A] px-4 py-3">
        <button
          type="button"
          onClick={() => onSelectLocality("all")}
          className={cn(
            "shrink-0 rounded-full px-3.5 py-1 text-xs font-bold transition-colors",
            selectedLocalityId === "all"
              ? "bg-[#0E2F60] text-white"
              : "bg-white/10 text-[#F4F6FA] hover:bg-white/20"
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
                  ? "bg-[#0E2F60] text-white"
                  : "bg-white/10 text-[#F4F6FA] hover:bg-white/20"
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
