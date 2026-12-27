const { test, expect } = require('@playwright/test');
const { addAirport, airportCard, goodMetar, goodTaf, openApp } = require('./support/aviation-fixtures.cjs');

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('settings open and close without changing the saved briefing', async ({ page }) => {
  await addAirport(page, 'TEST');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Force refresh NOTAM' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('an out-of-range nearby radius is rejected without closing settings', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  const radius = page.getByLabel(/Search radius/);
  await radius.fill('0');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  expect(await radius.evaluate(input => input.checkValidity())).toBe(false);
});

test('a valid nearby radius is saved and restored after reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  const radius = page.getByLabel(/Search radius/);
  await radius.fill('150');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByLabel(/Search radius/)).toHaveValue('150');
});

test('the weather-service setting is saved locally and remains available after reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  const workerSuffix = page.getByLabel(/Password|Worker.*suffix/i);
  await workerSuffix.fill('MY-TEST-WORKER');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByLabel(/Password|Worker.*suffix/i)).toHaveValue('my-test-worker');
});

test('an invalid weather-service setting is rejected and leaves settings open', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel(/Password|Worker.*suffix/i).fill('not a valid suffix');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  expect(await page.getByLabel(/Password|Worker.*suffix/i).evaluate(input => input.checkValidity())).toBe(false);
});

test('adding a preset merges its airports and group while keeping existing briefing data', async ({ page }) => {
  await addAirport(page, 'TEST');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByRole('button', { name: /Sveg/ })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: /Sveg/ }).click();
  await page.getByRole('button', { name: 'Open groups' }).click();
  await expect(page.getByRole('tab', { name: 'Sveg' })).toBeVisible();
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('exported backup is a portable JSON file with the public saved-input format', async ({ page }) => {
  await addAirport(page, 'TEST');
  await page.getByRole('button', { name: 'Open settings' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export saved inputs' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^aviation-briefing-inputs-\d{4}-\d{2}-\d{2}\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(backup).toMatchObject({ format: 'aviation-briefing-saved-inputs', version: 1 });
  expect(backup.airports).toContain('TEST');
  expect(Array.isArray(backup.groups)).toBe(true);
});

test('importing a backup replaces saved airports but preserves flight times', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  const departure = page.getByLabel('Departure time UTC');
  const arrival = page.getByLabel('Arrival time UTC');
  await departure.fill('13:00');
  await departure.blur();
  await arrival.fill('15:00');
  await arrival.blur();
  await expect(departure).toHaveValue('13:00');
  await expect(arrival).toHaveValue('15:00');
  await page.getByRole('button', { name: 'Open settings' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: 'flight-inputs.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'aviation-briefing-saved-inputs',
      version: 1,
      airports: ['ZZZZ'],
      groups: [{ id: 'alternate-group', name: 'Alternates', color: '#31566f', airports: ['ZZZZ'] }],
      activeGroup: 'alternate-group',
      nearby: { radiusNm: 80, destinationIcao: 'ESSA' }
    }))
  });
  await expect(airportCard(page, 'ZZZZ')).toBeVisible();
  await expect(airportCard(page, 'TEST')).toHaveCount(0);
  await expect(departure).toHaveValue('13:00');
  await expect(arrival).toHaveValue('15:00');
});

test('invalid backup is rejected without replacing the existing airport', async ({ page }) => {
  await addAirport(page, 'TEST');
  await page.getByRole('button', { name: 'Open settings' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('input[type="file"]').setInputFiles({
    name: 'unsupported-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'unsupported-format', version: 1, airports: [], groups: [] }))
  });
  await expect(page.getByRole('status').filter({ hasText: 'This file is not a supported Aviation Briefing backup.' })).toBeVisible();
  await expect(airportCard(page, 'TEST')).toBeVisible();
});
