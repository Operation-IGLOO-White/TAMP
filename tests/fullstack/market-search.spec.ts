import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("guest can compare local vehicles, then edit the same move", async ({ page, browser }) => {
  const backend = process.env["TAMP_BACKEND_DIR"] ?? path.resolve("../../tamp_backend");
  const seed = execFileSync(
    path.join(backend, ".venv/bin/python"),
    [path.resolve("scripts/seed-market-search.py")],
    {
      cwd: backend,
      env: { ...process.env, PYTHONPATH: backend },
    },
  )
    .toString()
    .trim();
  await page.goto("/market");
  await page.getByText("Help me choose").waitFor();
  await expect(page.getByText("Heavy truck")).toHaveCount(0);
  await expect(page.locator("main")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: /Bakkie/ }).click();
  for (const [field, city] of [
    ["Pickup address", "Johannesburg"],
    ["Delivery address", "Pretoria"],
  ] as const) {
    await page.getByPlaceholder(field).fill(city);
    await page.getByText(city + " (city centre)", { exact: true }).click();
  }
  await page.getByText("Notes and photos", { exact: true }).click();
  await page.getByPlaceholder(/single bed/).fill("Two crates");
  await page.getByLabel("Weight (kg)").fill("800");
  await page.getByLabel("Help loading and offloading").check();
  await page.locator("input[type=file]").setInputFiles("public/tamp-logo-transparent.png");
  const submit = page.getByRole("button", { name: "Find nearby transport" });
  const request = page.waitForRequest("**/api/v1/market/search");
  await submit.click();
  expect((await request).postData()).not.toContain("Two crates");
  await expect(page.getByRole("heading", { name: "Nearby transport" })).toBeVisible();
  await expect(page.getByText(/850 kg payload/).first()).toBeVisible();
  const card = page.locator("article").first();
  await expect(card).toContainText("/100 match");
  await expect(card).toContainText("Est. R");
  await card.getByText("Why this match?").click();
  await expect(card.getByText(/suitability/i)).toBeVisible();
  await page.getByText("Edit search").click();
  await expect(page.getByPlaceholder(/single bed/)).toHaveValue("Two crates");
  await page.getByText("Schedule pickup", { exact: true }).click();
  await page.locator("input[type=datetime-local]").fill("2020-01-01T09:00");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("future pickup");
  await page
    .locator("input[type=datetime-local]")
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await page.getByLabel("Weight (kg)").fill("200000");
  await submit.click();
  await expect(page.getByText("No vehicles match this search")).toBeVisible();

  await page.getByText("Edit search").click();
  await page.getByText("As soon as possible", { exact: true }).click();
  await page.getByLabel("Weight (kg)").fill("800");
  await submit.click();
  await page
    .locator("article")
    .filter({ hasText: "Individual driver" })
    .first()
    .getByText("Select for offer")
    .click();
  await page.getByText("Offer my own price").click();
  await page.getByLabel(/Your price/).fill("450");
  await page.getByLabel("Your name").fill("Mpho");
  await page.getByLabel("Email address").fill("guest" + seed + "@example.com");
  await page.getByText("Verify email", { exact: true }).click();
  const code = await page.getByText(/Development code/).innerText({ timeout: 5000 });
  await page.getByLabel(/Enter the six-digit/).fill(code.slice(-6));
  await page.getByText("Send offer", { exact: true }).click();
  await expect(page.getByText("Waiting for driver")).toBeVisible({ timeout: 7000 });
  const carrier = await browser.newPage();
  await carrier.goto("/login");
  await carrier.getByPlaceholder("Enter your email address").fill(seed + "@example.com");
  await carrier.getByPlaceholder("Enter your password").fill("Testing-password-123");
  await carrier.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(carrier).not.toHaveURL(/\/login$/);
  await carrier.goto("/transporter/market");
  await expect(carrier.getByText("Two crates")).toBeVisible();
  await carrier.getByText("View cargo photos").click();
  await expect(carrier.getByAltText("Cargo 1")).toBeVisible();
  await carrier.getByText("Counteroffer", { exact: true }).click();
  await carrier.getByLabel(/New price/).fill("500");
  await carrier.getByText("Send counteroffer").click();
  await expect(carrier.getByText("Waiting for customer")).toBeVisible();
  await page.reload();
  await page.getByText("Accept price").click();
  await expect(page.getByText("Price agreed", { exact: true })).toBeVisible();
  await carrier.close();
});
