/**
 * Prepares the end-to-end database: wipes the dedicated *_test database and
 * seeds the demo dataset relative to today. Never runs against other databases.
 */
import "dotenv/config";
import { createPrismaClient } from "../src/server/db";
import { seedDemo, wipeAll } from "../src/server/demo/seed";
import { assertDisposableTestDatabase } from "../tests/test-db-guard";

async function main() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://mas:mas_local_dev@localhost:5432/mas_test";
  assertDisposableTestDatabase(url);
  const db = createPrismaClient(url);
  try {
    await wipeAll(db);
    const summary = await seedDemo(db, { baseline: null, passcode: "sheko-demo" });
    console.log(`E2E database ready (baseline ${summary.baseline}).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
