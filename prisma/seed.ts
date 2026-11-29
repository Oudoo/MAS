/**
 * `npm run db:seed` — idempotent demo seed. Safe to run repeatedly: fixture
 * records are refreshed to their canonical values (relative to the baseline),
 * records created during a demo are kept.
 */
import "dotenv/config";
import { createPrismaClient } from "../src/server/db";
import { seedDemo } from "../src/server/demo/seed";

async function main() {
  const db = createPrismaClient();
  try {
    const summary = await seedDemo(db, { baseline: process.env.DEMO_BASELINE || null });
    console.log(
      `Seeded demo data relative to baseline ${summary.baseline} (Africa/Cairo): ` +
        `${summary.clients} clients, ${summary.bookings} bookings, ${summary.payments} ledger entries.`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error instanceof Error ? error.message : error);
  if (String(error).includes("Booking_no_overlap_per_resource")) {
    console.error("A booking created during a demo overlaps a fixture. Run `npm run demo:reset -- --yes` to start clean.");
  }
  process.exit(1);
});
