import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/server/db";
import { requireOwner } from "@/server/auth/session";
import { errorResponse } from "@/server/http/errors";

const STATUSES = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;

/** Owner-only JSON listing (used for integrations and the access-boundary tests). */
export async function GET(request: NextRequest) {
  try {
    await requireOwner();
    const status = request.nextUrl.searchParams.get("status");
    const bookings = await db.booking.findMany({
      where: STATUSES.includes(status as (typeof STATUSES)[number]) ? { status: status as (typeof STATUSES)[number] } : {},
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        reference: true,
        status: true,
        startsAt: true,
        endsAt: true,
        locationType: true,
        client: { select: { fullName: true, phone: true } },
        service: { select: { nameEn: true } },
      },
    });
    return NextResponse.json({ bookings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
