import { execSync } from "node:child_process";

export default function globalSetup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://mas:mas_local_dev@localhost:5432/mas_test";
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
  execSync("npx tsx scripts/e2e-prepare.ts", { stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL: url } });
}
