import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { DomainError } from "./errors";
import { type BookingFinance, checkIncomingPayment, checkRefund, summarizeBooking } from "./finance";

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000, isolationLevel: "ReadCommitted" } as const;

export const PAYMENT_METHODS = ["CASH", "INSTAPAY", "BANK_TRANSFER", "WALLET", "CARD"] as const;
export const EXPENSE_CATEGORIES = ["ASSISTANT", "TRAVEL", "PRODUCTS", "LASHES", "EQUIPMENT", "OTHER"] as const;

export const paymentSchema = z.object({
  bookingId: z.string().min(1),
  kind: z.enum(["DEPOSIT", "PAYMENT"]),
  amountMinor: z.number().int().positive(),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

export const refundSchema = z.object({
  bookingId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  method: z.enum(PAYMENT_METHODS),
  refundOfId: z.string().min(1).optional().nullable(),
  reason: z.string().trim().min(3, "Give a reason for the refund").max(500),
});

export const expenseSchema = z.object({
  bookingId: z.string().min(1),
  category: z.enum(EXPENSE_CATEGORIES),
  amountMinor: z.number().int().positive(),
  description: z.string().trim().min(2).max(200),
});

type Tx = Prisma.TransactionClient;

async function lockedFinance(tx: Tx, bookingId: string) {
  await tx.$queryRaw`SELECT id FROM Booking WHERE id = ${bookingId} FOR UPDATE`;
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: { payments: true, expenses: true },
  });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  const finance = summarizeBooking({
    status: booking.status,
    agreedMinor: booking.agreedPriceMinor ?? booking.quotedTotalMinor,
    depositRequiredMinor: booking.depositRequiredMinor,
    payments: booking.payments,
    expenses: booking.expenses,
  });
  return { booking, finance };
}

const RULE_MESSAGES: Record<string, string> = {
  AMOUNT_INVALID: "Enter an amount greater than zero.",
  BOOKING_CANCELLED: "Payments cannot be added to a cancelled booking. Record a refund instead.",
  BOOKING_PENDING_PAYMENT: "Record a deposit or confirm the booking before taking further payments.",
  EXCEEDS_OUTSTANDING: "The amount is more than the outstanding balance.",
  DEPOSIT_ALREADY_RECORDED: "A deposit is already recorded. Use a payment for further amounts.",
  EXCEEDS_REFUNDABLE: "The refund is more than the money held for this booking or receipt.",
  REFUND_TARGET_INVALID: "Choose a valid receipt to refund against.",
};

export async function recordPayment(db: Db, raw: unknown, actor: string, now: Date = new Date()) {
  const input = paymentSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const { booking, finance } = await lockedFinance(tx, input.bookingId);
    const rule = checkIncomingPayment(finance, booking.status, input.kind, input.amountMinor);
    if (rule) throw new DomainError(rule, RULE_MESSAGES[rule] ?? "Invalid payment.", { outstandingMinor: finance.outstandingMinor });
    const payment = await tx.payment.create({
      data: {
        bookingId: input.bookingId,
        kind: input.kind,
        amountMinor: input.amountMinor,
        method: input.method,
        reference: input.reference || null,
        note: input.note || null,
        receivedAt: now,
        createdBy: actor,
      },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: input.bookingId,
        type: "PAYMENT",
        message: `${input.kind === "DEPOSIT" ? "Deposit" : "Payment"} recorded.`,
        dataJson: JSON.stringify({ kind: input.kind, amountMinor: input.amountMinor, method: input.method }),
        actor,
      },
    });
    return payment;
  }, TX_OPTIONS);
}

export async function recordRefund(db: Db, raw: unknown, actor: string, now: Date = new Date()) {
  const input = refundSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const { booking, finance } = await lockedFinance(tx, input.bookingId);
    const rule = checkRefund(finance, booking.payments, input.amountMinor, input.refundOfId ?? null);
    if (rule) throw new DomainError(rule, RULE_MESSAGES[rule] ?? "Invalid refund.", { refundableMinor: finance.collectedMinor });
    const refund = await tx.payment.create({
      data: {
        bookingId: input.bookingId,
        kind: "REFUND",
        amountMinor: input.amountMinor,
        method: input.method,
        refundOfId: input.refundOfId || null,
        note: input.reason,
        receivedAt: now,
        createdBy: actor,
      },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: input.bookingId,
        type: "REFUND",
        message: `Refund recorded: ${input.reason}`,
        dataJson: JSON.stringify({ amountMinor: input.amountMinor, method: input.method, reason: input.reason }),
        actor,
      },
    });
    return refund;
  }, TX_OPTIONS);
}

export async function addExpense(db: Db, raw: unknown, actor: string, now: Date = new Date()) {
  const input = expenseSchema.parse(raw);
  return db.$transaction(async (tx) => {
    await lockedFinance(tx, input.bookingId);
    const expense = await tx.expense.create({
      data: {
        bookingId: input.bookingId,
        category: input.category,
        amountMinor: input.amountMinor,
        description: input.description,
        incurredAt: now,
      },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: input.bookingId,
        type: "EXPENSE",
        message: `Expense recorded: ${input.description}`,
        dataJson: JSON.stringify({ category: input.category, amountMinor: input.amountMinor }),
        actor,
      },
    });
    return expense;
  }, TX_OPTIONS);
}

export async function removeExpense(db: Db, expenseId: string, actor: string) {
  return db.$transaction(async (tx) => {
    const expense = await tx.expense.findUnique({ where: { id: expenseId } });
    if (!expense) throw new DomainError("NOT_FOUND", "Expense not found.");
    await tx.expense.delete({ where: { id: expenseId } });
    await tx.bookingEvent.create({
      data: {
        bookingId: expense.bookingId,
        type: "EXPENSE",
        message: `Expense removed: ${expense.description}`,
        dataJson: JSON.stringify({ category: expense.category, amountMinor: -expense.amountMinor }),
        actor,
      },
    });
  }, TX_OPTIONS);
}

export async function bookingFinance(db: Db, bookingId: string): Promise<BookingFinance> {
  const booking = await db.booking.findUnique({ where: { id: bookingId }, include: { payments: true, expenses: true } });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  return summarizeBooking({
    status: booking.status,
    agreedMinor: booking.agreedPriceMinor ?? booking.quotedTotalMinor,
    depositRequiredMinor: booking.depositRequiredMinor,
    payments: booking.payments,
    expenses: booking.expenses,
  });
}
