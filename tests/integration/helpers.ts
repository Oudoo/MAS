import { createPrismaClient } from "@/server/db";
import { seedDemo, wipeAll } from "@/server/demo/seed";
import { addDaysToKey, cairoDateKey, cairoToUtc } from "@/lib/time";
import { assertDisposableTestDatabase } from "../test-db-guard";

assertDisposableTestDatabase(process.env.DATABASE_URL!);

export const db = createPrismaClient(process.env.DATABASE_URL);

/** Baseline = today in Cairo, so seeded data sits around "now" as in the live demo. */
export const B = cairoDateKey(new Date());
export const day = (offset: number) => addDaysToKey(B, offset);
export const at = (offset: number, h: number, m = 0) => cairoToUtc(day(offset), h * 60 + m);

export async function freshDemo() {
  await wipeAll(db);
  await seedDemo(db, { baseline: B, passcode: "test-passcode" });
}

export const ACTOR = "owner:Test";
