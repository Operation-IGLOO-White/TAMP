import { expect, test } from "@playwright/test";
for (const [role, width] of [
  ["carrier", 390],
  ["driver", 390],
  ["carrier", 1440],
] as const) {
  test(role + " can filter jobs at width " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/login");
    await page.getByPlaceholder("Enter your email address").fill("e2e-" + role + "@tamp.test");
    await page.getByPlaceholder("Enter your password").fill("Testing-password-123");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).not.toHaveURL(/\/login$/);
    await page.goto("/driver");
    const open = page.getByRole("button", { name: "Filter jobs" });
    await open.click();
    const panel = page.getByRole("dialog", { name: "Job filters" });
    await expect(panel.getByRole("radiogroup", { name: "Driver", exact: true })).toHaveCount(
      role === "carrier" ? 1 : 0,
    );
    await expect(panel.getByRole("radiogroup", { name: "Rating" })).toHaveCount(0);
    await panel.getByText("Custom", { exact: true }).click();
    await panel.getByLabel("From").fill("2026-12-01");
    await panel.getByLabel("To", { exact: true }).fill("2026-12-15");
    await panel.getByText("In transit", { exact: true }).click();
    await panel.getByText("Actual delivery").click();
    await panel.getByText("Not yet rated").click();
    await panel.getByText("Last 7 days").click();
    for (const name of ["Shared load", "Next trip"])
      await panel.getByRole("button", { name }).click();
    await expect(panel.getByText("Apply filters")).toBeInViewport();
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await panel.screenshot({ path: test.info().outputPath("filters.png") });
    await panel.getByText("Apply filters").click();
    await expect(open).toHaveAttribute("data-active", "true");
    await open.click();
    for (const name of ["Shared load", "Next trip"])
      await expect(panel.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await panel.getByText("Reset").click();
    await expect(open).toHaveAttribute("data-active", "false");
  });
}
