const { test, expect } = require('@playwright/test');
const { addAirport, airportCard, belowMinimaTaf, goodMetar, goodTaf, openApp } = require('./support/aviation-fixtures.cjs');

let fixtures;
test.beforeEach(async ({ page }) => {
  fixtures = await openApp(page);
});

test('airport cards display current METAR and TAF from the configured weather provider', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  await expect(card.getByRole('button', { name: /Explain weather colors/ }).first()).toBeVisible();
});

test('a TAF that does not meet the minima explains why it is not a possible alternate', async ({ page }) => {
  await addAirport(page, 'TEST');
  fixtures.setTafText(belowMinimaTaf('TEST'));
  await page.getByRole('button', { name: /Refresh all/ }).click();
  await expect(airportCard(page, 'TEST')).toContainText(/Planning minima not met/i);
  expect(fixtures.requests.some(request => request.service === 'weather' && request.product === 'taf')).toBe(true);
});

test('selecting a flight window updates the visible assessment explanation', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  const departure = page.getByLabel('Departure time UTC');
  const arrival = page.getByLabel('Arrival time UTC');
  await departure.fill('13:00');
  await departure.blur();
  await expect(page.getByText(/TAF periods overlapping 13:00.*16:00 UTC/)).toBeVisible();
  await arrival.fill('15:00');
  await arrival.blur();
  await expect(page.getByText(/TAF periods overlapping 13:00.*15:00 UTC/)).toBeVisible();
  await page.reload();
  await expect(departure).toHaveValue('13:00');
  await expect(arrival).toHaveValue('15:00');
});

test('runway wind expands into headwind and crosswind guidance', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await card.getByRole('button', { name: /Show runway wind/ }).first().click();
  await expect(card.getByText(/RWY 18/)).toBeVisible();
  await expect(card.getByText(/HW|TW/).first()).toBeVisible();
  await expect(card.getByText(/XW/).first()).toBeVisible();
});

test('recent METAR history can be opened and closed', async ({ page }) => {
  await addAirport(page, 'TEST');
  fixtures.setMetarText(`${goodMetar('TEST')}\nMETAR TEST 271100Z 22008KT 9999 SCT040 04/01 Q1007`);
  const card = airportCard(page, 'TEST');
  await card.getByRole('button', { name: 'History' }).click();
  await expect(card.getByText(/271100Z/)).toBeVisible();
  await card.getByRole('button', { name: 'History' }).click();
  await expect(card.getByRole('button', { name: 'History' })).toHaveAttribute('aria-expanded', 'false');
});

test('a provider response without a current TAF is shown as unavailable, not as a request error', async ({ page }) => {
  fixtures.setTafText('');
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText('No TAF available.');
  await expect(card).not.toContainText('[ERROR]');
});

test('resuming the app reuses fresh saved weather without another provider request', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  const weatherRequestsBeforeResume = fixtures.requests.filter(request => request.service === 'weather').length;

  await page.evaluate(() => {
    window.__advanceAviationTestTime(5 * 60 * 1000);
    return new Promise((resolve, reject) => {
      const refreshButton = document.getElementById('refresh-all');
      let refreshStarted = false;
      const observer = new MutationObserver(records => {
        for (const record of records) {
          if (record.attributeName !== 'disabled') continue;
          if (record.oldValue === null) refreshStarted = true;
          else if (refreshStarted) {
            observer.disconnect();
            resolve();
            return;
          }
        }
      });
      observer.observe(refreshButton, { attributes: true, attributeFilter: ['disabled'], attributeOldValue: true });
      document.dispatchEvent(new Event('visibilitychange'));
      setTimeout(() => {
        observer.disconnect();
        reject(new Error('Returning to the foreground did not finish a refresh cycle.'));
      }, 10_000);
    });
  });

  expect(fixtures.requests.filter(request => request.service === 'weather').length).toBe(weatherRequestsBeforeResume);
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
});

test('an older provider report cannot replace the newer visible METAR', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  const previousMetarRequests = fixtures.requests.filter(request => request.service === 'weather' && request.product === 'metar').length;
  fixtures.setMetarText('METAR TEST 271130Z 22008KT 9999 SCT040 04/01 Q1007');

  await page.reload();
  await expect.poll(() => fixtures.requests.filter(request => request.service === 'weather' && request.product === 'metar').length).toBeGreaterThan(previousMetarRequests);
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  await expect(card).toContainText(goodMetar('TEST'));
});

test('a stale provider METAR is rejected while the saved report remains visible', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  const previousMetarRequests = fixtures.requests.filter(request => request.service === 'weather' && request.product === 'metar').length;
  fixtures.setMetarText('METAR TEST 271000Z 18005KT 9999 SCT040 04/01 Q1007');

  await page.reload();
  await expect.poll(() => fixtures.requests.filter(request => request.service === 'weather' && request.product === 'metar').length).toBeGreaterThan(previousMetarRequests);
  await expect(page.getByRole('button', { name: /Refresh all/ })).toBeEnabled({ timeout: 15_000 });
  await expect(card).toContainText(goodMetar('TEST'));
});
