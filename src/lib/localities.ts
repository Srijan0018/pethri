import { DEMO_LOCALITIES } from "@/lib/seed-data";
import type { Locality } from "@/types/pethri";

// Geographic bounds covering the Karavali belt (Mangaluru 12.91°N to Kundapura 13.62°N)
const MIN_LAT = 12.82;
const MAX_LAT = 13.72;
const MIN_LNG = 74.64;
const MAX_LNG = 74.92;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolves curated SVG map coordinates (percentage 0-100) for Karavali localities.
 * Matches known localities by slug/name first, and falls back to linear projection
 * from centerLat/centerLng so Supabase rows never stack at (50, 50).
 */
export function resolveLocalityMapPosition(
  slug: string,
  centerLat?: number | null,
  centerLng?: number | null,
  fallbackIndex = 0
): { mapX: number; mapY: number } {
  const normalizedSlug = slug.trim().toLowerCase();
  const matched = DEMO_LOCALITIES.find(
    (loc) =>
      loc.slug.toLowerCase() === normalizedSlug ||
      loc.name.toLowerCase() === normalizedSlug
  );
  if (matched) {
    return { mapX: matched.mapX, mapY: matched.mapY };
  }

  if (
    typeof centerLat === "number" &&
    typeof centerLng === "number" &&
    Number.isFinite(centerLat) &&
    Number.isFinite(centerLng) &&
    centerLat !== 0 &&
    centerLng !== 0
  ) {
    const xRatio = (centerLng - MIN_LNG) / (MAX_LNG - MIN_LNG);
    const yRatio = 1 - (centerLat - MIN_LAT) / (MAX_LAT - MIN_LAT);
    return {
      mapX: Math.round(clamp(16 + xRatio * 68, 14, 86)),
      mapY: Math.round(clamp(14 + yRatio * 72, 14, 86)),
    };
  }

  const fallback = DEMO_LOCALITIES[fallbackIndex % DEMO_LOCALITIES.length];
  return {
    mapX: fallback?.mapX ?? 50,
    mapY: fallback?.mapY ?? 50,
  };
}

export function mapSupabaseLocalityRow(
  row: {
    id: string;
    slug: string;
    name: string;
    name_kn?: string | null;
    taluk?: string | null;
    district?: string | null;
    pincode?: string | null;
    center_lat?: number | null;
    center_lng?: number | null;
    description?: string | null;
    active_reporters?: number | null;
    is_primary?: boolean | null;
  },
  index = 0
): Locality {
  const matched = DEMO_LOCALITIES.find(
    (loc) => loc.slug.toLowerCase() === row.slug.toLowerCase()
  );
  const { mapX, mapY } = resolveLocalityMapPosition(
    row.slug,
    row.center_lat ?? matched?.centerLat,
    row.center_lng ?? matched?.centerLng,
    index
  );

  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameKn: row.name_kn ?? matched?.nameKn,
    taluk: row.taluk ?? matched?.taluk ?? "Brahmavar",
    district: row.district ?? matched?.district ?? "Udupi",
    pincode: row.pincode ?? matched?.pincode ?? "",
    centerLat: row.center_lat ?? matched?.centerLat ?? 13.4492,
    centerLng: row.center_lng ?? matched?.centerLng ?? 74.8054,
    mapX,
    mapY,
    description: row.description ?? matched?.description ?? "",
    activeReporters: row.active_reporters ?? matched?.activeReporters ?? 0,
    followersCount: matched?.followersCount ?? 500,
    isPrimary: row.is_primary ?? row.slug === "pethri",
  };
}

/**
 * Resolves a demo locality ID (e.g. "loc-pethri") to its canonical slug ("pethri").
 */
export function getLocalitySlugFromId(localityId?: string | null): string | null {
  if (!localityId) return null;
  const matched = DEMO_LOCALITIES.find(
    (loc) => loc.id === localityId || loc.slug === localityId
  );
  if (matched) return matched.slug;
  if (localityId.startsWith("loc-")) {
    return localityId.slice(4);
  }
  return null;
}

/**
 * Given a list of active localities (e.g. from Supabase) and an incoming locality filter
 * (either a Supabase UUID or a demo ID like "loc-pethri"), returns the matching locality name
 * or demo ID ("loc-<slug>") so demo-store filters work seamlessly.
 */
export function resolveDemoLocalityFilter(
  localityFilter: string | undefined,
  activeLocalities: Locality[]
): string | undefined {
  if (!localityFilter || localityFilter === "all") return localityFilter;
  const matched = activeLocalities.find(
    (loc) =>
      loc.id === localityFilter ||
      loc.slug.toLowerCase() === localityFilter.toLowerCase() ||
      `loc-${loc.slug}`.toLowerCase() === localityFilter.toLowerCase()
  );
  if (matched) {
    const demoMatch = DEMO_LOCALITIES.find(
      (d) => d.slug.toLowerCase() === matched.slug.toLowerCase()
    );
    return demoMatch?.id ?? matched.name;
  }
  return localityFilter;
}

/**
 * Rewrites a demo item's localityId (e.g. "loc-pethri") to match the active
 * locality record's ID (e.g. Supabase UUID) when present so UI filters and map
 * pin counts align 1:1.
 */
export function alignItemLocalityId<
  T extends { localityId?: string; localityName?: string },
>(item: T, activeLocalities: Locality[]): T {
  const matched = activeLocalities.find(
    (loc) =>
      loc.id === item.localityId ||
      `loc-${loc.slug}`.toLowerCase() === (item.localityId ?? "").toLowerCase() ||
      (item.localityName &&
        loc.name.toLowerCase() === item.localityName.toLowerCase())
  );
  if (!matched) return item;
  return {
    ...item,
    localityId: matched.id,
    localityName: matched.name,
  };
}
