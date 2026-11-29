export interface EditorialVerificationState {
  editorialClassification?: string | null;
  needsUrlVerification?: boolean | null;
  sourceUrl?: string | null;
  sourceEvidenceNote?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
}

export function isDirectSourceArticleUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;

  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.port === "" &&
      /^(?:[a-z0-9-]+\.)+[a-z0-9-]{2,}$/i.test(url.hostname) &&
      !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname) &&
      url.pathname.split("/").filter(Boolean).length > 0
    );
  } catch {
    return false;
  }
}

export function getPublishingBlockReason(
  post: EditorialVerificationState
): string | null {
  if (post.editorialClassification === "UNVERIFIED") {
    return "UNVERIFIED articles cannot be published.";
  }
  if (post.editorialClassification === "SAMPLE") {
    return "Sample articles cannot be published.";
  }
  if (post.editorialClassification !== "REAL") {
    return "Only explicitly verified REAL articles can be published.";
  }
  if (post.needsUrlVerification !== false) {
    return "The source still requires verification.";
  }
  if (!isDirectSourceArticleUrl(post.sourceUrl)) {
    return "A direct HTTPS source article URL is required.";
  }
  if ((post.sourceEvidenceNote?.trim().length ?? 0) < 20) {
    return "A substantive source evidence note is required.";
  }
  if ((post.sourceEvidenceNote?.trim().length ?? 0) > 2000) {
    return "The source evidence note is too long.";
  }
  if (!post.verifiedBy || !post.verifiedAt) {
    return "An editor must explicitly verify the source first.";
  }
  return null;
}
