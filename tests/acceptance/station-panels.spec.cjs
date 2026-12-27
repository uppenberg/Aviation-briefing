const { test, expect } = require('@playwright/test');
const { addAirport, airportCard, configureWorker, openApp } = require('./support/aviation-fixtures.cjs');

let fixtures;
test.beforeEach(async ({ page }) => {
  fixtures = await openApp(page);
});

test('NOTAM panel shows full notices and operating-hours notices separately', async ({ page }) => {
  await configureWorker(page);
  await addAirport(page, 'ESSA');
  await page.getByRole('button', { name: /Refresh all/ }).click();
  await expect.poll(() => fixtures.requests.some(request => request.service === 'worker' && request.product === 'notam')).toBe(true);
  const card = airportCard(page, 'ESSA');
  await expect(card.getByRole('button', { name: /NOTAM/ })).toBeVisible();
  await card.getByRole('button', { name: /NOTAM/ }).click();
  const dialog = page.getByRole('dialog', { name: /ESSA.*NOTAM/ });
  await expect(dialog).toContainText('Runway work in progress');
  await page.getByRole('button', { name: 'Close NOTAMs' }).click();

  await card.getByRole('button', { name: /OP HRS/ }).click();
  await expect(page.getByRole('dialog', { name: /ESSA.*OP HRS/ })).toContainText('Operating hours 0800-1600 UTC');
});

test('AWOS panel displays a saved station observation and can be closed', async ({ page }) => {
  await configureWorker(page);
  await addAirport(page, 'ESSA');
  const card = airportCard(page, 'ESSA');
  await expect(card.getByRole('button', { name: 'AWOS' })).toBeVisible();
  await card.getByRole('button', { name: 'AWOS' }).click();
  const dialog = page.getByRole('dialog', { name: 'AWOS' });
  await expect(dialog).toContainText('ESSA METAR 271200Z');
  await page.getByRole('button', { name: 'Close AWOS' }).click();
  await expect(dialog).toHaveCount(0);
});

test('clearing the Worker suffix prevents AWOS requests from being sent', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel(/Password|Worker.*suffix/i).fill('');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await addAirport(page, 'ESSA');
  const workerRequestsBefore = fixtures.requests.filter(request => request.service === 'worker').length;

  await airportCard(page, 'ESSA').getByRole('button', { name: 'AWOS' }).click();
  const dialog = page.getByRole('dialog', { name: 'AWOS' });
  await expect(dialog).toContainText('Could not load AWOS: Enter the Worker name suffix in Settings.');
  expect(fixtures.requests.filter(request => request.service === 'worker').length).toBe(workerRequestsBefore);
});

test('AWOS refresh replaces the displayed report with the newer provider result', async ({ page }) => {
  await configureWorker(page);
  await addAirport(page, 'ESSA');
  await airportCard(page, 'ESSA').getByRole('button', { name: 'AWOS' }).click();
  const dialog = page.getByRole('dialog', { name: 'AWOS' });
  await expect(dialog).toContainText('ESSA METAR 271200Z');
  fixtures.setAwosPayload({ raw: 'ESSA METAR 271230Z 25010KT 9999 SCT035', retrievedAt: Date.now() });
  await dialog.getByRole('button', { name: /Refresh/ }).click();
  await expect(dialog).toContainText('ESSA METAR 271230Z');
});

test('NSWC chart can be opened, refreshed, and closed', async ({ page }) => {
  await page.getByRole('button', { name: 'NSWC' }).click();
  const dialog = page.getByRole('dialog', { name: 'NSWC' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'LFV NSWC chart' })).toBeVisible();
  await dialog.getByRole('button', { name: /Refresh/ }).click();
  await page.getByRole('button', { name: 'Close NSWC' }).click();
  await expect(dialog).toHaveCount(0);
});

test('NSWC chart zooms with the browser control-wheel gesture', async ({ page }) => {
  await page.getByRole('button', { name: 'NSWC' }).click();
  const chart = page.getByRole('dialog', { name: 'NSWC' }).getByRole('img', { name: 'LFV NSWC chart' });
  await expect.poll(() => chart.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  const before = await chart.evaluate(image => image.getBoundingClientRect().width);
  const bounds = await chart.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await expect.poll(() => chart.evaluate(image => image.getBoundingClientRect().width)).toBeGreaterThan(before);
});

test('Escape closes the topmost open panel', async ({ page }) => {
  await page.getByRole('button', { name: 'NSWC' }).click();
  await expect(page.getByRole('dialog', { name: 'NSWC' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'NSWC' })).toHaveCount(0);
});
