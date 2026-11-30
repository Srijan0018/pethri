import assert from "node:assert/strict";
import test from "node:test";
import { getOwnedEditorialStoragePath } from "../src/lib/media-storage.ts";

test("resolves only paths owned by the asset owner in the official media bucket", () => {
  assert.equal(
    getOwnedEditorialStoragePath(
      "https://project.supabase.co/storage/v1/object/public/public-editorial-media/editorial/user-1/photo.webp",
      "public-editorial-media",
      "user-1"
    ),
    "editorial/user-1/photo.webp"
  );
  assert.equal(
    getOwnedEditorialStoragePath(
      "https://project.supabase.co/storage/v1/object/public/public-editorial-media/editorial/user-2/photo.webp",
      "public-editorial-media",
      "user-1"
    ),
    null
  );
  assert.equal(
    getOwnedEditorialStoragePath(
      "https://project.supabase.co/storage/v1/object/public/private-tip-evidence/editorial/user-1/photo.webp",
      "private-tip-evidence",
      "user-1"
    ),
    null
  );
});
