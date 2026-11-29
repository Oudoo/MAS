"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError, z } from "zod";
import { getI18n } from "@/lib/i18n/server";
import { parseMoneyInput } from "@/lib/money";
import { isValidDateKey } from "@/lib/time";
import { draftReply, saveFinalText } from "@/server/assistant";
import type { ReplyDraft } from "@/server/assistant/types";
import { requireOwner, signInWithPasscode, signOut } from "@/server/auth/session";
import { db } from "@/server/db";
import {
  availableStartsForReschedule,
  cancelBooking,
  completeBooking,
  confirmBooking,
  rescheduleBooking,
  type SerializedSlot,
  setAgreedPrice,
  startBooking,
  updateInternalNotes,
} from "@/server/domain/bookings";
import { createBridalPlanFromBooking, saveBridalPlan } from "@/server/domain/bridal-service";
import { saveLook, updateClientProfile } from "@/server/domain/clients";
import { AccessDeniedError, DomainError } from "@/server/domain/errors";
import { addExpense, PAYMENT_METHODS, recordPayment, recordRefund, removeExpense } from "@/server/domain/ledger";
import {
  addBlock,
  removeBlock,
  updateBookingRules,
  updateBusiness,
  updateHours,
  updatePolicies,
  updateResource,
  updateService,
  updateZone,
} from "@/server/domain/settings";

export type ActionResult<T = null> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: string;
      message: string;
      details?: Record<string, unknown>;
      fieldErrors?: Record<string, string[] | undefined>;
    };

function failure(error: unknown): ActionResult<never> {
  if (error instanceof AccessDeniedError) return { ok: false, code: "UNAUTHORIZED", message: error.message };
  if (error instanceof DomainError) {
    const { fieldErrors, ...rest } = (error.details ?? {}) as { fieldErrors?: Record<string, string[] | undefined> };
    return { ok: false, code: error.code, message: error.message, details: rest, fieldErrors };
  }
  if (error instanceof ZodError) {
    return { ok: false, code: "VALIDATION", message: "Invalid input.", fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[] | undefined> };
  }
  console.error("[owner action] unexpected error", error);
  return { ok: false, code: "INTERNAL", message: "Unexpected error." };
}

async function run<T>(fn: (actor: string) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const session = await requireOwner();
    const data = await fn(`owner:${session.name}`);
    revalidatePath("/app", "layout");
    return { ok: true, data };
  } catch (error) {
    return failure(error);
  }
}

function money(value: string | null | undefined, field = "amount"): number {
  const minor = parseMoneyInput(value ?? "");
  if (minor === null) throw new DomainError("AMOUNT_INVALID", "Enter an amount greater than zero.", { fieldErrors: { [field]: ["Invalid amount"] } });
  return minor;
}

const methodSchema = z.enum(PAYMENT_METHODS);

// ───────────── Access ─────────────

export async function signInAction(_prev: { error: boolean } | null, formData: FormData): Promise<{ error: boolean }> {
  const passcode = String(formData.get("passcode") ?? "");
  const next = String(formData.get("next") ?? "/app/today");
  const ok = passcode.length > 0 && (await signInWithPasscode(passcode));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 400));
    return { error: true };
  }
  redirect(next.startsWith("/app") ? next : "/app/today");
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect("/");
}

// ───────────── Booking lifecycle ─────────────

export async function confirmBookingAction(input: {
  bookingId: string;
  agreedPrice: string;
  recordDeposit: boolean;
  depositAmount?: string;
  depositMethod?: string;
  depositReference?: string;
}): Promise<ActionResult<null>> {
  return run(async (actor) => {
    const agreed = money(input.agreedPrice, "agreedPrice");
    const deposit = input.recordDeposit
      ? { amountMinor: money(input.depositAmount, "depositAmount"), method: methodSchema.parse(input.depositMethod), reference: input.depositReference ?? null }
      : null;
    await confirmBooking(db, { bookingId: input.bookingId, agreedPriceMinor: agreed, deposit }, actor);
    return null;
  });
}

export async function rescheduleOptionsAction(bookingId: string, dateKey: string): Promise<ActionResult<SerializedSlot[]>> {
  return run(async () => {
    if (!isValidDateKey(dateKey)) throw new DomainError("VALIDATION", "Invalid date.");
    return availableStartsForReschedule(db, bookingId, dateKey);
  });
}

export async function rescheduleBookingAction(bookingId: string, startIso: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    const start = new Date(startIso);
    if (Number.isNaN(start.getTime())) throw new DomainError("VALIDATION", "Invalid start time.");
    await rescheduleBooking(db, { bookingId, newStart: start }, actor);
    return null;
  });
}

export async function startBookingAction(bookingId: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await startBooking(db, bookingId, actor);
    return null;
  });
}

export async function completeBookingAction(bookingId: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await completeBooking(db, bookingId, actor);
    return null;
  });
}

export async function cancelBookingAction(bookingId: string, reason: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await cancelBooking(db, bookingId, reason, actor);
    return null;
  });
}

export async function setAgreedPriceAction(bookingId: string, amount: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await setAgreedPrice(db, bookingId, money(amount), actor);
    return null;
  });
}

export async function saveInternalNotesAction(bookingId: string, notes: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await updateInternalNotes(db, bookingId, notes.slice(0, 2000), actor);
    return null;
  });
}

// ───────────── Money ─────────────

export async function recordPaymentAction(input: {
  bookingId: string;
  kind: "DEPOSIT" | "PAYMENT";
  amount: string;
  method: string;
  reference?: string;
  note?: string;
}): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await recordPayment(db, { ...input, amountMinor: money(input.amount) }, actor);
    return null;
  });
}

export async function recordRefundAction(input: {
  bookingId: string;
  amount: string;
  method: string;
  refundOfId?: string;
  reason: string;
}): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await recordRefund(db, { ...input, refundOfId: input.refundOfId || null, amountMinor: money(input.amount) }, actor);
    return null;
  });
}

export async function addExpenseAction(input: { bookingId: string; category: string; amount: string; description: string }): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await addExpense(db, { ...input, amountMinor: money(input.amount) }, actor);
    return null;
  });
}

export async function removeExpenseAction(expenseId: string): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await removeExpense(db, expenseId, actor);
    return null;
  });
}

// ───────────── Clients & looks ─────────────

export async function updateClientAction(payload: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    await updateClientProfile(db, payload);
    return null;
  });
}

export async function saveLookAction(payload: unknown, mode: "update" | "new-version" | "create"): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const look = await saveLook(db, payload, mode);
    return { id: look.id };
  });
}

// ───────────── Bridal ─────────────

export async function saveBridalPlanAction(payload: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await saveBridalPlan(db, payload, actor);
    return null;
  });
}

export async function createBridalPlanAction(bookingId: string): Promise<ActionResult<{ eventId: string }>> {
  return run(async (actor) => {
    const event = await createBridalPlanFromBooking(db, bookingId, actor);
    return { eventId: event.id };
  });
}

// ───────────── Assistant ─────────────

export async function draftReplyAction(input: { inquiry: string; language: "auto" | "en" | "ar" }): Promise<ActionResult<{ id: string; draft: ReplyDraft }>> {
  return run(async () => {
    // The reply follows the customer's language; the notes beside it follow Sheko's interface.
    const { lang } = await getI18n();
    return draftReply(db, { inquiry: input.inquiry, language: input.language, noteLanguage: lang });
  });
}

export async function saveReplyAction(id: string, text: string, status: "EDITED" | "COPIED"): Promise<ActionResult<null>> {
  return run(async () => {
    await saveFinalText(db, id, text, status);
    return null;
  });
}

// ───────────── Settings ─────────────

export async function updateBusinessAction(payload: unknown) {
  return run(async () => {
    await updateBusiness(db, payload);
    return null;
  });
}

export async function updateRulesAction(payload: unknown) {
  return run(async () => {
    await updateBookingRules(db, payload);
    return null;
  });
}

export async function updatePoliciesAction(payload: unknown) {
  return run(async () => {
    await updatePolicies(db, payload);
    return null;
  });
}

export async function updateServiceAction(payload: unknown) {
  return run(async () => {
    await updateService(db, payload);
    return null;
  });
}

export async function updateZoneAction(payload: unknown) {
  return run(async () => {
    await updateZone(db, payload);
    return null;
  });
}

export async function updateHoursAction(payload: unknown) {
  return run(async () => {
    await updateHours(db, payload);
    return null;
  });
}

export async function updateResourceAction(payload: unknown) {
  return run(async () => {
    await updateResource(db, payload);
    return null;
  });
}

export async function addBlockAction(payload: unknown) {
  return run(async () => {
    await addBlock(db, payload);
    return null;
  });
}

export async function removeBlockAction(id: string) {
  return run(async () => {
    await removeBlock(db, id);
    return null;
  });
}
