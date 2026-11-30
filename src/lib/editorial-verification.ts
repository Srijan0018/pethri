export type EditorialSourceType =
  | "external_article"
  | "original_reporting"
  | "official_source";

export interface EditorialSourceDetails {
  // Original Pethri Reporting fields (matched by verify_post_source SQL RPC)
  reporterName?: string | null;
  reportingLocation?: string | null;
  reportingNotes?: string | null;
  fieldObservations?: string | null;
  interviewDetails?: string | null;
  evidenceReference?: string | null;
  // Official Source fields (matched by verify_post_source SQL RPC)
  issuingOrganisation?: string | null;
  referenceNumber?: string | null;
  documentDate?: string | null;
  pressReleaseTitle?: string | null;
  documentUrl?: string | null;
}

export interface EditorialVerificationState {
  editorialClassification?: string | null;
  sourceType?: EditorialSourceType | string | null;
  sourceDetails?: EditorialSourceDetails | null;
  needsUrlVerification?: boolean | null;
  sourceUrl?: string | null;
  sourceEvidenceNote?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
}

const GENERIC_HOMEPAGE_PATHS = new Set([
  "",
  "/",
  "/news",
  "/latest",
  "/home",
  "/index",
  "/index.html",
  "/index.php",
]);

export function normalizeEditorialSourceType(
  sourceType?: string | null,
  editorialClassification?: string | null
): EditorialSourceType {
  if (
    sourceType === "external_article" ||
    sourceType === "original_reporting" ||
    sourceType === "official_source"
  ) {
    return sourceType;
  }

  if (
    editorialClassification === "original_reporting" ||
    editorialClassification === "civic_reporting"
  ) {
    return "original_reporting";
  }

  if (editorialClassification === "official_press_release") {
    return "official_source";
  }

  return "external_article";
}

export function isValidHttpsUrl(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (!parsed.hostname || parsed.port) return false;
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("[")
  ) {
    return false;
  }
  if (/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname)) return false;

  return true;
}

export function isDirectSourceArticleUrl(value?: string | null): boolean {
  if (!isValidHttpsUrl(value)) return false;
  const parsed = new URL(value!.trim());

  const normalizedPath = parsed.pathname.replace(/\/+$/, "") || "/";
  if (GENERIC_HOMEPAGE_PATHS.has(normalizedPath.toLowerCase()) && !parsed.search) {
    return false;
  }

  return true;
}

export function getSourceVerificationBlockReason(
  post: EditorialVerificationState
): string | null {
  const sourceType = normalizeEditorialSourceType(
    post.sourceType,
    post.editorialClassification
  );
  const evidenceNote = post.sourceEvidenceNote?.trim() ?? "";
  const details = post.sourceDetails ?? {};

  if (evidenceNote.length < 20) {
    return "A substantive source evidence note of at least 20 characters is required.";
  }
  if (evidenceNote.length > 2000) {
    return "Source evidence note is too long; the maximum is 2000 characters.";
  }

  if (sourceType === "external_article") {
    if (!isDirectSourceArticleUrl(post.sourceUrl)) {
      return "External articles require a direct HTTPS permalink to the source article (not a site homepage).";
    }
    return null;
  }

  if (sourceType === "original_reporting") {
    if ((details.reporterName?.trim().length ?? 0) < 2) {
      return "Original Pethri reporting requires the assigned reporter or correspondent name.";
    }
    const notesCombined = [
      details.reportingNotes?.trim() ?? "",
      details.fieldObservations?.trim() ?? "",
      details.interviewDetails?.trim() ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    if (notesCombined.length < 10) {
      return "Original Pethri reporting requires reporting notes, field observations, or interview details.";
    }
    if (post.sourceUrl?.trim() && !isValidHttpsUrl(post.sourceUrl)) {
      return "Optional reference URL must be a valid HTTPS link.";
    }
    return null;
  }

  if (sourceType === "official_source") {
    if ((details.issuingOrganisation?.trim().length ?? 0) < 2) {
      return "Official source articles require the issuing government, police, municipal, or institutional authority name.";
    }
    const officialUrl = post.sourceUrl?.trim() ?? "";
    const documentUrl = details.documentUrl?.trim() ?? "";
    if (!officialUrl && !documentUrl) {
      return "Official source articles require an official HTTPS bulletin URL or an attached notice document URL.";
    }
    if (officialUrl && !isValidHttpsUrl(officialUrl)) {
      return "Official bulletin URL must be a valid HTTPS link.";
    }
    if (documentUrl && !isValidHttpsUrl(documentUrl)) {
      return "Official notice document URL must be a valid HTTPS link.";
    }
    return null;
  }

  return null;
}

export function getPublishingBlockReason(
  post: EditorialVerificationState
): string | null {
  if (!post.verifiedAt || !post.verifiedBy) {
    return "Please explicitly verify the source in Stage 1 before publishing.";
  }

  if (!post.editorialClassification) {
    return "A REAL editorial classification is required before publishing.";
  }
  if (post.editorialClassification !== "REAL") {
    return `Articles classified ${post.editorialClassification} cannot be published.`;
  }

  if (post.needsUrlVerification) {
    return "This article requires verification after edits or while pending. Re-verify the source before publishing.";
  }

  return getSourceVerificationBlockReason(post);
}
