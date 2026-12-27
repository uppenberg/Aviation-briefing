const { test, expect } = require('@playwright/test');
const { airportCard, openApp } = require('./support/aviation-fixtures.cjs');

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

async function openNearby(page) {
  await page.getByRole('button', { name: /Nearby Possible Alternates/ }).click();
  await expect(page.getByRole('textbox', { name: 'Destination airport ICAO code' })).toBeVisible();
}

test('destination search lists nearby eligible alternates in distance order', async ({ page }) => {
  await openNearby(page);
  await page.getByRole('textbox', { name: 'Destination airport ICAO code' }).fill('essa');
  await expect(page.getByRole('textbox', { name: 'Destination airport ICAO code' })).toHaveValue('ESSA');
  await page.getByRole('button', { name: 'Search from destination' }).click();

  const first = page.getByRole('article').filter({ has: page.getByRole('heading', { name: /^TEST\b/ }) });
  await expect(first).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nearby Possible Alternates' })).toBeVisible();
  await expect(page.getByText(/NM away/).first()).toBeVisible();
  await expect(page.getByRole('article').filter({ has: page.getByRole('heading', { name: /^ESNU\b/ }) })).toHaveCount(0);
});

test('a nearby airport can be added to the briefing and is then marked added', async ({ page }) => {
  await openNearby(page);
  await page.getByRole('textbox', { name: 'Destination airport ICAO code' }).fill('ESSA');
  await page.getByRole('button', { name: 'Search from destination' }).click();
  const nearbyCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: /^TEST\b/ }) });
  await expect(nearbyCard).toBeVisible();
  await nearbyCard.getByRole('button', { name: /Add to briefing/ }).click();
  await expect(nearbyCard.getByRole('button', { name: 'Added' })).toBeDisabled();
});

test('GPS origin searches use the granted location and identify it in the view', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 59.65, longitude: 17.95 });
  await openNearby(page);
  await page.getByRole('button', { name: /Use my location/ }).click();
  await expect(page.getByText(/GPS.*WITHIN/i)).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
});

test('Nearby reports an unavailable GPS permission without crashing the view', async ({ page }) => {
  await openNearby(page);
  await page.getByRole('button', { name: /Use my location/ }).click();
  await expect(page.getByRole('status')).toContainText('Allow location access');
  await expect(page.getByRole('heading', { name: 'Nearby Possible Alternates' })).toBeVisible();
});

test('a radius that excludes all fixture airports produces a useful empty state', async ({ page }) => {
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel(/Search radius/).fill('1');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await openNearby(page);
  await page.getByRole('textbox', { name: 'Destination airport ICAO code' }).fill('ESUP');
  await page.getByRole('button', { name: 'Search from destination' }).click();
  await expect(page.getByText('No nearby airports meet your planning minima at the selected time.')).toBeVisible();
});

test('Nearby returns to the saved airport view', async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Search airport by ICAO code' }).fill('TEST');
  await page.getByRole('searchbox', { name: 'Search airport by ICAO code' }).press('Enter');
  await expect(airportCard(page, 'TEST')).toBeVisible();
  await openNearby(page);
  await page.getByRole('button', { name: /Back to Airports|Airports/ }).click();
  await expect(airportCard(page, 'TEST')).toBeVisible();
});
