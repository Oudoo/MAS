import { expect, test } from "@playwright/test";
import { signIn } from "./util";

const NIGHT_PAPER = "rgb(20, 16, 18)"; // --color-paper in night mode
const DAY_PAPER = "rgb(250, 247, 242)";

const paper = (page: import("@playwright/test").Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe("night mode", () => {
  test("the switch applies night mode instantly and the server remembers it", async ({ page }) => {
    await page.goto("/");
    expect(await paper(page)).toBe(DAY_PAPER);
    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await paper(page)).toBe(NIGHT_PAPER);

    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark"); // rendered by the server from the cookie
    expect(await paper(page)).toBe(NIGHT_PAPER);

    await signIn(page);
    expect(await paper(page)).toBe(NIGHT_PAPER);
    await page.getByTestId("theme-toggle").first().click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(await paper(page)).toBe(DAY_PAPER);
  });

  test("without a choice it follows the device preference", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ colorScheme: "dark", baseURL });
    const page = await context.newPage();
    await page.goto("/book");
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
    expect(await paper(page)).toBe(NIGHT_PAPER);
    await context.close();
  });
});
