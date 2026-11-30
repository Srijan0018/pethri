import assert from "node:assert/strict";
import test from "node:test";
import { createDatabaseErrorDiagnostic } from "../src/lib/database-diagnostics.ts";

test("formats a safe diagnostic correlated with the request ID", () => {
  const diagnostic = createDatabaseErrorDiagnostic(
    "request-id",
    "posts.create",
    {
      code: "42501",
      message: "permission denied for table posts",
    }
  );

  assert.deepEqual(diagnostic, {
    requestId: "request-id",
    operation: "posts.create",
    code: "42501",
    message: "permission denied for table posts",
    table: "posts",
  });
});

test("redacts unrecognized database messages that may contain personal data", () => {
  const diagnostic = createDatabaseErrorDiagnostic(
    "request-id",
    "posts.create",
    {
      code: "23505",
      message: "duplicate key for alice@example.com with token secret-value",
    }
  );

  assert.equal(
    diagnostic.message,
    "Database operation failed; detailed message redacted"
  );
  assert.equal(JSON.stringify(diagnostic).includes("alice@example.com"), false);
  assert.equal(JSON.stringify(diagnostic).includes("secret-value"), false);
});
