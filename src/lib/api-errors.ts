import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export function serviceUnavailableResponse(
  operation: string,
  error: unknown
) {
  const requestId = randomUUID();
  const diagnosticCode =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : error && typeof error === "object" && "status" in error
        ? String(error.status)
        : "unknown";
  const message =
    error && typeof error === "object" && "message" in error
      ? error.message
      : null;
  const permissionDeniedTable =
    typeof message === "string"
      ? /^permission denied for table ([a-z_][a-z0-9_]*)$/i.exec(message.trim())?.[1]
      : undefined;

  console.error("Supabase API operation failed", {
    requestId,
    operation,
    code: diagnosticCode,
    table: permissionDeniedTable,
  });
  return NextResponse.json(
    { error: "Service temporarily unavailable.", requestId },
    { status: 503 }
  );
}
