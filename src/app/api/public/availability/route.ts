import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { cairoToUtc, isValidDateKey, parseHhmm } from "@/lib/time";
import { db } from "@/server/db";
import { computeAvailability } from "@/server/domain/availability";
import { errorResponse } from "@/server/http/errors";

const querySchema = z.object({
  serviceId: z.string().min(1),
  date: z.string().refine(isValidDateKey, "Invalid date"),
  location: z.enum(["STUDIO", "MOBILE"]),
  zoneId: z.string().min(1).optional(),
  partySize: z.coerce.number().int().min(1).max(20).default(1),
  readyBy: z.string().refine((v) => parseHhmm(v) !== null, "Use HH:MM").optional(),
});

/** Public availability: only bookable start times — never who or what occupies the calendar. */
export async function GET(request: NextRequest) {
  try {
    const q = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    const result = await computeAvailability(db, {
      serviceId: q.serviceId,
      dateKey: q.date,
      locationType: q.location,
      zoneId: q.zoneId ?? null,
      partySize: q.partySize,
      readyBy: q.readyBy ? cairoToUtc(q.date, parseHhmm(q.readyBy)!) : null,
      audience: "public",
      now: new Date(),
    });
    return NextResponse.json(
      {
        date: result.dateKey,
        dayStatus: result.dayStatus,
        slots: result.slots
          .filter((s) => s.available)
          .map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), recommended: s.recommended })),
        timing: result.timing,
        quote: result.quote,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
