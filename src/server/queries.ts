/**
 * Read models for the owner workspace. Every financial figure is derived from
 * the ledger via summarizeBooking — nothing is cached or stored twice.
 */

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { addDaysToKey, addMinutes, cairoDateKey, cairoParts, cairoToUtc } from "@/lib/time";
import { summarizeBooking, type BookingFinance } from "@/server/domain/finance";

const bookingInclude = {
  client: true,
  service: true,
  travelZone: true,
  resource: true,
  payments: true,
  expenses: true,
  bridalEvent: { select: { id: true } },
} as const;

export type BookingWithRelations = Awaited<ReturnType<typeof loadBookings>>[number];

function loadBookings(where: Prisma.BookingWhereInput, orderBy: "asc" | "desc" = "asc") {
  return db.booking.findMany({ where, include: bookingInclude, orderBy: { startsAt: orderBy } });
}

export function financeOf(b: { status: "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"; agreedPriceMinor: number | null; quotedTotalMinor: number; depositRequiredMinor: number; payments: Array<{ id: string; kind: "DEPOSIT" | "PAYMENT" | "REFUND"; amountMinor: number; refundOfId: string | null }>; expenses: Array<{ amountMinor: number }> }): BookingFinance {
  return summarizeBooking({
    status: b.status,
    agreedMinor: b.agreedPriceMinor ?? b.quotedTotalMinor,
    depositRequiredMinor: b.depositRequiredMinor,
    payments: b.payments,
    expenses: b.expenses,
  });
}

export type AttentionReason = "OVERDUE" | "NO_DEPOSIT" | "DUE_SOON";

export async function getTodayData(now: Date = new Date()) {
  const todayKey = cairoDateKey(now);
  const dayStart = cairoToUtc(todayKey, 0);
  const dayEnd = cairoToUtc(addDaysToKey(todayKey, 1), 0);
  const in48h = addMinutes(now, 48 * 60);

  const [today, pending, upcomingMobile, money] = await Promise.all([
    loadBookings({ startsAt: { gte: dayStart, lt: dayEnd }, status: { in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] } }),
    loadBookings({ status: "PENDING" }),
    loadBookings({ locationType: "MOBILE", status: { in: ["CONFIRMED", "IN_PROGRESS"] }, blockStartsAt: { lt: in48h }, endsAt: { gt: now } }),
    loadBookings({ status: { in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] } }),
  ]);

  const attention: Array<{ booking: BookingWithRelations; finance: BookingFinance; reason: AttentionReason }> = [];
  for (const b of money) {
    const f = financeOf(b);
    if (f.outstandingMinor <= 0) continue;
    let reason: AttentionReason | null = null;
    if (b.status === "COMPLETED") reason = "OVERDUE";
    else if (f.collectedMinor === 0) reason = "NO_DEPOSIT";
    else if (b.startsAt.getTime() < in48h.getTime()) reason = "DUE_SOON";
    if (reason) attention.push({ booking: b, finance: f, reason });
  }
  const order: Record<AttentionReason, number> = { OVERDUE: 0, DUE_SOON: 1, NO_DEPOSIT: 2 };
  attention.sort((a, b) => order[a.reason] - order[b.reason] || a.booking.startsAt.getTime() - b.booking.startsAt.getTime());

  const nextUp = today.find((b) => b.status !== "COMPLETED" && b.endsAt.getTime() > now.getTime()) ?? null;
  const nextLook = nextUp
    ? await db.look.findFirst({
        where: { clientId: nextUp.clientId, approved: true },
        orderBy: [{ lookDate: "desc" }, { version: "desc" }],
        include: { products: { orderBy: { sortOrder: "asc" } } },
      })
    : null;

  const hour = cairoParts(now).hour;
  const period: "morning" | "afternoon" | "evening" = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";

  return { todayKey, today, pending, upcomingMobile, attention, nextUp, nextLook, period, now };
}

export async function getCalendarData(fromKey: string, days: number) {
  const from = cairoToUtc(fromKey, 0);
  const to = cairoToUtc(addDaysToKey(fromKey, days), 0);
  const [bookings, blocks, participants, hours, resources] = await Promise.all([
    db.booking.findMany({
      where: { blockStartsAt: { lt: to }, blockEndsAt: { gt: from }, status: { not: "CANCELLED" } },
      include: { client: true, service: true, travelZone: true, resource: true, bridalEvent: { select: { id: true } } },
      orderBy: { startsAt: "asc" },
    }),
    db.availabilityBlock.findMany({ where: { startsAt: { lt: to }, endsAt: { gt: from } }, orderBy: { startsAt: "asc" } }),
    db.participant.findMany({
      where: { startsAt: { gte: from, lt: to }, event: { booking: { status: { not: "CANCELLED" } } } },
      include: { event: { select: { id: true, title: true, bookingId: true } }, resource: true },
      orderBy: { startsAt: "asc" },
    }),
    db.workingHours.findMany(),
    db.resource.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  return { bookings, blocks, participants, hours, resources };
}

export async function listBookings(filter: { status?: string; q?: string }) {
  const statuses = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
  const q = filter.q?.trim();
  const digits = q?.replace(/\D/g, "") ?? "";
  const bookings = await loadBookings(
    {
      ...(filter.status && statuses.includes(filter.status) ? { status: filter.status as Prisma.BookingWhereInput["status"] } : {}),
      ...(q
        ? {
            OR: [
              { reference: { contains: q, mode: "insensitive" as const } },
              { client: { fullName: { contains: q, mode: "insensitive" as const } } },
              ...(digits.length >= 3 ? [{ client: { phone: { contains: digits.replace(/^0/, "") } } }] : []),
            ] satisfies Prisma.BookingWhereInput[],
          }
        : {}),
    },
    filter.status === "COMPLETED" || filter.status === "CANCELLED" ? "desc" : "asc",
  );
  const counts = await db.booking.groupBy({ by: ["status"], _count: { _all: true } });
  return {
    bookings: bookings.map((b) => ({ booking: b, finance: financeOf(b) })),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Record<string, number>,
  };
}

export async function getBookingDetail(id: string) {
  const booking = await db.booking.findUnique({
    where: { id },
    include: {
      client: true,
      service: true,
      travelZone: true,
      resource: true,
      payments: { orderBy: { receivedAt: "asc" } },
      expenses: { orderBy: { incurredAt: "asc" } },
      events: { orderBy: { createdAt: "desc" } },
      bridalEvent: { include: { participants: true } },
    },
  });
  if (!booking) return null;
  const look = await db.look.findFirst({
    where: { clientId: booking.clientId, approved: true },
    orderBy: [{ lookDate: "desc" }, { version: "desc" }],
    include: { products: { orderBy: { sortOrder: "asc" } } },
  });
  return { booking, finance: financeOf(booking), look };
}

export async function listClients(q?: string) {
  const query = q?.trim();
  const digits = query?.replace(/\D/g, "") ?? "";
  const clients = await db.client.findMany({
    where: query
      ? {
          OR: [
            { fullName: { contains: query, mode: "insensitive" } },
            ...(digits.length >= 3 ? [{ phone: { contains: digits.replace(/^0/, "") } }] : []),
          ],
        }
      : {},
    include: {
      bookings: { select: { id: true, status: true, startsAt: true }, orderBy: { startsAt: "desc" } },
      _count: { select: { looks: true } },
    },
    orderBy: { fullName: "asc" },
  });
  const now = Date.now();
  return clients.map((c) => {
    const completed = c.bookings.filter((b) => b.status === "COMPLETED");
    const upcoming = c.bookings
      .filter((b) => (b.status === "CONFIRMED" || b.status === "PENDING") && b.startsAt.getTime() > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    return {
      client: c,
      visits: completed.length,
      lastVisit: completed[0]?.startsAt ?? null,
      nextBooking: upcoming[0] ?? null,
      looks: c._count.looks,
    };
  });
}

export async function getClientDetail(id: string) {
  const client = await db.client.findUnique({
    where: { id },
    include: {
      bookings: { include: { service: true, payments: true, expenses: true, travelZone: true }, orderBy: { startsAt: "desc" } },
      looks: { include: { products: { orderBy: { sortOrder: "asc" } }, booking: { select: { id: true, reference: true } } }, orderBy: [{ lookDate: "desc" }, { version: "desc" }] },
    },
  });
  if (!client) return null;
  const bookings = client.bookings.map((b) => ({ booking: b, finance: financeOf(b) }));
  const balanceDue = bookings.reduce((acc, b) => acc + (b.booking.status === "CANCELLED" || b.booking.status === "PENDING" ? 0 : b.finance.outstandingMinor), 0);
  return { client, bookings, balanceDue };
}

export type FinancePeriod = "month" | "next30" | "last30" | "all";

export async function getFinanceOverview(period: FinancePeriod, now: Date = new Date()) {
  const todayKey = cairoDateKey(now);
  const p = cairoParts(now);
  const monthKey = `${p.year}-${String(p.month).padStart(2, "0")}-01`;
  const nextMonthKey = p.month === 12 ? `${p.year + 1}-01-01` : `${p.year}-${String(p.month + 1).padStart(2, "0")}-01`;
  const range: { from: Date; to: Date } | null =
    period === "month"
      ? { from: cairoToUtc(monthKey, 0), to: cairoToUtc(nextMonthKey, 0) }
      : period === "next30"
        ? { from: cairoToUtc(todayKey, 0), to: cairoToUtc(addDaysToKey(todayKey, 30), 0) }
        : period === "last30"
          ? { from: cairoToUtc(addDaysToKey(todayKey, -30), 0), to: cairoToUtc(addDaysToKey(todayKey, 1), 0) }
          : null;

  const all = await loadBookings({});
  const inRange = (d: Date) => !range || (d >= range.from && d < range.to);
  const rows = all.map((b) => ({ booking: b, finance: financeOf(b) }));
  const booked = rows.filter((r) => ["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(r.booking.status) && inRange(r.booking.startsAt));

  const payments = await db.payment.findMany({
    where: range ? { receivedAt: { gte: range.from, lt: range.to } } : {},
    include: { booking: { include: { client: true } } },
    orderBy: { receivedAt: "desc" },
  });
  const cashIn = payments.reduce((acc, pmt) => acc + (pmt.kind === "REFUND" ? -pmt.amountMinor : pmt.amountMinor), 0);
  const byMethod = new Map<string, number>();
  for (const pmt of payments) byMethod.set(pmt.method, (byMethod.get(pmt.method) ?? 0) + (pmt.kind === "REFUND" ? -pmt.amountMinor : pmt.amountMinor));

  const bookedValue = booked.reduce((acc, r) => acc + r.finance.agreedMinor, 0);
  const expenses = booked.reduce((acc, r) => acc + r.finance.expensesMinor, 0);
  const balances = rows
    .filter((r) => ["CONFIRMED", "IN_PROGRESS", "COMPLETED"].includes(r.booking.status) && r.finance.outstandingMinor > 0)
    .sort((a, b) => a.booking.startsAt.getTime() - b.booking.startsAt.getTime());
  const outstanding = balances.reduce((acc, r) => acc + r.finance.outstandingMinor, 0);

  return {
    range,
    bookedValue,
    cashIn,
    outstanding,
    expenses,
    contribution: bookedValue - expenses,
    bookedCount: booked.length,
    byMethod: [...byMethod.entries()].sort((a, b) => b[1] - a[1]),
    balances,
    recent: payments.slice(0, 12),
  };
}
