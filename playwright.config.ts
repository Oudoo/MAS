import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://mas:mas_local_dev@localhost:5432/mas_test";

/**
 * End-to-end suite. Builds the app and serves it against the dedicated
 * *_test database, which globalSetup migrates, wipes and re-seeds.
 * Set CAPTURE_SCREENSHOTS=1 to also write review screenshots to docs/screenshots.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    screenshot: "only-on-failure",
    permissions: ["clipboard-read", "clipboard-write"],
  },
  projects: [
    {
      name: "desktop-1440",
      testMatch: /(walkthrough|access|theme)\.spec\.ts/,
      use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
    },
    {
      name: "mobile-390",
      testMatch: /mobile\.spec\.ts/,
      use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
    {
      name: "mobile-375",
      testMatch: /mobile\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    },
    {
      name: "arabic-375",
      testMatch: /arabic\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG" },
    },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    env: { DATABASE_URL: TEST_DB, DEMO_OWNER_PASSCODE: "sheko-demo", NODE_ENV: "production" },
  },
});
