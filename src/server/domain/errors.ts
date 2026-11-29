/** A business-rule failure with a stable code the UI can translate. */
export class DomainError extends Error {
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}

export class AccessDeniedError extends Error {
  constructor(message = "Owner access is required.") {
    super(message);
    this.name = "AccessDeniedError";
  }
}

/** PostgreSQL exclusion_violation — raised by Booking_no_overlap_per_resource. */
export function isOverlapViolation(error: unknown): boolean {
  const text = String((error as { message?: string })?.message ?? "") + JSON.stringify(error ?? {});
  return text.includes("23P01") || text.includes("Booking_no_overlap_per_resource");
}
