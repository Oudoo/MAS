import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isValidDateKey } from "@/lib/time";
import { db } from "@/server/db";
import { summarizeRange } from "@/server/domain/availability";
import { errorResponse } from "@/server/http/errors";

const querySchema = z.object({
  serviceId: z.string().min(1),
  from: z.string().refine(isValidDateKey, "Invalid date"),
  days: z.coerce.number().int().min(1).max(42).default(21),
  location: z.enum(["STUDIO", "MOBILE"]),
  zoneId: z.string().min(1).optional(),
  partySize: z.coerce.number().int().min(1).max(20).default(1),
});

export async function GET(request: NextRequest) {
  try {
    const q = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const days = await summarizeRange(db, {
      serviceId: q.serviceId,
      fromKey: q.from,
      days: q.days,
      locationType: q.location,
      zoneId: q.zoneId ?? null,
      partySize: q.partySize,
      audience: "public",
      now: new Date(),
    });
    return NextResponse.json({ days }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
