/**
 * Server-side configuration and environment guards for Pethri.com
 */

export function isDemoModeEnabled(): boolean {
  const rawDemo = process.env.DEMO_MODE?.trim().toLowerCase();
  if (rawDemo === "false") return false;
  if (rawDemo === "true") return true;
  return !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
}

export function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === "production";
}
