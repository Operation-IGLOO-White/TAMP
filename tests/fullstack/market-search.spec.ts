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
  await expect(page.getByText(/850 kg/).first()).toBeVisible();
  const card = page.getByRole("table").locator("tbody tr").first();
  await expect(card).toContainText("/100");
  await expect(card).toContainText("R");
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
    .getByRole("table")
    .locator("tbody tr")
    .filter({ hasText: "Individual driver" })
    .first()
    .getByText("Select for offer")
    .click();
  await expect(page.locator("#offer")).toBeFocused();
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
  await expect(page.getByText("Agreed price", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Booked", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save link on this device" }).click();
  await page.getByRole("link", { name: "Back to Market" }).click();
  await page.getByRole("link", { name: "Open saved Market request" }).click();
  await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
  await page.getByRole("button", { name: "View waybill" }).click();
  const waybill = page.getByRole("dialog", { name: "Market waybill" });
  await expect(waybill).toContainText("Mpho");
  await expect(waybill).toContainText("Two crates");
  await expect(waybill).toContainText("800 kg");
  const bookingRef = await waybill.getByText(/^MB-/).innerText();
  await expect(waybill.getByText("Delivery confirmed by customer code")).toHaveCount(0);
  expect(await waybill.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  await waybill.getByRole("button", { name: "Close" }).click();
  await expect(waybill).toHaveCount(0);
  await carrier.context().grantPermissions(["geolocation"]);
  await carrier.context().setGeolocation({ latitude: -26.21, longitude: 28.04 });
  await carrier.setViewportSize({ width: 390, height: 844 });
  await carrier.goto("/driver");
  await expect(carrier.getByText("TAMP Market · Booked")).toBeVisible();
  await carrier.getByRole("link", { name: "Navigate", exact: true }).click();
  await expect(carrier.getByRole("dialog", { name: "Market navigation" })).toBeVisible();
  await expect(carrier.getByText("Waze")).toHaveCount(0);
  await carrier.getByRole("button", { name: "Start trip", exact: true }).click();
  await expect(carrier.getByText("Location shared", { exact: false })).toBeVisible();
  await expect(carrier.getByText("Waze")).toBeVisible();
  await carrier.getByRole("button", { name: "Close map" }).click();
  await carrier.getByRole("link", { name: "Navigate", exact: true }).click();
  await expect(carrier.getByRole("dialog", { name: "Market navigation" })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Last driver position/)).toBeVisible();
  for (const name of [
    "Arrived at pickup",
    "Goods loaded",
    "Start delivery",
    "Arrived at destination",
  ]) {
    await carrier.getByRole("button", { name, exact: true }).click();
  }
  await expect(carrier.getByLabel("Customer delivery code")).toBeVisible();
  await page.reload();
  const otp = await page.getByText(/Development delivery code/).innerText();
  await carrier.getByLabel("Customer delivery code").fill(otp.slice(-6));
  await carrier.getByRole("button", { name: "Confirm delivery" }).click();
  await expect(carrier.getByText("TAMP Market · Delivered", { exact: true }).first()).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Rate 5 out of 5" }).click();
  await expect(page.getByText("Driver rating · 5/5")).toBeVisible();
  await expect(page.getByText("Payment due", { exact: true })).toBeVisible();
  const invoice = await page.getByText(/^MI-/).innerText();
  if (await page.getByText("Report payment", { exact: true }).count()) {
    await page.getByLabel("Bank transaction reference").fill("CUSTOMER-" + seed);
    await page.getByText("Report payment", { exact: true }).click();
    await expect(page.getByText(/Awaiting bank verification/)).toBeVisible();
  }
  await page.getByText("Report a booking issue").click();
  await page.getByLabel(/Describe the issue/).fill("Damaged box " + seed);
  await page.getByRole("button", { name: "Submit issue" }).click();
  await expect(page.getByText(/Booking issue · open/)).toBeVisible();
  const admin = await browser.newPage();
  await admin.goto("/login");
  await admin.getByPlaceholder("Enter your email address").fill("finance-" + seed + "@example.com");
  await admin.getByPlaceholder("Enter your password").fill("Testing-password-123");
  await admin.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(admin).not.toHaveURL(/\/login$/);
  await admin.goto("/admin/finance");
  await admin.getByPlaceholder(/Search invoice, booking/).fill(invoice);
  const bill = admin.locator("details").filter({ hasText: invoice });
  for (const [amount, status] of [
    ["500", "paid"],
    ["100", "paid"],
    ["360", "settled"],
  ] as const) {
    if (amount === "100") {
      await admin.getByLabel(/Resolution shared/).fill("Partial refund for damage");
      await admin.getByLabel(/Approve a refund up to/).check();
      await admin.getByLabel(/Refund amount/).fill("100");
      await admin.getByRole("button", { name: "Approve refund" }).click();
      await expect(bill.getByText(/Approved refund/)).toBeAttached();
    }
    await bill.locator("summary").click();
    await bill.getByLabel("Verified amount (R)").fill(amount);
    await bill.getByLabel("Unique bank reference").fill(seed + amount);
    await bill.getByText("Save record").click();
    await expect(bill.locator("summary")).toContainText(status);
    if (amount === "100") await expect(bill.getByText(/Refunded ·/)).toBeAttached();
    if (amount !== "360") {
      const rewards = await page.request.get("/api/v1/market/customer/rewards");
      expect(rewards.ok()).toBeTruthy();
      expect((await rewards.json()).balance).toBe(amount === "500" ? 50 : 0);
    }
  }
  await page.reload();
  await expect(page.getByText(/Booking issue · refunded/)).toBeVisible();
  await expect(page.getByText("Payment receipt", { exact: true })).toBeVisible();
  await carrier.goto("/transporter/market");
  await expect(carrier.getByText(/Payout recorded/)).toBeVisible();
  await carrier.getByRole("button", { name: "View waybill" }).click();
  const record = carrier.getByRole("dialog", { name: "Market waybill" });
  await expect(record).toContainText(bookingRef);
  await expect(record).toContainText("Delivery confirmed by customer code");
  await expect(record).toContainText(invoice);
  await expect(record).toContainText("Refund recorded");
  await expect(record).not.toContainText(otp.slice(-6));
  await carrier.emulateMedia({ media: "print" });
  await expect(record).toBeVisible();
  await expect(carrier.getByText(/Payout recorded/)).toBeHidden();
  await expect(record.getByRole("button", { name: "Print waybill" })).toBeHidden();
  await carrier.pdf({
    path: test.info().outputPath("market-waybill.pdf"),
    format: "A4",
    margin: { top: "15mm", bottom: "15mm", left: "15mm", right: "15mm" },
  });
  await carrier.emulateMedia({ media: "screen" });
  await carrier.keyboard.press("Escape");
  await expect(record).toHaveCount(0);
  await page.goto("/market#portal");
  await page.getByRole("button", {name:"Receipts"}).click();
  await expect(page.getByText(invoice)).toBeVisible();
  await page.getByRole("button", {name:"Profile"}).click();
  await page.getByPlaceholder("New password").fill("Portal-test-123");
  await page.getByRole("button", {name:"Set password"}).click();
  await expect(page.getByText("Password saved")).toBeVisible();
  await page.getByText("Sign out").click();
  await page.getByRole("button", {name:"Password",exact:true}).click();
  await page.getByPlaceholder("Booking email").fill("guest" + seed + "@example.com");
  await page.getByPlaceholder("Password").fill("Portal-test-123");
  await page.getByRole("button", {name:"Sign in"}).click();
  await page.getByRole("button", {name:"Messages"}).click();
  await page.getByRole("button", {name:/Mpho/}).first().click();
  await page.getByLabel("Market message", {exact:true}).fill("Thank you for the delivery");
  await page.getByRole("button", {name:"Send",exact:true}).click();
  await expect(page.getByText("Thank you for the delivery")).toBeVisible();
  for (const actor of [carrier, admin]) {
    await actor.goto("/messages?market=1");
    await actor.getByRole("button", {name:/Mpho/}).click();
    await expect(actor.getByText("Thank you for the delivery")).toBeVisible();
    if (actor === carrier) {
      await actor.getByLabel("Market message", {exact:true}).fill("You are welcome");
      await actor.getByRole("button", {name:"Send",exact:true}).click();
      await expect(page.getByText("You are welcome")).toBeVisible({timeout:10000});
    }
  }
  await page.getByRole("button", { name: "Profile" }).click();
  await page.getByText("Sign out").click();
  await page.getByPlaceholder("Booking email").fill("guest" + seed + "@example.com");
  await page.getByRole("button", {name:"Send code"}).click();
  const portalCode = await page.getByText(/Development code/).innerText();
  await page.getByPlaceholder("Six-digit code").fill(portalCode.slice(-6));
  await page.getByRole("button", {name:"Sign in"}).click();
  await page.locator("summary").filter({hasText:"Delivered"}).first().click();
  await expect(page.getByRole("button", {name:"View waybill"})).toBeVisible();
  await page.getByRole("button", { name: "Save pickup", exact: true }).click();
  await expect(page.getByText("Saved to My Market")).toBeVisible();
  await page.getByRole("button", { name: "Favourite driver" }).click();
  await expect(page.getByText("Saved to My Market")).toBeVisible();
  await page.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Favourite drivers" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(2);
  await page.getByRole("button", { name: "Bookings" }).click();
  await page.getByRole("link", { name: "Book again" }).click();
  await expect(page.getByPlaceholder("Pickup address")).not.toHaveValue("");
  await expect(page.getByPlaceholder("Delivery address")).not.toHaveValue("");
  const other = await browser.newPage();
  await other.goto("/market#portal");
  await other.getByPlaceholder("Booking email").fill("other" + seed + "@example.com");
  await other.getByRole("button", {name:"Send code"}).click();
  const otherCode = await other.getByText(/Development code/).innerText();
  await other.getByPlaceholder("Six-digit code").fill(otherCode.slice(-6));
  await other.getByRole("button", {name:"Sign in"}).click();
  await expect(other.getByText(/Book your first move/)).toBeVisible();
  await other.getByRole("button", {name:"Messages"}).click();
  await expect(other.getByText(/Your conversations will appear/)).toBeVisible();
  await other.close();
  await admin.close();
  await carrier.close();
});
