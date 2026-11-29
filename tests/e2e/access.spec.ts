import { expect, test } from "@playwright/test";
import { PASSCODE, dayKey, signIn } from "./util";

test.describe("AT-09 access boundaries", () => {
  test("workspace pages and owner APIs require the owner session", async ({ page, request }) => {
    await page.goto("/app/clients/demo-cl-salma");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fclients%2Fdemo-cl-salma/);

    const api = await request.get("/api/owner/bookings");
    expect(api.status()).toBe(401);

    const forged = await request.get("/api/owner/bookings", { headers: { cookie: "mas_session=forged" } });
    expect(forged.status()).toBe(401);

    await page.goto("/login");
    await page.locator("#passcode").fill("wrong-passcode");
    await page.locator("form:has(#passcode) button[type=submit]").click();
    await expect(page.getByRole("alert").first()).toContainText("not correct");
  });

  test("the owner sees records after signing in and loses access after signing out", async ({ page }) => {
    await signIn(page);
    const res = await page.request.get("/api/owner/bookings");
    expect(res.status()).toBe(200);
    expect((await res.json()).bookings.length).toBeGreaterThan(10);

    await page.goto("/app/clients/demo-cl-salma");
    await expect(page.getByText("Likes to check the look in daylight")).toBeVisible();

    await page.getByRole("button", { name: "Sign out" }).first().click();
    await expect(page).toHaveURL("/");
    await page.goto("/app/today");
    await expect(page).toHaveURL(/\/login/);
    expect(PASSCODE.length).toBeGreaterThan(0);
  });

  test("public endpoints expose only bookable times, never client details", async ({ request, page }) => {
    const res = await request.get(`/api/public/availability?serviceId=demo-svc-soiree&date=${dayKey(4)}&location=STUDIO`);
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).not.toMatch(/Mariam|Nada|SMA-|phone/i);
    expect(JSON.parse(body).slots.length).toBeGreaterThan(0);

    const bad = await request.post("/api/public/booking-requests", { data: { serviceId: "demo-svc-soiree" } });
    expect(bad.status()).toBe(422);

    await page.goto("/booking/confirmation?ref=SMA-1012&t=guess");
    await expect(page.getByText("This confirmation link is not valid.")).toBeVisible();
    await expect(page.getByText("Mariam")).toHaveCount(0);
  });
});
