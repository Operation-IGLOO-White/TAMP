import { execFileSync } from "node:child_process";
import path from "node:path";
import { test, expect, type Browser, type Page } from '@playwright/test';

async function login(browser: Browser, role: string, mobile = false) {
  const context = await browser.newContext({ geolocation: { latitude: -25.7, longitude: 28.2, accuracy: 5 }, permissions: ['geolocation'], ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByPlaceholder('Enter your email address').fill(`${role}@example.com`);
  await page.getByPlaceholder('Enter your password').fill('Testing-password-123');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  return { page, context };
}
async function records(page: Page, endpoint: string) {
  const response = await page.request.get(`/api/v1/${endpoint}`);
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

type Account = Awaited<ReturnType<typeof login>>;
async function createDispatch(carrier: Account, owner: Account, other: Account) {
    await test.step('Transporter proposes separate shipment prices', async () => {
      await carrier.page.goto('/transporter/engagements#shared-loads');
      await carrier.page.getByRole('button', { name: 'Explore shared loads' }).click();
      await carrier.page.getByRole('button', { name: 'Review shared plan' }).first().click();
      const review = carrier.page.getByRole('dialog', { name: 'Review shared plan' });
      await expect(review).toBeVisible();
      await expect(review.getByText(/Road-validated route ·/)).toBeVisible();
      await expect(review.getByRole('progressbar', { name: 'Volume at peak' })).toHaveAttribute('value', '40');
      await review.screenshot({ path: test.info().outputPath('shared-plan-review-desktop.png') });
      await carrier.page.setViewportSize({ width: 390, height: 844 });
      await expect(review).toBeVisible();
      expect(await review.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      await review.screenshot({ path: test.info().outputPath('shared-plan-review-mobile.png') });
      await carrier.page.setViewportSize({ width: 1280, height: 720 });
      await carrier.page.getByLabel(/LD-shared-0.*shipment price/).fill('1200.80');
      await carrier.page.getByLabel(/LD-shared-1.*shipment price/).fill('900.20');
      await carrier.page.getByRole('checkbox', { name: /I propose these separate prices/ }).check();
      await carrier.page.getByRole('button', { name: 'Send for customer approvals' }).click();
      await expect.poll(async () => (await records(carrier.page, 'shared-loads/agreements')).length).toBe(1);
      const agreement = (await records(carrier.page, 'shared-loads/agreements'))[0];
      expect(agreement.roadValidated).toBe(true);
      expect(agreement.routes).toHaveLength(4);
    });
    await test.step('Each customer approves only their own shipment', async () => {
      for (const account of [owner, other]) {
        await account.page.goto('/owner/offers#shared-agreements');
        const panel = account.page.locator('#shared-agreements');
        await panel.getByText('Review plan, prices and history', { exact: true }).click();
        await panel.getByRole('checkbox', { name: /I agree to this shared plan/ }).check();
        await panel.getByRole('button', { name: 'Approve my shipment terms' }).click();
        await expect.poll(async () => (await records(account.page, 'shared-loads/agreements'))[0].approvedByMyCompany).toBe(true);
        expect((await records(account.page, 'shared-loads/agreements'))[0].shipments).toHaveLength(1);
      }
    });
    await test.step('Road validation creates one shared dispatch job', async () => {
      await carrier.page.goto('/transporter/engagements#shared-agreements');
      await carrier.page.reload();
      await carrier.page.locator('#shared-agreements').getByText('Review plan, prices and history', { exact: true }).click();
      await carrier.page.getByRole('button', { name: 'Validate road route & create Dispatch' }).click();
      await expect.poll(async () => (await records(carrier.page, 'shared-journeys')).length).toBe(1);
      await carrier.page.goto('/transporter/dispatch');
      const card = carrier.page.locator('article').filter({ hasText: 'Shared freight ·' });
      await card.getByText('Manage shared assignment', { exact: true }).click();
      await card.getByLabel('Organisation driver').selectOption({ label: 'driver' });
      await card.getByRole('button', { name: 'Send driver offer' }).click();
      await expect.poll(async () => (await records(carrier.page, 'shared-journeys'))[0].status).toBe('OFFERED');
    });
}
test.beforeEach(() => {
  const backend = process.env['TAMP_BACKEND_DIR'] ?? path.resolve(process.cwd(), '../../tamp_backend');
  execFileSync(path.join(backend, '.venv/bin/python'), [path.resolve('scripts/seed-shared-load-e2e.py')], {
    cwd: backend, env: { ...process.env, PYTHONPATH: backend, DATABASE_URL: process.env['TEST_DATABASE_URL'] }, stdio: 'pipe',
  });
});
test.use({ actionTimeout: 15_000 });
test('shared-load approvals, dispatch and independent shipment delivery', async ({ browser }, info) => {
  test.setTimeout(300_000);
  const carrier = await login(browser, 'carrier');
  const owner = await login(browser, 'owner');
  const other = await login(browser, 'other');
  const driver = await login(browser, 'driver', true);
  try {
    await createDispatch(carrier, owner, other);
    await test.step('Driver accepts and completes every stop on mobile', async () => {
      await driver.page.goto('/driver?shared=1');
      await driver.page.getByRole('button', { name: 'Accept shared job', exact: true }).click();
      await driver.page.getByRole('button', { name: 'Start shared trip', exact: true }).click();
      for (let index = 0; index < 4; index++) {
        const job = (await records(driver.page, 'shared-journeys'))[0];
        const stop = job.stops[job.nextStop];
        await driver.context.setGeolocation({ latitude: stop.place.lat, longitude: stop.place.lng, accuracy: 5 });
        await driver.page.getByLabel(stop.kind === 'PICKUP' ? /Released by/ : /Received by/).fill(`Test handover ${index + 1}`);
        await driver.page.bringToFront();
        await driver.page.getByRole('button', { name: stop.kind === 'PICKUP' ? 'Confirm pickup handover' : 'Confirm shipment delivery', exact: true }).click();
        // Deliver a fresh sensor reading after getCurrentPosition requests one.
        await driver.context.setGeolocation({ latitude: stop.place.lat, longitude: stop.place.lng, accuracy: 5 });
        await expect.poll(async () => (await records(driver.page, 'shared-journeys'))[0].nextStop, { timeout: 25_000 }).toBe(index + 1);
        if (index === 0) {
          await owner.page.goto('/owner/offers#shared-agreements');
          await owner.page.reload();
          const tracking = owner.page.getByRole('region', { name: 'Shared shipment tracking' });
          await expect(tracking).toHaveCount(1);
          await tracking.getByRole('button', { name: 'Show tracking map' }).click();
          await expect(tracking.getByLabel('Driver location and your remaining shipment stops')).toBeVisible();
          const snapshot = (await records(owner.page, 'shared-journeys'))[0];
          expect(Object.keys(snapshot.tracking)).toEqual(['LD-shared-0']);
          await driver.page.bringToFront();
        }
        if (index === 2) {
          const partial = (await records(driver.page, 'shared-journeys'))[0];
          expect(partial.status).toBe('IN_PROGRESS');
          expect(partial.allocations.filter((load: { status: string }) => load.status === 'DELIVERED')).toHaveLength(1);
        }
      }
      const completed = (await records(driver.page, 'shared-journeys'))[0];
      expect(completed.status).toBe('COMPLETED');
      expect(completed.progressPct).toBe(100);
      await driver.page.getByRole('button', { name: 'Shared job history', exact: true }).click();
      await driver.page.screenshot({ path: info.outputPath('driver-completed.png'), fullPage: true });
    });
    await test.step('Each customer receives their own invoice', async () => {
      for (const account of [owner, other]) {
        const invoices = await records(account.page, 'shared-finance');
        expect(invoices).toHaveLength(1);
        await account.page.goto('/owner/billing#shared-invoices');
        await expect(account.page.locator('#shared-invoices')).toBeVisible();
      }
      expect(await records(carrier.page, 'shared-finance')).toHaveLength(2);
      await carrier.page.screenshot({ path: info.outputPath('transporter-dispatch.png'), fullPage: true });
      await owner.page.goto('/owner/history');
      const history = owner.page.getByRole('heading', { name: 'Shared delivery history' });
      await expect(history).toBeVisible();
      await owner.page.getByText('Shipment waybills and delivery history', { exact: true }).click();
      await owner.page.getByRole('button', { name: 'Transporter 5 stars', exact: true }).click();
      await owner.page.getByRole('button', { name: 'Driver 4 stars', exact: true }).click();
      expect((await records(owner.page, 'shared-journeys'))[0].allocations[0].rating).toBeUndefined();
      await owner.page.getByRole('button', { name: 'Submit delivery ratings' }).click();
      await expect.poll(async () => (await records(owner.page, 'shared-journeys'))[0].allocations[0].rating?.driverStars).toBe(4);
      await driver.page.reload();
      await driver.page.getByRole('button', { name: 'Shared job history', exact: true }).click();
      await driver.page.getByText('Shipment waybills and delivery history', { exact: true }).click();
      await expect(driver.page.getByText('Transporter: 5/5 · Driver: 4/5')).toBeVisible();
      await owner.page.getByRole('button', { name: 'Report an issue', exact: true }).click();
      const issue = owner.page.locator('form').filter({ hasText: 'Report a shared shipment issue' });
      await issue.getByLabel('Issue type', { exact: false }).selectOption('OTHER');
      await issue.getByLabel('Reason / notes', { exact: false }).fill('Delivery paperwork needs an operations review');
      await issue.getByRole('checkbox').check();
      await issue.getByRole('button', { name: 'Confirm change' }).click();
      await expect.poll(async () => (await records(owner.page,'shared-finance'))[0].exceptionHolds.length).toBe(1);
      expect((await records(other.page,'shared-finance'))[0].exceptionHolds).toHaveLength(0);
      const admin = await login(browser, 'admin');
      try {
        await admin.page.goto('/admin/finance#shared-invoices');
        const panel = admin.page.locator('#shared-invoices');
        await expect(panel.locator('article')).toHaveCount(2);
        const groups = panel.locator('details').filter({has:admin.page.locator('summary > span')});
        for (const group of await groups.all()) await group.locator('summary').first().click();
        const invoice = panel.locator('article').filter({hasText:'Shipment LD-shared-0'});
        await invoice.getByLabel('Settlement action', {exact:true}).selectOption('RECORD_PAYMENT');
        await invoice.getByLabel('Payment or reconciliation reference').fill('TEST-BANK-PAID');
        await invoice.getByRole('checkbox').check();
        await invoice.getByRole('button',{name:'Record received payment',exact:true}).click();
        await expect.poll(async () => (await records(owner.page,'shared-finance'))[0].status).toBe('PAID');
        await expect(invoice.getByLabel('Settlement action', {exact:true}).locator('option[value="RELEASE_PAYOUT"]')).toHaveCount(0);
        await admin.page.goto('/admin/oversight#shared-issues');
        const issues = admin.page.locator('#shared-issues');
        await issues.getByRole('button',{name:'Resolve issue',exact:true}).click();
        await issues.getByLabel('Resolution and next steps', {exact:false}).fill('Delivery paperwork checked and accepted');
        await issues.getByRole('checkbox',{name:/I have checked the affected shipment/}).check();
        await issues.getByRole('button',{name:'Confirm change',exact:true}).click();
        await expect.poll(async () => (await records(owner.page,'shared-finance'))[0].exceptionHolds.length).toBe(0);
        await admin.page.goto('/admin/finance#shared-invoices');
        await admin.page.reload();
        const invoices = admin.page.locator('#shared-invoices');
        await expect(invoices.locator('article')).toHaveCount(2);
        for (const group of await invoices.locator('details').filter({has:admin.page.locator('summary > span')}).all()) await group.locator('summary').first().click();
        const paid = invoices.locator('article').filter({hasText:'Shipment LD-shared-0'});
        await paid.getByLabel('Settlement action',{exact:true}).selectOption('RELEASE_PAYOUT');
        await paid.getByLabel('Payment or reconciliation reference').fill('TEST-BANK-PAYOUT');
        await paid.getByRole('checkbox').check();
        await paid.getByRole('button',{name:'Record transporter payout',exact:true}).click();
        await expect.poll(async () => (await records(owner.page,'shared-finance'))[0].status).toBe('SETTLED');
      } finally {await admin.context.close();}


    });
  } finally {
    await Promise.all([carrier.context.close(), owner.context.close(), other.context.close(), driver.context.close()]);
  }
});


test('cancel one shipment, revalidate and finish the remaining delivery', async ({ browser }) => {
  test.setTimeout(300_000);
  const carrier = await login(browser, 'carrier');
  const owner = await login(browser, 'owner');
  const other = await login(browser, 'other');
  const driver = await login(browser, 'driver', true);
  try {
    await createDispatch(carrier, owner, other);
    await owner.page.goto('/owner/offers#shared-agreements');
    await owner.page.reload();
    await owner.page.getByRole('button', { name: /^Cancel shipment ·/ }).click();
    const form = owner.page.locator('form').filter({ hasText: 'Cancel this shipment' });
    await form.getByLabel('Reason / notes', { exact: false }).fill('Customer cancelled before departure');
    await form.getByRole('checkbox', { name: /Return the cancelled shipment to matching/ }).check();
    await form.getByRole('checkbox', { name: /I have checked the affected shipment/ }).check();
    await form.getByRole('button', { name: 'Confirm change' }).click();
    await expect.poll(async () => (await records(owner.page, 'shared-journeys'))[0].allocations[0].status).toBe('CANCELLED');
    await carrier.page.reload();
    await carrier.page.getByRole('button', { name: 'Validate remaining route', exact: true }).click();
    const route = carrier.page.locator('form').filter({ hasText: 'Validate changed route' });
    await route.getByLabel('Reason / notes', { exact: false }).fill('Validate route for the remaining customer');
    await route.getByRole('checkbox').check();
    await route.getByRole('button', { name: 'Confirm change' }).click();
    await expect.poll(async () => (await records(carrier.page, 'shared-journeys'))[0].routeNeedsReview).toBe(false);
    const card = carrier.page.locator('article').filter({ hasText: 'Shared freight ·' });
    await card.getByText('Manage shared assignment', { exact: true }).click();
    await card.getByLabel('Organisation driver').selectOption({ label: 'driver' });
    await card.getByRole('button', { name: 'Send driver offer' }).click();
    await driver.page.goto('/driver?shared=1');
    await driver.page.getByRole('button', { name: 'Accept shared job' }).click();
    await driver.page.getByRole('button', { name: 'Start shared trip' }).click();
    for (let index=0;index<2;index++) {
      const job=(await records(driver.page,'shared-journeys'))[0];
      const stop=job.stops[job.nextStop];
      await driver.context.setGeolocation({latitude:stop.place.lat,longitude:stop.place.lng,accuracy:5});
      await driver.page.getByLabel(stop.kind==='PICKUP'?/Released by/:/Received by/).fill('Recovery handover contact');
      await driver.page.bringToFront();
      await driver.page.getByRole('button',{name:stop.kind==='PICKUP'?'Confirm pickup handover':'Confirm shipment delivery',exact:true}).click();
      await expect.poll(async()=>(await records(driver.page,'shared-journeys'))[0].allocations.find((a:{loadId:string})=>a.loadId==='LD-shared-1').status).toBe(index===0?'COLLECTED':'DELIVERED');
    }
    const job=(await records(driver.page,'shared-journeys'))[0];
    expect(job.status).toBe('COMPLETED');expect(job.progressPct).toBe(100);
    expect(await records(owner.page,'shared-finance')).toHaveLength(0);
    expect(await records(other.page,'shared-finance')).toHaveLength(1);
  } finally {await Promise.all([carrier.context.close(),owner.context.close(),other.context.close(),driver.context.close()]);}
});

test('road review failure blocks proposals and retry requires consent', async ({ browser }) => {
  test.setTimeout(120_000);
  const carrier = await login(browser, 'carrier', true);
  try {
    await carrier.page.clock.install();
    await carrier.page.route('**/api/v1/shared-loads/validate', route => route.fulfill({
      status: 409, contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'Road routing is unavailable. Retry before sending a shared proposal.' } }),
    }));
    await carrier.page.goto('/transporter/engagements#shared-loads');
    await carrier.page.getByRole('button', { name: 'Explore shared loads' }).click();
    await carrier.page.getByRole('button', { name: 'Review shared plan' }).first().click();
    const review = carrier.page.getByRole('dialog', { name: 'Review shared plan' });
    await expect(review.getByRole('button', { name: 'Retry road validation' })).toBeVisible();
    await expect(review.getByRole('button', { name: 'Send for customer approvals' })).toBeDisabled();
    await expect(review.getByRole('checkbox', { name: /I propose these separate prices/ })).toBeDisabled();
    expect(await records(carrier.page, 'shared-loads/agreements')).toHaveLength(0);
    await carrier.page.unroute('**/api/v1/shared-loads/validate');
    await review.getByRole('button', { name: 'Retry road validation' }).click();
    await expect(review.getByText(/Road-validated route ·/)).toBeVisible();
    await expect(review.getByRole('checkbox', { name: /I propose these separate prices/ })).not.toBeChecked();
    await expect(review.getByRole('button', { name: 'Send for customer approvals' })).toBeDisabled();
    await review.getByLabel(/LD-shared-0.*shipment price/).fill('1200.80');
    await review.getByLabel(/LD-shared-1.*shipment price/).fill('900.20');
    await review.getByRole('checkbox', { name: /I propose these separate prices/ }).check();
    await expect(review.getByRole('button', { name: 'Send for customer approvals' })).toBeEnabled();
    await carrier.page.clock.fastForward(601_000);
    await expect(review.getByText(/This road review expired/)).toBeVisible();
    await expect(review.getByRole('checkbox', { name: /I propose these separate prices/ })).not.toBeChecked();
    await expect(review.getByRole('button', { name: 'Send for customer approvals' })).toBeDisabled();
  } finally {
    await carrier.context.close();
  }
});
