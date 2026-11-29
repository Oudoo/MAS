import { expect, test } from "@playwright/test";
import { dayKey, signIn, snap, submitPublicRequest } from "./util";

/**
 * The client demo walkthrough (scenes 1–6) plus conflict, reschedule and
 * cancellation checks, run as one serial story on a 1440px desktop.
 */
test.describe.configure({ mode: "serial" });

let reference = "";
const BRIDE = "Laila Demo-Bride";

test("Scene 1 — a customer requests a bridal booking (BK-01, AT-01)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ready on time");
  await expect(page.getByText("Next openings")).toBeVisible();
  await snap(page, "01-public-home-desktop");

  await submitPublicRequest(page, {
    serviceId: "demo-svc-bridal",
    date: dayKey(10),
    readyBy: "17:00",
    name: BRIDE,
    phone: "0100 555 0177",
    pickRecommended: true,
    labels: { readyBy: "Ready-by time", times: "Choose a start time", name: "Full name", phone: "Mobile number", submit: "Send booking request" },
  });
  await expect(page.getByText("Estimated total").first()).toBeVisible();
  await snap(page, "02-public-booking-desktop", true);
  await page.getByRole("button", { name: "Send booking request" }).click();

  await expect(page).toHaveURL(/\/booking\/confirmation\?ref=SMA-/);
  await expect(page.getByRole("heading", { name: "Request received" })).toBeVisible();
  reference = (await page.getByTestId("booking-reference").innerText()).trim();
  expect(reference).toMatch(/^SMA-\d+$/);
  await snap(page, "03-public-confirmation-desktop");
});

test("Scene 2 — Sheko reviews the request, records a deposit and confirms (BK-02/03, AT-01)", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Sheko/ })).toBeVisible();
  await snap(page, "04-owner-today-desktop");

  await page.goto("/app/bookings?status=PENDING");
  await page.reload(); // persisted, not client state
  const row = page.getByRole("link", { name: new RegExp(BRIDE) });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByRole("heading", { name: BRIDE })).toBeVisible();
  await expect(page.getByTestId("slot-check")).toContainText("free");

  await expect(page.getByLabel("Agreed price (EGP)")).toHaveValue("8000");
  await expect(page.getByLabel("Deposit (EGP)")).toHaveValue("2000");
  await page.getByLabel(/Payment reference/).fill("IP-DEMO-7781");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Booking confirmed.")).toBeVisible();
  await expect(page.locator("main").getByText("Confirmed", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("fin-collected")).toContainText("EGP 2,000");
  await expect(page.getByTestId("fin-outstanding")).toContainText("EGP 6,000");

  await page.goto(`/app/calendar?view=day&date=${dayKey(10)}`);
  const block = page.getByRole("link", { name: new RegExp(BRIDE) });
  await expect(block).toBeVisible();
  await block.click();
  await expect(page.getByRole("heading", { name: BRIDE, level: 2 })).toBeVisible();
  await expect(page).toHaveURL(/booking=/);
  await snap(page, "05-owner-calendar-day-desktop");
});

test("Scene 3 — the bridal run-of-show clash is found and resolved (BR-01, AT-06)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/bridal/demo-ev-mariam");
  await expect(page.getByTestId("conflict-count")).toHaveText("1 conflict");
  await expect(page.getByTestId("bridal-checks")).toContainText("overlap on Sheko");
  await snap(page, "06-bridal-timeline-conflict-desktop");

  await page.getByRole("button", { name: "Apply suggestion" }).click();
  await expect(page.getByTestId("conflict-count")).toHaveText("No conflicts");
  await page.getByTestId("save-schedule").click();
  await expect(page.getByText("Schedule saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("conflict-count")).toHaveText("No conflicts");
  await expect(page.getByRole("combobox", { name: /Artist — Yasmin/ })).toHaveValue("demo-res-nour");
  await snap(page, "07-bridal-timeline-resolved-desktop");
});

test("Scene 4 — a returning client's previous look is retrieved and edited (CL-01, AT-05)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/clients");
  await page.getByLabel("Search").fill("Salma");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: /Salma Adel/ }).click();
  await expect(page.getByRole("heading", { name: "Salma Adel" })).toBeVisible();
  const latest = page.getByTestId("look-card").first();
  await expect(latest.getByTestId("lip-shade")).toContainText("Mauve Dusk 12");
  await expect(latest).toContainText("240 W");
  await expect(latest).toContainText("Softer brow");
  await snap(page, "08-client-profile-look-desktop");

  await latest.getByRole("button", { name: "Edit look" }).click();
  await latest.getByLabel("Lip shade").fill("Mauve Dusk 14 (a touch deeper)");
  await latest.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("look-card").first().getByTestId("lip-shade")).toContainText("Mauve Dusk 14");
  await page.reload();
  await expect(page.getByTestId("look-card").first().getByTestId("lip-shade")).toContainText("Mauve Dusk 14");
});

test("Scene 5 — balance, contribution and a further payment (FIN-01, AT-07)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/bookings/demo-bk-hana-wedding");
  await expect(page.getByTestId("fin-outstanding")).toContainText("EGP 6,000");
  await expect(page.getByTestId("fin-expenses")).toContainText("EGP 1,200");
  await expect(page.getByTestId("fin-contribution")).toContainText("EGP 6,800");
  await snap(page, "09-finance-booking-summary-desktop");

  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByLabel("Amount (EGP)").fill("10000");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByText("The amount is more than the outstanding balance.")).toBeVisible();
  await expect(page.getByTestId("fin-outstanding")).toContainText("EGP 6,000");

  await page.getByLabel("Amount (EGP)").fill("3000");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(page.getByText("Payment recorded.")).toBeVisible();
  await expect(page.getByTestId("fin-outstanding")).toContainText("EGP 3,000");
  await expect(page.getByTestId("fin-collected")).toContainText("EGP 5,000");
  await expect(page.getByTestId("ledger")).toContainText("Payment");

  await page.goto("/app/finances");
  await expect(page.getByTestId("overview-outstanding")).toBeVisible();
  await snap(page, "10-finances-overview-desktop");
});

test("Scene 6 — an AI-assisted reply grounded in configured information (AI-01, AT-08)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/assistant");
  await expect(page.getByTestId("simulated-badge")).toHaveText("Simulated AI");
  await page.getByRole("button", { name: "Party of four" }).click();
  await page.getByRole("button", { name: "Draft reply" }).click();
  const draft = page.getByTestId("draft-text");
  await expect(draft).toHaveValue(/EGP 8,000 \+ 3 × EGP 1,200 = EGP 11,600/);
  await expect(page.getByTestId("sources")).toContainText("Services › Bridal makeup");
  await expect(page.getByTestId("sources")).toContainText("Calendar");
  await snap(page, "11-ai-response-composer-desktop");

  await draft.fill(`${await draft.inputValue()}\n\nP.S. Happy to send photos of the studio.`);
  await page.getByTestId("copy-reply").click();
  await expect(page.getByText("Copied to the clipboard and saved to history.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("P.S. Happy to send photos");
  await expect(page.locator("main").getByText(/Copied · Edited/)).toBeVisible();

  await page.getByRole("textbox", { name: "Customer message" }).fill("Do you also do hair styling for the wedding?");
  await page.getByRole("button", { name: "Draft reply" }).click();
  await expect(page.getByTestId("guardrails")).toContainText("not in the configured catalogue");
  await expect(page.getByTestId("draft-text")).not.toHaveValue(/hair styling is EGP/i);
});

test("Conflicting confirmation shows alternatives and creates nothing (AT-03)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/bookings/demo-bk-nada");
  await expect(page.getByTestId("conflict-panel")).toContainText("SMA-1012");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("That time is not free on the calendar.")).toBeVisible();
  await expect(page.getByTestId("fin-collected")).toContainText("EGP 0");
  await snap(page, "12-conflict-alternatives-desktop");

  await page.getByTestId("alternative-slot").first().click();
  await expect(page.getByText("Booking moved.")).toBeVisible();
  await expect(page.getByTestId("slot-check")).toContainText("free");
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Booking confirmed.")).toBeVisible();
});

test("Reschedule updates the calendar; cancellation releases the time (AT-04)", async ({ page }) => {
  await signIn(page);
  await page.goto("/app/bookings/demo-bk-yara");
  await page.getByRole("button", { name: "Reschedule" }).click();
  await page.getByLabel("New date").fill(dayKey(9));
  const options = page.getByRole("radiogroup", { name: "Choose a start time" });
  await options.getByRole("radio", { name: /^2:00\s?pm$/i }).click();
  await page.getByRole("button", { name: "Move booking" }).click();
  await expect(page.getByText("Booking moved.")).toBeVisible();

  await page.goto(`/app/calendar?view=day&date=${dayKey(9)}`);
  await expect(page.getByRole("link", { name: /Yara Gamal/ })).toBeVisible();

  await page.goto("/app/bookings/demo-bk-yara");
  await page.getByRole("button", { name: "Cancel booking" }).click();
  await page.getByLabel("Reason").fill("Client moved abroad");
  await page.getByRole("button", { name: "Cancel booking" }).last().click();
  await expect(page.getByText("This booking is closed.")).toBeVisible();
  await expect(page.getByTestId("ledger")).toContainText("Deposit");

  await page.goto(`/app/calendar?view=day&date=${dayKey(9)}`);
  await expect(page.getByRole("link", { name: /Yara Gamal/ })).toHaveCount(0);
});
