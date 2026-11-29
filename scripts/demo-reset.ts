/**
 * `npm run demo:reset -- --yes`
 *
 * LOCAL DEMO ONLY. Deletes every row in the configured database (clients,
 * bookings, payments, looks, drafts, sessions, settings) and re-seeds the
 * synthetic dataset relative to today (or DEMO_BASELINE). Schema and
 * migrations are untouched.
 *
 * Guards: refuses when NODE_ENV=production or when DATABASE_URL does not
 * point at a local host (localhost, 127.0.0.1, ::1 or the compose service
 * "postgres"), and requires the explicit --yes flag.
 */
import "dotenv/config";
import { createPrismaClient, DEFAULT_DATABASE_URL } from "../src/server/db";
import { seedDemo, wipeAll } from "../src/server/demo/seed";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);

async function main() {
  const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const host = new URL(url).hostname;
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to reset: NODE_ENV is production.");
  if (!LOCAL_HOSTS.has(host)) throw new Error(`Refusing to reset a non-local database host (${host}).`);
  if (!process.argv.includes("--yes")) {
    console.log("This wipes ALL data in the local demo database and re-seeds the synthetic dataset.");
    console.log(`Database: ${host}/${new URL(url).pathname.slice(1)}`);
    console.log("Re-run with: npm run demo:reset -- --yes");
    process.exit(2);
  }
  const db = createPrismaClient(url);
  try {
    await wipeAll(db);
    const summary = await seedDemo(db, { baseline: process.env.DEMO_BASELINE || null });
    console.log(`Demo reset complete. Baseline ${summary.baseline} (Africa/Cairo); ${summary.bookings} bookings seeded.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
