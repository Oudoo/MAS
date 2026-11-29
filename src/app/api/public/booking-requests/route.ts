import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/server/db";
import { createBookingRequest } from "@/server/domain/bookings";
import { errorResponse } from "@/server/http/errors";

/** Creates a PENDING booking request after re-checking the slot on the server. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const created = await createBookingRequest(db, body, new Date());
    return NextResponse.json(
      { reference: created.reference, token: created.publicToken, status: "PENDING" },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
