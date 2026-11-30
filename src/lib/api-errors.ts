import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createDatabaseErrorDiagnostic } from "@/lib/database-diagnostics";

export function serviceUnavailableResponse(
  operation: string,
  error: unknown
) {
  const requestId = randomUUID();
  console.error(
    "Supabase API operation failed",
    createDatabaseErrorDiagnostic(requestId, operation, error)
  );
  return NextResponse.json(
    { error: "Service temporarily unavailable.", requestId },
    { status: 503 }
  );
}
