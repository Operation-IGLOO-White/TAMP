import { expect, test, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";

const database = process.env["TEST_DATABASE_URL"] ?? "";
const backend = process.env["TAMP_BACKEND_DIR"] ?? path.resolve(process.cwd(), "../../tamp_backend");
function fixture(mode = "seed") {
  if (!database.split("/").at(-1)?.split("?")[0]?.toLowerCase().includes("test")) throw new Error("An isolated TEST_DATABASE_URL is required");
  execFileSync(path.join(backend, ".venv/bin/python"), [path.resolve("scripts/seed-return-load-e2e.py"), mode], {
    cwd: backend, env: { ...process.env, PYTHONPATH: backend, DATABASE_URL: database, RETURN_LOAD_ROAD_ROUTING_ENABLED: "false" }, stdio: "pipe",
  });
}
const captureDirectory = process.env["TAMP_CAPTURE_DIR"];
async function capture(page: Page, name: string, description: string) {
  if (!captureDirectory) return;
  if (test.info().title.includes("delay alerts") && Number(name.slice(0, 2)) < 18) return;
  await page.bringToFront();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
  // Dismiss transient inbox toasts through their normal close action so evidence is unobstructed.
  const closeToasts = page.locator('[data-sonner-toast]:not([data-removed="true"]) button[data-close-button]');
  for (let index = 0; index < 8 && await closeToasts.count() && await page.locator("dialog[open]").count() === 0; index++) {
    const close = closeToasts.first();
    if (await close.isVisible()) await close.click(); else break;
  }
  await page.waitForTimeout(350);
  await fs.mkdir(captureDirectory, { recursive: true });
  const filename = `${name}.png`;
  await page.screenshot({ path: path.join(captureDirectory, filename), fullPage: true });
  await fs.appendFile(path.join(captureDirectory, "manifest.jsonl"), JSON.stringify({ filename, description, url: page.url(), at: new Date().toISOString() }) + "\n");
}
async function login(browser: Browser, role: "carrier" | "owner" | "driver" | "other") {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, geolocation: { latitude: -25.7479, longitude: 28.2293 }, permissions: ["geolocation"] });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByPlaceholder("Enter your email address").fill(`${role}@example.com`);
  await page.getByPlaceholder("Enter your password").fill("Testing-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  return { page, context };
}
async function reservations(page: Page, role: "owner" | "carrier") {
  await page.goto(role === "owner" ? "/owner/offers#return-reservations" : "/transporter/engagements#return-reservations");
  return role === "owner" ? page.locator("article[data-reservation-id]").first() : page.locator("#return-reservations");
}
async function propose(page: Page) {
  await page.goto("/transporter/engagements#return-reservations");
  const card = page.locator("article").filter({ has: page.getByText("Next load · LD-return", { exact: true }) });
  await expect(card).toBeVisible();
  await capture(page, "01-transporter-recommendation", "Transporter reviews the recommended next load near the current final delivery.");
  await card.getByRole("button", { name: "Review return-load request" }).click();
  await card.getByRole("checkbox").check();
  await capture(page, "02-transporter-review-consent", "Transporter reviews estimated travel, timing and rate and explicitly agrees before requesting.");
  await card.getByRole("button", { name: "Send request to freight owner" }).click();
  await expect(page.getByText("Return-load request sent", { exact: true })).toBeVisible();
  await capture(page, "03-request-sent", "The future request is sent; the current trip is unchanged.");
}
async function approve(page: Page) {
  const panel = await reservations(page, "owner");
  await expect(page.getByRole("tab", { name: "Return loads", exact: true })).toHaveCount(0);
  const priority = page.getByRole("button", { name: /Transporter requests.*Needs your review/ });
  await expect(priority).toHaveAttribute("aria-expanded", "true");
  await priority.click();
  await expect(panel).toBeHidden();
  await priority.click();
  await expect(panel.getByRole("img")).toBeVisible();
  await panel.getByRole("button", { name: "Review route & terms" }).click();
  await panel.getByRole("checkbox").check();
  await capture(page, "04-freight-owner-review", "Freight Owner reviews the incoming reservation terms and consents.");
  await panel.getByRole("button", { name: "Approve offer" }).click();
  await expect(page.getByRole("heading", { name: "Confirmed upcoming waybills" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Approved transporter offers/ })).toHaveCount(0);
  await capture(page, "05-reserved", "Both parties approved. A future slot is reserved while the current delivery continues.");
}
async function state(page: Page) {
  const response = await page.request.get("/api/v1/return-loads/reservations");
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test.describe("return-load lifecycle with the real backend", () => {
  test.use({ actionTimeout: 15_000 });
  test.setTimeout(captureDirectory ? 600_000 : 180_000);
  test.beforeEach(() => fixture());
  test("plans before departure and automatically discovers newly posted loads", async ({ browser }) => {
    fixture("scheduled");
    fixture("unpublish-return");
    const carrier = await login(browser, "carrier");
    const owner = await login(browser, "owner");
    try {
      await carrier.page.bringToFront();
      await carrier.page.goto("/transporter/engagements#return-reservations");
      await expect(carrier.page.getByText(/No suitable next loads yet/)).toBeVisible();
      fixture("publish-return");
      // No Explore, reload or manual refresh: polling must discover newly posted work.
      const card = carrier.page.locator("article").filter({ has: carrier.page.getByText("Next load · LD-return", { exact: true }) });
      await expect(card).toBeVisible({ timeout: 45_000 });
      await expect(card.getByText("Plan ahead · outbound trip not started")).toBeVisible();
      await expect(carrier.page.getByRole("tab", { name: /Return loads/ })).toContainText("1");
      const response = await carrier.page.request.get("/api/v1/return-loads");
      expect(response.ok()).toBeTruthy();
      const item = (await response.json()).items[0];
      expect(item.parentTripStatus).toBe("SCHEDULED");
      expect(item.planningPhase).toBe("BEFORE_DEPARTURE");
      expect(item.emptyKm).toBe(0); // Truck is in Cape Town; next pickup is near final delivery in Pretoria.
      await card.getByRole("button", { name: "Review return-load request" }).click();
      await card.getByRole("checkbox").check();
      await card.getByRole("button", { name: "Send request to freight owner" }).click();
      await expect(carrier.page.getByText("Return-load request sent", { exact: true })).toBeVisible();
      await approve(owner.page);
      expect((await state(carrier.page))[0].status).toBe("RESERVED");
    } finally {
      await carrier.context.close();
      await owner.context.close();
    }
  });
  test("confirmed upcoming waybill replaces offers and is visible to the driver", async ({ browser }) => {
    const carrier = await login(browser, "carrier");
    const owner = await login(browser, "owner");
    const driver = await login(browser, "driver");
    try {
      await carrier.page.goto("/transporter/engagements#return-reservations");
      await expect(carrier.page.getByRole("link", { name: /^Engagements/ }).first().getByLabel("1 pending")).toBeVisible();
      await expect(carrier.page.getByRole("link", { name: /Return-trip matches.*View return loads/ })).toBeVisible();
      await expect(carrier.page.getByRole("tab", { name: /Return loads/ })).toContainText("1");
      await propose(carrier.page);
      await approve(owner.page);
      await expect(owner.page.getByRole("button", { name: "Review route & terms", exact: true })).toHaveCount(0);
      await owner.page.getByRole("link", { name: /Open waybill/ }).click();
      await expect(owner.page.getByText("WAYBILL", { exact: true })).toBeVisible();
      await expect(owner.page.getByText(/Suggested trucks/)).toHaveCount(0);
      await carrier.page.goto("/driver");
      const upcoming = carrier.page.getByRole("region", { name: "Confirmed upcoming waybills" });
      await expect(upcoming.getByRole("link", { name: /Open waybill/ })).toBeVisible();
      await upcoming.getByRole("link", { name: /Open waybill/ }).click();
      await expect(carrier.page.getByText("WAYBILL", { exact: true })).toBeVisible();
      await driver.page.goto("/driver");
      const driverUpcoming = driver.page.getByRole("region", { name: "Upcoming jobs after current delivery" });
      await expect(driverUpcoming.getByText(/Confirmed upcoming job/)).toBeVisible();
      await expect(driverUpcoming.getByRole("button", { name: "Start trip" })).toHaveCount(0);
      await expect(driver.page.getByRole("button", { name: "Delivered", exact: true }).first()).toBeVisible();
    } finally { await Promise.all([carrier.context.close(), owner.context.close(), driver.context.close()]); }
  });
  test("request, approve, dispatch and deliver an independent return trip", async ({ browser }) => {
    const carrier = await login(browser, "carrier");
    const owner = await login(browser, "owner");
    const driver = await login(browser, "driver");
    try {
      await test.step("Transporter requests and Freight Owner approves", async () => {
        await propose(carrier.page);
        await approve(owner.page);
        expect((await state(carrier.page))[0].status).toBe("RESERVED");
      });
      await test.step("Driver records the current delivery through the UI", async () => {
        await driver.page.goto("/driver");
        await capture(driver.page, "06-current-trip-final-dropoff", "Driver is at the final drop-off of the existing trip, before the future job activates.");
        await driver.page.getByRole("button", { name: "Delivered", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of recipient").fill("Return E2E Recipient");
        await capture(driver.page, "07-current-delivery-proof", "Driver records the recipient for the current delivery.");
        await driver.page.getByRole("button", { name: "Confirm delivery", exact: true }).click();
        await expect.poll(async () => (await state(carrier.page))[0].status).toBe("ACTIVATED");
      });
      const record = (await state(carrier.page))[0];
      expect(record.activatedTripId).toBeTruthy();
      expect(record.activatedTripId).not.toBe("TP-parent");
      await test.step("Next job appears in Dispatch and driver accepts", async () => {
        await carrier.page.goto(`/transporter/dispatch?tripId=${record.activatedTripId}`);
        await expect(carrier.page.getByText("Showing the selected next job.")).toBeVisible();
        await capture(carrier.page, "08-activated-dispatch", "Final checks create a separate return trip in focused Dispatch; its existing truck driver receives a new offer.");
        await driver.page.reload();
        await capture(driver.page, "09-driver-new-job-offer", "Driver sees the separate return-job offer and must accept it again.");
        await driver.page.getByRole("button", { name: "Accept job", exact: true }).first().click();
        await carrier.page.reload();
        await expect(carrier.page.getByText("Ready for dispatch", { exact: true })).toBeVisible();
        await capture(carrier.page, "10-driver-accepted-ready", "The return job is ready for dispatch after the driver accepts.");
      });
      await test.step("Driver starts and completes the return trip independently", async () => {
        await driver.page.goto("/driver");
        await driver.page.getByPlaceholder("Search route, client or ref…").fill("LD-return");
        await driver.page.getByRole("button", { name: "Start trip", exact: true }).first().click();
        const closeMap = driver.page.getByRole("button", { name: "Close map", exact: true });
        await capture(driver.page, "11-start-return-trip", "Driver starts the independent return trip and opens the navigation view. Test routing is estimated.");
        if (await closeMap.isVisible()) await closeMap.click();
        const position = async (lat: number) => {
          const response = await driver.page.request.post(`/api/v1/tracking/trips/${record.activatedTripId}/positions`, {
            headers: { "X-TAMP-Request": "1" },
            data: { lat, lng: 28.2293, accuracyM: 5000, recordedAt: new Date().toISOString() },
          });
          expect(response.ok(), await response.text()).toBeTruthy();
          await driver.page.reload();
          await driver.page.getByPlaceholder("Search route, client or ref…").fill("LD-return");
        };
        await position(-25.7479);
        await driver.page.getByRole("button", { name: "Confirm pickup arrival", exact: true }).first().click();
        await capture(driver.page, "12-return-at-pickup", "The return trip reaches its own pickup point.");
        await driver.page.getByRole("button", { name: "Loaded", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of pickup contact").fill("Return Test Pickup");
        await capture(driver.page, "13-return-pickup-proof", "Driver captures the pickup contact for this return load, separately from the original trip.");
        await driver.page.getByRole("button", { name: "Confirm pickup", exact: true }).click();
        await driver.page.getByRole("button", { name: "In transit", exact: true }).first().click();
        await capture(driver.page, "14-return-in-transit", "The return trip is in transit with independent progress.");
        await position(-25.7379);
        await driver.page.getByRole("button", { name: "Arrived at drop-off", exact: true }).first().click();
        await capture(driver.page, "15-return-final-dropoff", "Driver confirms arrival at the return load’s destination.");
        await driver.page.getByRole("button", { name: "Delivered", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of recipient").fill("Return Test Recipient");
        await driver.page.getByRole("button", { name: "Confirm delivery", exact: true }).click();
        await expect(driver.page.getByRole("button", { name: "Delivered", exact: true })).toHaveCount(0);
        await owner.page.goto(`/owner/loads/LD-return`);
        await expect(owner.page.getByText(/100%/).first()).toBeVisible();
        await capture(owner.page, "16-freight-owner-completed-waybill", "Freight Owner sees the return shipment completed at 100%, with its own waybill and delivery record.");
      });
      await test.step("Invoice exists for the completed current trip", async () => {
        await owner.page.goto("/owner/billing");
        await expect(owner.page.getByText(/TAMP-/).first()).toBeVisible();
        await capture(owner.page, "17-billing", "Freight Owner reviews freight billing after completion. Invoice presence is asserted; settlement is outside this test.");
      });
    } finally { await Promise.all([carrier.context.close(), owner.context.close(), driver.context.close()]); }
  });

  test("delay alerts, company isolation and cancellation", async ({ browser }) => {
    const carrier = await login(browser, "carrier");
    const owner = await login(browser, "owner");
    const other = await login(browser, "other");
    try {
      await propose(carrier.page);
      await approve(owner.page);
      expect(await state(other.page)).toEqual([]);
      expect((await state(carrier.page))[0].status).toBe("RESERVED");
      fixture("delay");
      await carrier.page.reload();
      const panel = await reservations(carrier.page, "carrier");
      await panel.getByRole("button", { name: "Show details", exact: true }).click();
      await panel.getByText("Notification delivery (in-app inbox)").click();
      await expect(panel.getByText(/Pickup risk/).first()).toBeVisible();
      await capture(carrier.page, "18-delay-risk-and-receipts", "A simulated delay produces a pickup-risk warning and private in-app notification receipts.");
      await carrier.page.getByRole("button", { name: "Close review", exact: true }).click();
      await panel.getByRole("button", { name: "Cancel reservation", exact: true }).click();
      await panel.getByLabel("Reason", { exact: false }).fill("Replacement required after current trip delay");
      await capture(carrier.page, "19-cancel-with-reason", "Transporter cancels a future reservation with an explicit reason after delay.");
      await panel.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect.poll(async () => (await state(carrier.page))[0].status).toBe("CANCELLED");
      await owner.page.reload();
      await reservations(owner.page, "owner");
      await expect(owner.page.getByText("No pending matches or offers", { exact: true })).toBeVisible();
      await capture(owner.page, "20-cancellation-releases-reservation", "The cancelled reservation leaves the Freight Owner’s pending queue; history remains available.");
    } finally { await Promise.all([carrier.context.close(), owner.context.close(), other.context.close()]); }
  });
});
