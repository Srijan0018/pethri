import assert from "node:assert/strict";
import test from "node:test";
import {
  getPublishingBlockReason,
  isDirectSourceArticleUrl,
} from "../src/lib/editorial-verification.ts";

const verifiedPost = {
  editorialClassification: "REAL",
  needsUrlVerification: false,
  sourceUrl: "https://news.example/articles/local-report-123",
  sourceEvidenceNote: "The linked report confirms the date and locality.",
  verifiedBy: "editor-uuid",
  verifiedAt: "2026-01-01T10:00:00.000Z",
};

test("requires a direct HTTPS article URL rather than a publisher homepage", () => {
  assert.equal(isDirectSourceArticleUrl(verifiedPost.sourceUrl), true);
  assert.equal(isDirectSourceArticleUrl("https://news.example/"), false);
  assert.equal(isDirectSourceArticleUrl("http://news.example/story"), false);
  assert.equal(isDirectSourceArticleUrl("https://127.0.0.1/story"), false);
  assert.equal(isDirectSourceArticleUrl("https://news.example:8443/story"), false);
});

test("blocks unverified classification and unresolved URL flags", () => {
  assert.match(
    getPublishingBlockReason({
      ...verifiedPost,
      editorialClassification: "UNVERIFIED",
    }) ?? "",
    /UNVERIFIED/
  );
  assert.match(
    getPublishingBlockReason({
      ...verifiedPost,
      editorialClassification: undefined,
    }) ?? "",
    /REAL/
  );
  assert.match(
    getPublishingBlockReason({
      ...verifiedPost,
      needsUrlVerification: true,
    }) ?? "",
    /requires verification/
  );
});

test("requires explicit editor verification and source evidence", () => {
  assert.match(
    getPublishingBlockReason({ ...verifiedPost, verifiedBy: null }) ?? "",
    /explicitly verify/
  );
  assert.match(
    getPublishingBlockReason({ ...verifiedPost, sourceEvidenceNote: "" }) ?? "",
    /evidence note/
  );
  assert.match(
    getPublishingBlockReason({
      ...verifiedPost,
      sourceEvidenceNote: "x".repeat(2001),
    }) ?? "",
    /too long/
  );
});

test("allows a complete editorial verification record", () => {
  assert.equal(getPublishingBlockReason(verifiedPost), null);
});
