/**
 * Captures the screenshots used in the client brochure (docs/brochure).
 *
 * Run against a production build serving a seeded *_test database:
 *   DATABASE_URL=…/mas_brochure_test npx next start -p 3200
 *   BROCHURE_BASE_URL=http://localhost:3200 npx tsx scripts/brochure/capture.ts
 *
 * Language and day/night mode are set through the app's own cookies. Only the
 * in-app demonstration markers are hidden (the brochure states once that all
 * data is sample data). Element positions are saved as anchors so the brochure
 * can place numbered callouts precisely.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { addDaysToKey, cairoDateKey } from "../../src/lib/time";

const BASE = process.env.BROCHURE_BASE_URL ?? "http://localhost:3200";
const OUT = "docs/brochure/build/shots";
const PASSCODE = process.env.DEMO_OWNER_PASSCODE ?? "sheko-demo";
const day = (offset: number) => addDaysToKey(cairoDateKey(new Date()), offset);

const CAPTURE_CSS = `
  [data-demo-marker] { display: none !important; }
  *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
  ::-webkit-scrollbar { display: none; }
  html { scrollbar-width: none; }
  /* Frosted bars blur whatever scrolls beneath them, which reads as a smudge in a still image. */
  header.backdrop-blur, nav.backdrop-blur { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
  header.backdrop-blur { background-color: var(--color-paper) !important; }
  nav.backdrop-blur { background-color: var(--color-card) !important; }
`;

type Lang = "en" | "ar";
type Theme = "light" | "dark";
type Device = "desktop" | "phone";
/** Element centre and size, in percent of the screenshot. */
type Anchor = { x: number; y: number; w: number; h: number };
const anchors: Record<string, { width: number; height: number; points: Record<string, Anchor> }> = {};

async function makeContext(browser: Browser, lang: Lang, theme: Theme, device: Device): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL: BASE,
    colorScheme: theme,
    ...(device === "desktop"
      ? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }
      : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }),
  });
  await context.addCookies([
    { name: "lang", value: lang, url: BASE },
    { name: "theme", value: theme, url: BASE },
  ]);
  await context.addInitScript((css: string) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.appendChild(style);
    });
  }, CAPTURE_CSS);
  return context;
}

async function signIn(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator("#passcode").fill(PASSCODE);
  await Promise.all([page.waitForURL(/\/app\//), page.locator("form:has(#passcode) button[type=submit]").click()]);
  return page;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

/** Viewport screenshot (what the device shows), with anchors relative to the viewport. */
async function shotViewport(page: Page, name: string, points: Record<string, Locator> = {}) {
  await settle(page);
  const vp = page.viewportSize()!;
  const record: Record<string, Anchor> = {};
  for (const [key, locator] of Object.entries(points)) {
    const box = await locator.first().boundingBox();
    if (!box) continue;
    record[key] = {
      x: round(((box.x + box.width / 2) / vp.width) * 100),
      y: round(((box.y + box.height / 2) / vp.height) * 100),
      w: round((box.width / vp.width) * 100),
      h: round((box.height / vp.height) * 100),
    };
  }
  await page.screenshot({ path: `${OUT}/${name}.png` });
  anchors[name] = { width: vp.width, height: vp.height, points: record };
  console.log(`  ✓ ${name}`);
}

/** Region screenshot around one or more elements (document coordinates), with anchors relative to the region. */
async function shotRegion(page: Page, name: string, regionOf: Locator[], points: Record<string, Locator> = {}, pad = 18, maxHeight?: number) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  const boxes = await Promise.all(regionOf.map(async (l) => (await l.first().boundingBox())!));
  const left = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const top = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  let bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  if (maxHeight && bottom - top > maxHeight) bottom = top + maxHeight;
  const clip = { x: left, y: top, width: right - left, height: bottom - top };
  const record: Record<string, Anchor> = {};
  for (const [key, locator] of Object.entries(points)) {
    const box = await locator.first().boundingBox();
    if (!box) continue;
    record[key] = {
      x: round(((box.x + box.width / 2 - clip.x) / clip.width) * 100),
      y: round(((box.y + box.height / 2 - clip.y) / clip.height) * 100),
      w: round((box.width / clip.width) * 100),
      h: round((box.height / clip.height) * 100),
    };
  }
  await page.screenshot({ path: `${OUT}/${name}.png`, clip, fullPage: true });
  anchors[name] = { width: Math.round(clip.width), height: Math.round(clip.height), points: record };
  console.log(`  ✓ ${name}`);
}

async function scrollTo(page: Page, locator: Locator, offset = 0) {
  await locator.first().evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - off), offset);
}

/** Scrolls an element to just below the phone's sticky header. */
async function scrollBelowHeader(page: Page, locator: Locator, gap = 12) {
  const header = await page.locator("header.sticky").first().boundingBox();
  await scrollTo(page, locator, (header?.height ?? 0) + gap);
}

const round = (n: number) => Math.round(n * 10) / 10;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    // ── English · day · desktop
    {
      const ctx = await makeContext(browser, "en", "light", "desktop");
      const page = await ctx.newPage();
      await page.goto("/");
      await settle(page);
      const services = await page.locator("#services").boundingBox();
      await shotRegion(page, "home-en-light-desktop", [page.locator("header"), page.locator("main section").first()], {
        openings: page.locator("aside[aria-labelledby=openings-title]"),
      }, 0, (services?.y ?? 760) - 24);

      const owner = await signIn(ctx);
      await owner.goto("/app/bridal/demo-ev-mariam");
      await shotRegion(owner, "bridal-en-light-desktop", [owner.getByTestId("bridal-checks"), owner.locator("section[aria-labelledby=timeline-title]")], {
        issue: owner.getByTestId("bridal-checks").locator("li").first(),
        fix: owner.getByRole("button", { name: "Apply suggestion" }),
        deadline: owner.locator("section[aria-labelledby=timeline-title]").getByText(/Ready-by/).first(),
        clash: owner.locator('div[title^="Yasmin"]'),
      });

      await owner.goto("/app/clients/demo-cl-salma");
      const card = owner.getByTestId("look-card").first();
      await shotRegion(owner, "look-en-light-detail", [card], {
        lip: card.getByTestId("lip-shade"),
        products: card.locator("table"),
        adjust: card.getByText("Requested adjustments"),
      }, 0, 1000);

      await owner.goto("/app/assistant");
      await owner.getByRole("button", { name: "Party of four" }).click();
      await owner.getByRole("button", { name: "Draft reply" }).click();
      await owner.getByTestId("draft-text").waitFor();
      await shotViewport(owner, "assistant-en-light-desktop", {
        draft: owner.getByTestId("draft-text"),
        sources: owner.getByTestId("sources"),
        simulated: owner.getByTestId("simulated-badge"),
      });

      await owner.goto("/app/today");
      await shotViewport(owner, "today-en-light-desktop");
      await ctx.close();
    }

    // ── English · night · desktop
    {
      const ctx = await makeContext(browser, "en", "dark", "desktop");
      const owner = await signIn(ctx);
      await owner.goto(`/app/calendar?view=day&date=${day(4)}&booking=demo-bk-mariam`);
      await shotViewport(owner, "calendar-en-dark-desktop", {
        travel: owner.locator('a[aria-label*="Mariam Fathy"]').first(),
        pending: owner.locator('a[aria-label*="Nada Waleed"]').first(),
        assistant: owner.getByRole("link", { name: /Hoda Fathy/ }).first(),
        panel: owner.locator("aside figure").first(),
      });
      await owner.goto("/app/finances");
      await shotViewport(owner, "finances-en-dark-desktop", {
        outstanding: owner.getByTestId("overview-outstanding"),
        contribution: owner.getByTestId("overview-contribution"),
      });
      await ctx.close();
    }

    // ── Arabic · day · desktop (detail crops)
    {
      const ctx = await makeContext(browser, "ar", "light", "desktop");
      const owner = await signIn(ctx);
      await owner.goto("/app/bookings/demo-bk-nada");
      await shotRegion(owner, "conflict-ar-light-detail", [owner.getByTestId("slot-check"), owner.getByTestId("conflict-panel")], {
        conflict: owner.getByTestId("conflict-panel").locator("li").first(),
        alternatives: owner.getByTestId("alternative-slot").first(),
      });
      await owner.goto("/app/bookings/demo-bk-hana-wedding");
      await shotRegion(owner, "money-ar-light-detail", [owner.locator("#money-title"), owner.getByTestId("finance-summary")], {
        collected: owner.getByTestId("fin-collected"),
        outstanding: owner.getByTestId("fin-outstanding"),
        contribution: owner.getByTestId("fin-contribution"),
      });
      await ctx.close();
    }

    // ── Arabic · day · phone
    {
      const ctx = await makeContext(browser, "ar", "light", "phone");
      const page = await ctx.newPage();
      await page.goto(`/book?service=demo-svc-bridal&date=${day(10)}&location=STUDIO`);
      await page.locator("#readyBy").fill("17:00");
      const times = page.getByRole("radiogroup", { name: "اختيار وقت البدء" });
      await times.getByRole("radio").first().waitFor();
      await times.getByRole("radio").filter({ hasText: "★" }).first().click();
      await page.locator("#name").fill("ريم عادل");
      await page.locator("#phone").fill("0122 555 0444");
      await scrollTo(page, page.locator("#step-3"), 12);
      await shotViewport(page, "book-ar-light-phone", {
        best: times.getByRole("radio").filter({ hasText: "★" }).first(),
      });
      // The review sits at the end of the page on a phone, so it is captured as a card.
      const review = page.locator("aside[aria-labelledby=review-title]");
      await shotRegion(page, "review-ar-light-card", [review], {
        strip: review.locator("figure").first(),
        total: review.locator("figure ~ div").first(),
      }, 10);
      const owner = await signIn(ctx);
      await owner.goto("/app/calendar");
      await shotViewport(owner, "agenda-ar-light-phone");
      await owner.goto("/app/today");
      await shotViewport(owner, "today-ar-light-phone");
      await ctx.close();
    }

    // ── Arabic · night · phone
    {
      const ctx = await makeContext(browser, "ar", "dark", "phone");
      const owner = await signIn(ctx);
      await owner.goto("/app/today");
      await shotViewport(owner, "today-ar-dark-phone");
      await owner.goto("/app/bridal/demo-ev-mariam");
      // Open on the event: date and party size, title, venue, ready-by and the checks.
      await scrollBelowHeader(owner, owner.locator("h1"), 40);
      await shotViewport(owner, "bridal-ar-dark-phone");
      await owner.goto("/app/clients/demo-cl-salma");
      await scrollBelowHeader(owner, owner.getByTestId("look-card").first(), 0);
      await shotViewport(owner, "client-ar-dark-phone");
      await owner.goto("/app/assistant");
      await owner.getByRole("button", { name: "عربي: موعد وسعر" }).click();
      await owner.getByRole("button", { name: "اكتب مسودة الرد" }).click();
      await owner.getByTestId("draft-text").waitFor();
      await scrollBelowHeader(owner, owner.locator("#draft-title"), 12);
      await shotViewport(owner, "assistant-ar-dark-phone");
      await ctx.close();
    }

    // ── English · day and night · phone
    {
      const ctx = await makeContext(browser, "en", "light", "phone");
      const owner = await signIn(ctx);
      await owner.goto("/app/today");
      await shotViewport(owner, "today-en-light-phone");
      await ctx.close();
    }
    {
      const ctx = await makeContext(browser, "en", "dark", "phone");
      const page = await ctx.newPage();
      await page.goto("/");
      await shotViewport(page, "home-en-dark-phone");
      const owner = await signIn(ctx);
      await owner.goto("/app/today");
      await shotViewport(owner, "today-en-dark-phone");
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  writeFileSync(`${OUT}/anchors.json`, JSON.stringify(anchors, null, 2));
  console.log(`Saved ${Object.keys(anchors).length} screenshots to ${OUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
