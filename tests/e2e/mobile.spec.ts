import { expect, test } from "@playwright/test";
import { dayKey, expectNoHorizontalScroll, signIn, snap, submitPublicRequest } from "./util";

/** AT-10: principal workflows at 390px and 375px. */
test.describe("mobile workflows", () => {
  test("public booking request on a phone", async ({ page }, testInfo) => {
    const narrow = testInfo.project.name === "mobile-375";
    await page.goto("/");
    await expectNoHorizontalScroll(page);
    await snap(page, `13-public-home-${testInfo.project.name}`);

    await submitPublicRequest(page, {
      // 390 px: a bridal request with a ready-by time, which draws the deadline label at the
      // end of the timing strip (it once pushed the page past the screen). 375 px: a soirée.
      serviceId: narrow ? "demo-svc-soiree" : "demo-svc-bridal",
      date: dayKey(narrow ? 13 : 12),
      name: `Mobile Guest ${narrow ? "375" : "390"}`,
      phone: narrow ? "0111 555 0375" : "0111 555 0390",
      ...(narrow ? {} : { readyBy: "17:00", pickRecommended: true }),
      labels: { readyBy: "Ready-by time", times: "Choose a start time", name: "Full name", phone: "Mobile number", submit: "Send booking request" },
    });
    await expectNoHorizontalScroll(page);
    await snap(page, `14-public-booking-${testInfo.project.name}`);
    await page.getByRole("button", { name: "Send booking request" }).click();
    await expect(page.getByRole("heading", { name: "Request received" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("owner agenda, booking panel and a payment on a phone", async ({ page }, testInfo) => {
    await signIn(page);
    const tabs = page.getByRole("navigation", { name: "Workspace" }).last();
    await expect(tabs).toBeVisible();
    await expectNoHorizontalScroll(page);
    await snap(page, `15-owner-today-${testInfo.project.name}`);

    await tabs.getByRole("link", { name: "Calendar" }).click();
    await expect(page).toHaveURL(/\/app\/calendar/);
    // Mobile shows the agenda list, not the desktop grid.
    const agendaItem = page.getByRole("link", { name: /Dina Hassan/ }).first();
    await expect(agendaItem).toBeVisible();
    await agendaItem.click();
    await expect(page.getByRole("heading", { name: "Dina Hassan", level: 2 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Record the outstanding EGP 500 for Farida (completed with a balance).
    await page.goto("/app/bookings/demo-bk-farida");
    const outstanding = page.getByTestId("fin-outstanding");
    if ((await outstanding.innerText()).includes("EGP 500")) {
      await page.getByRole("button", { name: "Record payment" }).tap();
      await page.getByRole("button", { name: "Record", exact: true }).tap();
      await expect(page.getByText("Payment recorded.")).toBeVisible();
    }
    await expect(outstanding).toContainText("EGP 0");
    await expectNoHorizontalScroll(page);

    await page.goto("/app/bridal/demo-ev-mariam");
    await expect(page.getByRole("heading", { name: "Participants" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await snap(page, `16-bridal-mobile-${testInfo.project.name}`);

    for (const path of ["/app/bookings", "/app/clients/demo-cl-salma", "/app/finances", "/app/assistant", "/app/settings"]) {
      await page.goto(path);
      await expectNoHorizontalScroll(page);
    }
  });
});
