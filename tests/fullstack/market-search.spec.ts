import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("guest can compare local vehicles, then edit the same move", async ({ page }) => {
  const backend = process.env["TAMP_BACKEND_DIR"] ?? path.resolve("../../tamp_backend");
  execFileSync(
    path.join(backend, ".venv/bin/python"),
    [path.resolve("scripts/seed-market-search.py")],
    {
      cwd: backend,
      env: { ...process.env, PYTHONPATH: backend },
    },
  );
  await page.goto("/market");
  await page.getByText("Help me choose").waitFor();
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
});
