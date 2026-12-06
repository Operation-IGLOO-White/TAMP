import { expect, test, type Browser, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

const database = process.env["TEST_DATABASE_URL"] ?? "";
const backend = process.env["TAMP_BACKEND_DIR"] ?? path.resolve(process.cwd(), "../../tamp_backend");
function fixture(mode = "seed") {
  if (!database.split("/").at(-1)?.split("?")[0]?.toLowerCase().includes("test")) throw new Error("An isolated TEST_DATABASE_URL is required");
  execFileSync(path.join(backend, ".venv/bin/python"), [path.resolve("scripts/seed-return-load-e2e.py"), mode], {
    cwd: backend, env: { ...process.env, PYTHONPATH: backend, DATABASE_URL: database, RETURN_LOAD_ROAD_ROUTING_ENABLED: "false" }, stdio: "pipe",
  });
}
async function login(browser: Browser, role: "carrier" | "owner" | "driver" | "other") {
  const context = await browser.newContext({ geolocation: { latitude: -25.7479, longitude: 28.2293 }, permissions: ["geolocation"] });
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
  return page.locator("#return-reservations");
}
async function propose(page: Page) {
  await page.goto("/transporter/engagements#return-reservations");
  await page.getByRole("button", { name: /Explore/ }).click();
  const card = page.locator("article").filter({ has: page.getByText("Next load · LD-return", { exact: true }) });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Review return-load request" }).click();
  await card.getByRole("checkbox").check();
  await card.getByRole("button", { name: "Send request to freight owner" }).click();
  await expect(page.getByText("Return-load request sent", { exact: true })).toBeVisible();
}
async function approve(page: Page) {
  const panel = await reservations(page, "owner");
  await panel.getByRole("button", { name: "Review terms and history" }).click();
  await panel.getByRole("checkbox").check();
  await panel.getByRole("button", { name: "Approve future reservation" }).click();
  await expect(panel.getByText("Reserved after current trip", { exact: true })).toBeVisible();
}
async function state(page: Page) {
  const response = await page.request.get("/api/v1/return-loads/reservations");
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test.describe("return-load lifecycle with the real backend", () => {
  test.use({ actionTimeout: 15_000 });
  test.beforeEach(() => fixture());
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
        await driver.page.getByRole("button", { name: "Delivered", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of recipient").fill("Return E2E Recipient");
        await driver.page.getByRole("button", { name: "Confirm delivery", exact: true }).click();
        await expect.poll(async () => (await state(carrier.page))[0].status).toBe("ACTIVATED");
      });
      const record = (await state(carrier.page))[0];
      expect(record.activatedTripId).toBeTruthy();
      expect(record.activatedTripId).not.toBe("TP-parent");
      await test.step("Next job appears in Dispatch and driver accepts", async () => {
        await carrier.page.goto(`/transporter/dispatch?tripId=${record.activatedTripId}`);
        await expect(carrier.page.getByText("Showing the selected next job.")).toBeVisible();
        await driver.page.reload();
        await driver.page.getByRole("button", { name: "Accept job", exact: true }).first().click();
        await carrier.page.reload();
        await expect(carrier.page.getByText("Ready for dispatch", { exact: true })).toBeVisible();
      });
      await test.step("Driver starts and completes the return trip independently", async () => {
        await driver.page.goto("/driver");
        await driver.page.getByPlaceholder("Search route, client or ref…").fill("LD-return");
        await driver.page.getByRole("button", { name: "Start trip", exact: true }).first().click();
        const closeMap = driver.page.getByRole("button", { name: "Close map", exact: true });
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
        await driver.page.getByRole("button", { name: "Loaded", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of pickup contact").fill("Return Test Pickup");
        await driver.page.getByRole("button", { name: "Confirm pickup", exact: true }).click();
        await driver.page.getByRole("button", { name: "In transit", exact: true }).first().click();
        await position(-25.7379);
        await driver.page.getByRole("button", { name: "Arrived at drop-off", exact: true }).first().click();
        await driver.page.getByRole("button", { name: "Delivered", exact: true }).first().click();
        await driver.page.getByPlaceholder("Full name of recipient").fill("Return Test Recipient");
        await driver.page.getByRole("button", { name: "Confirm delivery", exact: true }).click();
        await expect(driver.page.getByRole("button", { name: "Delivered", exact: true })).toHaveCount(0);
        await owner.page.goto(`/owner/loads/LD-return`);
        await expect(owner.page.getByText(/100%/).first()).toBeVisible();
      });
      await test.step("Invoice exists for the completed current trip", async () => {
        await owner.page.goto("/owner/billing");
        await expect(owner.page.getByText(/TAMP-/).first()).toBeVisible();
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
      fixture("delay");
      const panel = await reservations(carrier.page, "carrier");
      await panel.getByRole("button", { name: "Review terms and history" }).click();
      await panel.getByText("Notification delivery (in-app inbox)").click();
      await expect(panel.getByText(/Pickup risk/).first()).toBeVisible();
      await panel.getByRole("button", { name: "Cancel reservation", exact: true }).click();
      await panel.getByLabel("Reason", { exact: false }).fill("Replacement required after current trip delay");
      await panel.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect.poll(async () => (await state(carrier.page))[0].status).toBe("CANCELLED");
      await reservations(owner.page, "owner");
      await expect(owner.page.getByText("No pending return-load reservations.")).toBeVisible();
    } finally { await Promise.all([carrier.context.close(), owner.context.close(), other.context.close()]); }
  });
});
