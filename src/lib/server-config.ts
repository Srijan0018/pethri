/**
 * Server-side configuration and environment guards for Pethri.com
 */

export function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === "production";
}

export function isDemoModeEnabled(): boolean {
  return false;
}
