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

/**
 * MySQL / MariaDB gave up on a transaction because another one held the same
 * rows (deadlock 1213, lock wait timeout 1205; Prisma P2034). Overlaps are
 * prevented by locking the resource row, so this means "try again", never a
 * double booking.
 */
export function isWriteConflict(error: unknown): boolean {
  const text = String((error as { message?: string })?.message ?? "") + JSON.stringify(error ?? {});
  return /P2034|\b1213\b|\b1205\b|Deadlock found|Lock wait timeout/i.test(text);
}
