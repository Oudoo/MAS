/**
 * Booking-level financial rules (pure). Every total is derived from the
 * append-only payment ledger and the expense list — nothing is stored twice.
 *
 *  - Cash collected        = deposits + payments − refunds (money actually held)
 *  - Outstanding balance   = agreed price − cash collected (never below zero)
 *  - Estimated contribution = agreed price − attributable expenses
 *    (for a cancelled booking: retained cash − expenses)
 */

export type PaymentKindValue = "DEPOSIT" | "PAYMENT" | "REFUND";
export type BookingStatusValue = "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export interface LedgerEntry {
  id: string;
  kind: PaymentKindValue;
  amountMinor: number;
  refundOfId?: string | null;
}

export interface ExpenseEntry {
  amountMinor: number;
}

export type PaymentState = "UNPAID" | "DEPOSIT_PAID" | "PARTIALLY_PAID" | "PAID" | "REFUNDED" | "CREDIT_DUE";

export interface BookingFinance {
  agreedMinor: number;
  receivedMinor: number;
  refundedMinor: number;
  collectedMinor: number;
  outstandingMinor: number;
  creditMinor: number;
  expensesMinor: number;
  contributionMinor: number;
  depositPaidMinor: number;
  depositRequiredMinor: number;
  state: PaymentState;
}

export function summarizeBooking(input: {
  status: BookingStatusValue;
  agreedMinor: number;
  depositRequiredMinor: number;
  payments: LedgerEntry[];
  expenses: ExpenseEntry[];
}): BookingFinance {
  const receivedMinor = sum(input.payments.filter((p) => p.kind !== "REFUND"));
  const refundedMinor = sum(input.payments.filter((p) => p.kind === "REFUND"));
  const depositPaidMinor = sum(input.payments.filter((p) => p.kind === "DEPOSIT"));
  const collectedMinor = receivedMinor - refundedMinor;
  const expensesMinor = input.expenses.reduce((acc, e) => acc + e.amountMinor, 0);
  const cancelled = input.status === "CANCELLED";

  const outstandingMinor = cancelled ? 0 : Math.max(0, input.agreedMinor - collectedMinor);
  const creditMinor = cancelled ? Math.max(0, collectedMinor) : Math.max(0, collectedMinor - input.agreedMinor);
  const contributionMinor = cancelled ? collectedMinor - expensesMinor : input.agreedMinor - expensesMinor;

  let state: PaymentState;
  if (refundedMinor > 0 && collectedMinor === 0) state = "REFUNDED";
  else if (creditMinor > 0 && !cancelled) state = "CREDIT_DUE";
  else if (cancelled && collectedMinor > 0) state = "CREDIT_DUE";
  else if (collectedMinor <= 0) state = "UNPAID";
  else if (outstandingMinor === 0) state = "PAID";
  else if (depositPaidMinor > 0 && collectedMinor === depositPaidMinor) state = "DEPOSIT_PAID";
  else state = "PARTIALLY_PAID";

  return {
    agreedMinor: input.agreedMinor,
    receivedMinor,
    refundedMinor,
    collectedMinor,
    outstandingMinor,
    creditMinor,
    expensesMinor,
    contributionMinor,
    depositPaidMinor,
    depositRequiredMinor: input.depositRequiredMinor,
    state,
  };
}

function sum(entries: LedgerEntry[]): number {
  return entries.reduce((acc, e) => acc + e.amountMinor, 0);
}

export type LedgerRuleError =
  | "AMOUNT_INVALID"
  | "BOOKING_CANCELLED"
  | "BOOKING_PENDING_PAYMENT"
  | "EXCEEDS_OUTSTANDING"
  | "DEPOSIT_ALREADY_RECORDED"
  | "EXCEEDS_REFUNDABLE"
  | "REFUND_TARGET_INVALID"
  | "PRICE_BELOW_COLLECTED";

/** Validates a new incoming payment against the current ledger. */
export function checkIncomingPayment(
  finance: BookingFinance,
  status: BookingStatusValue,
  kind: "DEPOSIT" | "PAYMENT",
  amountMinor: number,
): LedgerRuleError | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return "AMOUNT_INVALID";
  if (status === "CANCELLED") return "BOOKING_CANCELLED";
  if (kind === "PAYMENT" && status === "PENDING") return "BOOKING_PENDING_PAYMENT";
  if (kind === "DEPOSIT" && finance.depositPaidMinor > 0) return "DEPOSIT_ALREADY_RECORDED";
  if (amountMinor > finance.outstandingMinor) return "EXCEEDS_OUTSTANDING";
  return null;
}

/** Validates a refund against the money actually held (and the linked receipt, if any). */
export function checkRefund(
  finance: BookingFinance,
  payments: LedgerEntry[],
  amountMinor: number,
  refundOfId: string | null,
): LedgerRuleError | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return "AMOUNT_INVALID";
  if (amountMinor > finance.collectedMinor) return "EXCEEDS_REFUNDABLE";
  if (refundOfId) {
    const target = payments.find((p) => p.id === refundOfId);
    if (!target || target.kind === "REFUND") return "REFUND_TARGET_INVALID";
    const alreadyRefunded = payments
      .filter((p) => p.kind === "REFUND" && p.refundOfId === refundOfId)
      .reduce((acc, p) => acc + p.amountMinor, 0);
    if (amountMinor > target.amountMinor - alreadyRefunded) return "EXCEEDS_REFUNDABLE";
  }
  return null;
}

export function checkAgreedPrice(finance: BookingFinance, newAgreedMinor: number): LedgerRuleError | null {
  if (!Number.isSafeInteger(newAgreedMinor) || newAgreedMinor <= 0) return "AMOUNT_INVALID";
  if (newAgreedMinor < finance.collectedMinor) return "PRICE_BELOW_COLLECTED";
  return null;
}
