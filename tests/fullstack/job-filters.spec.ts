import { expect, test } from "@playwright/test";
for (const role of ["carrier", "driver"]) {
  test(role + " can filter jobs on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.getByPlaceholder("Enter your email address").fill("e2e-" + role + "@tamp.test");
    await page.getByPlaceholder("Enter your password").fill("Testing-password-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto("/driver");
    const open = page.getByRole("button", { name: "Filter jobs" });
    await open.click();
    const panel = page.getByRole("dialog", { name: "Job filters" });
    await expect(panel.getByRole("combobox", { name: "Driver", exact: true })).toHaveCount(
      role === "carrier" ? 1 : 0,
    );
    await expect(panel.getByLabel("Rating")).toHaveCount(0);
    await panel.getByLabel("Date based on").selectOption("delivery");
    await panel.getByLabel("Rating").selectOption("unrated");
    await panel.getByLabel("Date range").selectOption("7");
    for (const name of ["Shared load", "Next trip"])
      await panel.getByRole("button", { name }).click();
    await panel.getByText("Apply filters").click();
    await expect(open).toHaveAttribute("data-active", "true");
    await open.click();
    for (const name of ["Shared load", "Next trip"])
      await expect(panel.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await panel.getByText("Reset").click();
    await expect(open).toHaveAttribute("data-active", "false");
  });
}
