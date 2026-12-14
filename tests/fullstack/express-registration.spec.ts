import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 } });
for (const individual of [true, false]) {
  const type = individual ? "Individual transporter" : "Transport company";
  test(type + " can sign up before completing a profile", async ({ page }) => {
    await page.goto("/register?role=transporter");
    await page.getByText(type, { exact: true }).click();
    if (individual) {
      await expect(page.locator("form input:not([type=checkbox])")).toHaveCount(2);
    } else {
      await page.getByLabel("Registered company name").fill("Test Company");
      await page.getByLabel("Company registration number").fill("2019/123456/07");
      await page.getByLabel("Business type").selectOption("Partnership");
    }
    await page.locator("input[type=email]").fill(`quick-${Date.now()}@example.com`);
    await page.locator("input[type=password]").fill("Test-express-123");
    await page.getByText("Continue to email verification").click();
    const code = await page.getByText(/^\d{6}$/).innerText({ timeout: 7000 });
    await page.getByPlaceholder("000000").fill(code);
    await page.getByText("Verify & create account").click();
    await page.getByText("Open dashboard").click();
    const progress = page.getByRole("progressbar", { name: "Profile completion" });
    await expect(progress).toHaveAttribute("aria-valuenow", "25");
    await page.getByText("Complete profile", { exact: true }).click();
    const fields = page.locator("input:not([type=file]):visible");
    await fields.nth(0).fill("Test");
    await fields.nth(1).fill("User");
    if (!individual) await expect(fields.nth(2)).toHaveValue("Test Company");
    await expect(page.getByLabel("Mobile number (optional)")).toHaveValue("");
    await page.locator("select:visible").last().selectOption("GP");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "First Name" })).toHaveValue("Test");
    await expect(progress).toHaveAttribute("aria-valuenow", "75");
    await page.getByText("View documents", { exact: true }).click();
    await expect(page.getByText(individual ? "Identity document" : "CIPC registration", { exact: true }).first()).toBeVisible();
    const card = page.getByText("Registration documents", { exact: true }).locator("../../..");
    const files = card.locator('input[type=file]');
    await expect(files).toHaveCount(individual ? 6 : 7);
    for (const file of await files.all()) await file.setInputFiles("public/tamp-logo-transparent.png");
    await page.getByRole("button", { name: "Submit documents" }).click();
    await expect(progress).toHaveAttribute("aria-valuenow", "100");
    await page.goto("/transporter");
    await expect(progress).toHaveAttribute("aria-valuenow", "100");
    await expect(page.getByText(/Awaiting administrator approval/)).toBeVisible();
  });
}
