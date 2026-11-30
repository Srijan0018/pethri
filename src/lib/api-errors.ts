import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createDatabaseErrorDiagnostic,
  getDatabaseErrorHttpStatus,
} from "@/lib/database-diagnostics";

export function serviceUnavailableResponse(
  operation: string,
  error: unknown
) {
  const requestId = randomUUID();
  const status = getDatabaseErrorHttpStatus(error);
  console.error(
    "Supabase API operation failed",
    createDatabaseErrorDiagnostic(requestId, operation, error)
  );
  const message =
    status === 400
      ? "Invalid request."
      : status === 409
        ? "Request conflicts with existing data."
        : status === 422
          ? "Request did not meet database validation rules."
          : status === 503
            ? "Service temporarily unavailable."
            : "Database operation failed.";
  return NextResponse.json(
    { error: message, requestId },
    { status }
  );
}
