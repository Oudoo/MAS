import { expect, test } from "@playwright/test";
import { dayKey, expectNoHorizontalScroll, signIn, snap, submitPublicRequest } from "./util";

/** AT-11: Arabic RTL layouts and translated core flows (375px). */
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "lang", value: "ar", url: baseURL! }]);
});

test("Arabic public site and booking request are RTL and translated", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("جاهزة في ميعادك");
  await expectNoHorizontalScroll(page);
  await snap(page, "17-arabic-public-home-mobile");

  await submitPublicRequest(page, {
    serviceId: "demo-svc-soiree",
    date: dayKey(14),
    name: "ريم عادل",
    phone: "٠١٢٢٥٥٥٠٤٤٤",
    labels: { readyBy: "ميعاد الجاهزية", times: "اختيار وقت البدء", name: "الاسم بالكامل", phone: "رقم الموبايل", submit: "إرسال طلب الحجز" },
  });
  await expect(page.getByText("الإجمالي التقديري").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "18-arabic-booking-mobile", true);
  await page.getByRole("button", { name: "إرسال طلب الحجز" }).click();
  await expect(page.getByRole("heading", { name: "تم استلام الطلب" })).toBeVisible();
  // References stay left-to-right inside RTL text.
  await expect(page.getByTestId("booking-reference").locator("bdi")).toHaveAttribute("dir", "ltr");
});

test("Arabic workspace addresses Sheko with masculine phrasing", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("يا شيكو");
  await expectNoHorizontalScroll(page);
  await snap(page, "19-arabic-owner-today-mobile");

  await page.goto("/app/bookings/demo-bk-aya");
  await expect(page.getByRole("heading", { name: "تأكيد الحجز" })).toBeVisible();
  await expect(page.getByRole("button", { name: "أكّد", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "ألغِ الحجز" })).toBeVisible();
  await expect(page.getByText("ج.م").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, "20-arabic-booking-record-mobile");

  await page.goto("/app/bridal/demo-ev-mariam");
  await expect(page.getByRole("heading", { name: "الفحوصات" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.goto("/app/assistant");
  await page.getByRole("button", { name: "عربي: موعد وسعر" }).click();
  await page.getByRole("button", { name: "اكتب مسودة الرد" }).click();
  await expect(page.getByTestId("draft-text")).toHaveValue(/حضرتك/);
  await expect(page.getByTestId("draft-text")).toHaveAttribute("dir", "rtl");
  await snap(page, "21-arabic-assistant-mobile");
});
