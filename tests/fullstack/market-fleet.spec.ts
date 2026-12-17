import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });

test("configure local vehicles and persist Market preferences", async ({ page }) => {
  const backend = process.env["TAMP_BACKEND_DIR"] ?? path.resolve("../../tamp_backend");
  const email = `market-${Date.now()}@example.com`;
  const id = execFileSync(path.join(backend, ".venv/bin/python"), ["-c", `
import sys
from tests.conftest import db_call
from app.controllers.auth import create_party
def seed(db):
    user = create_party(db, sys.argv[1], "Testing-password-123", "TRANSPORTER", "Test", "Market Fleet")
    user.data = {**user.data, "verification": "VERIFIED", "transporterType": "Individual"}
    return user.id
print(db_call(seed))
`, email], { cwd: backend, encoding: "utf8" }).trim();
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  await page.goto(manifest.start_url);
  await page.getByPlaceholder("Enter your email address").fill(email);
  await page.getByPlaceholder("Enter your password").fill("Testing-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/transporter");
  await expect(page.getByRole("link", { name: "Add vehicle", exact: true })).toBeVisible();
  const truck = {
    transporterId: id, id: "TR-" + Date.now(), registration: "MT 22 GP",
    bodyType: "DROPSIDE", payloadCapacityKg: 4500, status: "AVAILABLE",
    currentLocation: { label: "Hatfield", province: "GP", lat: -25.75, lng: 28.23 },
    availableFrom: new Date().toISOString(), availableTo: "2099-01-01T00:00:00Z",
    createdAt: new Date().toISOString(), licenceNumber: "TEST123", licenceExpiry: "2099-01-01",
  };
  const result = await page.request.post("/api/trpc/snapshot.sync?batch=1", {
    headers: { "X-TAMP-Request": "1" },
    data: { 0: { json: { upserts: { trucks: [truck] }, deleteIds: {} } } },
  });
  expect(result.ok(), await result.text()).toBeTruthy();
  await page.goto("/transporter");
  const shortcuts = page.getByRole("navigation", { name: "Driver navigation" });
  await expect(shortcuts.getByRole("link")).toHaveText(["Home", /Jobs/, "Navigate", /Messages/, "Profile"]);
  await expect(shortcuts.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Open navigation" })).toHaveCount(0);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("link", { name: "Manage vehicle" }).click();
  await expect(page).toHaveURL(/transporter\/fleet$/);
  await shortcuts.getByRole("link", { name: "Home" }).click();
  await page.getByRole("navigation", { name: "Work and earnings" }).getByRole("link", { name: /Find Work/ }).click();
  await page.getByRole("link", { name: "TAMP Market", exact: true }).click();
  await expect(page.getByText("Market jobs and offers")).toBeVisible();
  await shortcuts.getByRole("link", { name: "Jobs", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Job records" }).getByRole("link", { name: "History" })).toBeVisible();
  await page.goto("/transporter/fleet");
  await expect(page.getByRole("link", { name: "Compliance", exact: true })).toBeVisible();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Add vehicle").click();
  for (const type of ["Panel van", "Mini truck", "Bakkie"]) {
    await page.getByText(type, { exact: true }).click();
    await expect(button("Market only")).toHaveAttribute("aria-pressed", "true");
    await expect(button("Freight + Market")).toHaveCount(0);
  }
  await page.reload();
  await page.getByText("View vehicle profile").click();
  await page.getByRole("link", {name:"Edit truck"}).click();
  await expect(page.getByText("Vehicle settings", {exact:true})).toBeVisible();
  await expect(button("Freight only")).toHaveAttribute("aria-pressed", "true");
  await button("Freight + Market").click();
  await button("Save changes").click();
  await expect(page.getByText(/Set a positive minimum charge/)).toBeVisible();
  await page.getByLabel("Minimum charge (R)").fill("250");
  await page.getByLabel("Rate per km (R)").fill("12.50");
  await page.getByLabel("Loading assistance").check();
  await page.getByLabel("Additional helpers").fill("2");
  await button("Save changes").click();
  await expect(button("Edit")).toBeVisible();
  await page.reload();
  await button("Edit").click();
  await expect(button("Freight + Market")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Additional helpers")).toHaveValue("2");
  await expect(page.getByLabel("Rate per km (R)")).toHaveValue("12.5");
});
