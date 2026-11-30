export function getOwnedEditorialStoragePath(
  publicUrl: string,
  bucketName: string,
  ownerId: string
): string | null {
  if (bucketName !== "public-editorial-media") return null;

  let pathname: string;
  try {
    pathname = new URL(publicUrl).pathname;
  } catch {
    return null;
  }

  const marker = `/storage/v1/object/public/${bucketName}/`;
  const markerIndex = pathname.indexOf(marker);
  if (markerIndex < 0) return null;

  let storagePath: string;
  try {
    storagePath = decodeURIComponent(pathname.slice(markerIndex + marker.length));
  } catch {
    return null;
  }

  if (
    !storagePath.startsWith(`editorial/${ownerId}/`) ||
    storagePath.split("/").some((segment) => segment === "." || segment === "..")
  ) {
    return null;
  }
  return storagePath;
}
