import { test, expect, type Browser } from "@playwright/test";

async function login(browser: Browser, user: string, mobile: boolean) {
  const context = await browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {},
  );
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByPlaceholder("Enter your email address").fill(`${user}@example.com`);
  await page.getByPlaceholder("Enter your password").fill("Testing-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  return { context, page };
}
test.use({ actionTimeout: 15_000 });
for (const mobile of [false, true]) {
  test(`freight contract draft lifecycle — ${mobile ? "mobile" : "desktop"}`, async ({
    browser,
  }, info) => {
    const { page, context } = await login(browser, "owner", mobile);
    const title = `Mining programme ${mobile ? "mobile" : "desktop"}`;
    try {
      await page.goto("/owner/contracts");
      await page.getByRole("button", { name: "New contract", exact: true }).click();
      await page.getByLabel("Contract name *", { exact: true }).fill(title);
      for (const [name, city] of [
        ["Collection origin", "Pretoria"],
        ["Delivery destination", "Durban"],
      ]) {
        const group = page.getByRole("group", { name, exact: true });
        await group.getByRole("textbox").fill(city);
        await group.getByRole("button", { name: new RegExp(`^${city} [(]city centre[)]`) }).click();
      }
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("button", { name: "Side Tipper", exact: true }).click();
      await page.getByLabel("Vehicles required *", { exact: true }).fill("20");
      await page.getByLabel("Drivers per truck *", { exact: true }).fill("2");
      await page.getByLabel("Total loads per week *", { exact: true }).fill("60");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByLabel("Contract starts *", { exact: true }).fill("2027-01-01");
      await page.getByLabel("Contract ends *", { exact: true }).fill("2027-06-30");
      await page.getByLabel("Preferred pickup time (SAST) *", { exact: true }).fill("08:00");
      await page.getByRole("button", { name: "Monday", exact: true }).click();
      await page.getByRole("button", { name: "Wednesday", exact: true }).click();
      await page.getByRole("button", { name: "Friday", exact: true }).click();
      await page.getByLabel("Proposed rate (ZAR) *", { exact: true }).fill("1100.00");
      await page.getByLabel("Rate basis *", { exact: true }).selectOption("PER_TON");
      await page
        .getByLabel("Payment terms *", { exact: true })
        .fill("Monthly against signed delivery records");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "CONTRACT BRIEF" })).toBeVisible();
      await page.getByRole("button", { name: "Save contract draft", exact: true }).click();
      await expect(page).toHaveURL(/id=CT-/);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(
        page.getByText("2 drivers per truck · 40 drivers in total", { exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(page.getByText("20 vehicles required", { exact: false })).toBeVisible();
      if (mobile) {
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
        await page.screenshot({ path: info.outputPath("contract-mobile.png"), fullPage: true });
      } else
        await page.screenshot({ path: info.outputPath("contract-desktop.png"), fullPage: true });
      const id = new URL(page.url()).searchParams.get("id");
      const other = await login(browser, "other", false);
      const hidden = await other.page.request.get(`/api/v1/freight-contracts/${id}`);
      expect(hidden.status()).toBe(404);
      await other.context.close();
      await expect(page.getByRole("button", { name: "Find matching trucks", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Edit draft", exact: true }).click();
      await page.getByLabel("Contract name *", { exact: true }).fill(title + " updated");
      for (let i = 0; i < 3; i++)
        await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page.getByRole("button", { name: "Save contract draft", exact: true }).click();
      await expect(page.getByText("Revision 2 · Private to", { exact: false })).toBeVisible();
      const draft = await page.request.get(`/api/v1/freight-contracts/${id}`);
      const data = await draft.json();
      const {
        id: _id,
        organisationId: _org,
        companyName: _company,
        status: _status,
        revision: _revision,
        createdAt: _created,
        updatedAt: _updated,
        history: _history,
        ...draftTerms
      } = data;
      const another = await page.request.post("/api/v1/freight-contracts", {
        headers: { "X-TAMP-Request": "1" },
        data: { ...draftTerms, title: title + " publication", requestId: crypto.randomUUID() },
      });
      expect(another.ok()).toBe(true);
      const publishedId = (await another.json()).id;
      await page.getByRole("button", { name: "Archive contract draft", exact: true }).click();
      await page.getByLabel("Reason *", { exact: true }).fill("Programme postponed for review");
      await page.getByRole("button", { name: "Confirm archive", exact: true }).click();
      await expect(page.getByText("ARCHIVED", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Edit draft", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "All contracts", exact: true }).click();
      await page.getByLabel("Search contracts").fill(title);
      await page.getByLabel("Contract status").selectOption("ARCHIVED");
      await expect(
        page.getByRole("heading", { name: title + " updated", exact: true }),
      ).toBeVisible();
      await page.goto(`/owner/contracts?id=${publishedId}`);
      await page.getByLabel("Publication cargo weight per truck").fill("25000");
      await page.getByRole("checkbox", { name: /I authorise automatic posting/ }).check();
      await page.getByRole("button", { name: "Publish & find matches", exact: true }).click();
      await expect(page.getByText("PUBLISHED", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Open Matches & Offers" })).toBeVisible();
      await page.getByLabel("Reason for pausing *").fill("Programme paused for review");
      await page.getByRole("button", { name: "Pause future posting" }).click();
      await expect(page.getByText("PAUSED", { exact: true })).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("button", { name: "Resume posting & find matches" }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
