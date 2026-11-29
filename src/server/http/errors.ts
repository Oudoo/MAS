import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AccessDeniedError, DomainError } from "@/server/domain/errors";

const STATUS_BY_CODE: Record<string, number> = {
  VALIDATION: 422,
  SLOT_UNAVAILABLE: 409,
  SLOT_CONFLICT: 409,
  NOT_FOUND: 404,
  SERVICE_UNAVAILABLE: 422,
  LOCATION_NOT_OFFERED: 422,
  ZONE_REQUIRED: 422,
  ZONE_UNAVAILABLE: 422,
  PARTY_SIZE_INVALID: 422,
  NOT_INITIALISED: 503,
};

/** Maps domain, validation and access errors to JSON without leaking internals. */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AccessDeniedError) {
    return NextResponse.json({ code: "UNAUTHORIZED", message: error.message }, { status: 401 });
  }
  if (error instanceof DomainError) {
    return NextResponse.json(
      { code: error.code, message: error.message, ...(error.details ?? {}) },
      { status: STATUS_BY_CODE[error.code] ?? 400 },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { code: "VALIDATION", message: "Invalid request.", fieldErrors: z.flattenError(error).fieldErrors },
      { status: 422 },
    );
  }
  console.error("[api] unexpected error", error);
  return NextResponse.json({ code: "INTERNAL", message: "Unexpected error." }, { status: 500 });
}
