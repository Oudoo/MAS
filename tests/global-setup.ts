import { execSync } from "node:child_process";
import "dotenv/config";
import { assertDisposableTestDatabase } from "./test-db-guard";

/** Applies migrations (non-destructively) to the dedicated test database once per run. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://mas:mas_local_dev@localhost:5432/mas_test";
  assertDisposableTestDatabase(url);
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
