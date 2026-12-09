import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { addDaysToKey, cairoDateKey } from "../../src/lib/time";

export const PASSCODE = "sheko-demo";
export const today = () => cairoDateKey(new Date());
export const dayKey = (offset: number) => addDaysToKey(today(), offset);

export async function signIn(page: Page) {
  await page.goto("/login");
  await page.locator("#passcode").fill(PASSCODE);
  await Promise.all([page.waitForURL(/\/app\//), page.locator("form:has(#passcode) button[type=submit]").click()]);
}

/** Writes a review screenshot to docs/screenshots when CAPTURE_SCREENSHOTS=1. */
export async function snap(page: Page, name: string, fullPage = false) {
  if (process.env.CAPTURE_SCREENSHOTS !== "1") return;
  mkdirSync("docs/screenshots", { recursive: true });
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage });
}

export async function expectNoHorizontalScroll(page: Page) {
  // Compare with the device width, not window.innerWidth: under mobile emulation
  // the layout viewport widens to fit overflowing content, hiding the overflow.
  const deviceWidth = page.viewportSize()!.width;
  const contentWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(contentWidth - deviceWidth).toBeLessThanOrEqual(1);
}

/** Fills the public booking form for a preselected service/date and submits it. */
export async function submitPublicRequest(
  page: Page,
  opts: { serviceId: string; date: string; name: string; phone: string; readyBy?: string; labels: { readyBy: string; times: string; name: string; phone: string; submit: string }; pickRecommended?: boolean },
) {
  await page.goto(`/book?service=${opts.serviceId}&date=${opts.date}&location=STUDIO`);
  if (opts.readyBy) await page.getByLabel(opts.labels.readyBy).fill(opts.readyBy);
  const times = page.getByRole("radiogroup", { name: opts.labels.times });
  await expect(times.getByRole("radio").first()).toBeVisible();
  const choice = opts.pickRecommended ? times.getByRole("radio").filter({ hasText: "★" }).first() : times.getByRole("radio").first();
  await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", "true");
  await page.getByLabel(opts.labels.name).fill(opts.name);
  await page.getByLabel(opts.labels.phone).fill(opts.phone);
  return times;
}
