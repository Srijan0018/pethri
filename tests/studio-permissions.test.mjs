import assert from "node:assert/strict";
import test from "node:test";
import { hasStudioCapability } from "../src/lib/studio-permissions.ts";

test("breaking capability requires an explicit grant for non-editors", () => {
  assert.equal(
    hasStudioCapability(
      { role: "journalist", permissions: { breaking: true } },
      "breaking"
    ),
    true
  );
  assert.equal(
    hasStudioCapability(
      { role: "journalist", permissions: { breaking: false } },
      "breaking"
    ),
    false
  );
  assert.equal(
    hasStudioCapability(
      { role: "journalist", isSuspended: true, permissions: { breaking: true } },
      "breaking"
    ),
    false
  );
});
