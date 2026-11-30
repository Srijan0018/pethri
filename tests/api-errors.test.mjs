import assert from "node:assert/strict";
import test from "node:test";
import {
  createDatabaseErrorDiagnostic,
  getDatabaseErrorHttpStatus,
} from "../src/lib/database-diagnostics.ts";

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

test("maps database failures to client, server, or availability statuses", () => {
  assert.equal(getDatabaseErrorHttpStatus({ code: "23505" }), 409);
  assert.equal(getDatabaseErrorHttpStatus({ code: "22P02" }), 400);
  assert.equal(getDatabaseErrorHttpStatus({ code: "42501" }), 500);
  assert.equal(getDatabaseErrorHttpStatus({ code: "08006" }), 503);
  assert.equal(getDatabaseErrorHttpStatus({ status: 503 }), 503);
  assert.equal(getDatabaseErrorHttpStatus({ code: "unknown" }), 500);
});
