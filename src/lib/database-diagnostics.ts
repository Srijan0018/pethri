type DatabaseError = {
  code?: unknown;
  message?: unknown;
  status?: unknown;
  table?: unknown;
};

const SAFE_IDENTIFIER = "[a-z_][a-z0-9_]*";

function getErrorRecord(error: unknown): DatabaseError {
  return error && typeof error === "object" ? error : {};
}

function safeIdentifier(value: unknown): string | undefined {
  return typeof value === "string" && new RegExp(`^${SAFE_IDENTIFIER}$`, "i").test(value)
    ? value
    : undefined;
}

function getDatabaseTable(error: DatabaseError, message: string): string | undefined {
  const explicitTable = safeIdentifier(error.table);
  if (explicitTable) return explicitTable;

  const patterns = [
    new RegExp(`permission denied for table ["']?(${SAFE_IDENTIFIER})["']?`, "i"),
    new RegExp(`row-level security policy for table ["']?(${SAFE_IDENTIFIER})["']?`, "i"),
    new RegExp(`relation ["']?(${SAFE_IDENTIFIER})["']? does not exist`, "i"),
  ];
  for (const pattern of patterns) {
    const table = pattern.exec(message)?.[1];
    if (table) return table;
  }
  return undefined;
}

function safeDatabaseMessage(message: unknown): string {
  if (typeof message !== "string") return "Database operation failed; message unavailable";
  const normalized = message.replace(/[\r\n\t]+/g, " ").trim();
  const patterns = [
    new RegExp(`^permission denied for table ["']?(${SAFE_IDENTIFIER})["']?$`, "i"),
    new RegExp(`^permission denied for sequence ["']?(${SAFE_IDENTIFIER})["']?$`, "i"),
    new RegExp(`^permission denied for schema ["']?(${SAFE_IDENTIFIER})["']?$`, "i"),
    new RegExp(`^new row violates row-level security policy(?: for table ["']?(${SAFE_IDENTIFIER})["']?)?$`, "i"),
    new RegExp(`^relation ["']?(${SAFE_IDENTIFIER})["']? does not exist$`, "i"),
    new RegExp(`^column ["']?(${SAFE_IDENTIFIER})["']? does not exist$`, "i"),
    new RegExp(
      `^null value in column ["']?(${SAFE_IDENTIFIER})["']? of relation ["']?(${SAFE_IDENTIFIER})["']? violates not-null constraint$`,
      "i"
    ),
    /^duplicate key value violates unique constraint ["']?[a-z_][a-z0-9_]*["']?$/i,
  ];
  if (patterns.some((pattern) => pattern.test(normalized))) return normalized;

  const invalidInput = /^invalid input syntax for type ([a-z_][a-z0-9_ ]*):/i.exec(normalized);
  if (invalidInput) return `invalid input syntax for type ${invalidInput[1]}: [value redacted]`;

  return "Database operation failed; detailed message redacted";
}

export function getDatabaseErrorHttpStatus(error: unknown): number {
  const errorRecord = getErrorRecord(error);
  const code =
    typeof errorRecord.code === "string" ? errorRecord.code.toUpperCase() : "";
  const status =
    typeof errorRecord.status === "number" ? errorRecord.status : undefined;

  if (status === 502 || status === 503 || status === 504) return 503;
  if (
    code.startsWith("08") ||
    ["53300", "57P01", "57P02", "57P03", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code)
  ) {
    return 503;
  }
  if (code === "23505" || code === "23503") return 409;
  if (code === "23502" || code === "23514" || code === "22001") return 422;
  if (code === "22P02") return 400;
  if (code.startsWith("22")) return 422;
  if (code.startsWith("23")) return 409;
  return 500;
}

export function createDatabaseErrorDiagnostic(
  requestId: string,
  operation: string,
  error: unknown
) {
  const errorRecord = getErrorRecord(error);
  const code =
    typeof errorRecord.code === "string" &&
    /^[a-z0-9]{5,8}$/i.test(errorRecord.code)
      ? errorRecord.code
      : "unknown";
  const rawMessage =
    typeof errorRecord.message === "string" ? errorRecord.message : "";

  return {
    requestId,
    operation,
    code,
    message: safeDatabaseMessage(errorRecord.message),
    table: getDatabaseTable(errorRecord, rawMessage) ?? null,
  };
}
