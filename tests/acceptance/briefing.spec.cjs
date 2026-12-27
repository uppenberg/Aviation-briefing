const { test, expect } = require('@playwright/test');
const { addAirport, airportCard, goodMetar, goodTaf, openApp } = require('./support/aviation-fixtures.cjs');

let fixtures;
test.beforeEach(async ({ page }) => {
  fixtures = await openApp(page);
});

test('a first-time user can start an empty briefing with the suggested airport', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Your briefing starts here' })).toBeVisible();
  await page.getByRole('button', { name: 'Add ESSA' }).click();
  await expect(airportCard(page, 'ESSA')).toBeVisible();
  await expect(airportCard(page, 'ESSA')).toContainText('METAR');
  await expect(airportCard(page, 'ESSA')).toContainText('TAF');
});

test('Open ForeFlight exposes the expected external app link', async ({ page }) => {
  const action = page.getByRole('button', { name: 'Open ForeFlight' });
  await expect(action).toBeVisible();
  expect(await action.getAttribute('href')).toBe('foreflightmobile://');
});

test('ICAO search normalizes lowercase, adds an airport, and rejects invalid codes', async ({ page }) => {
  const search = page.getByRole('searchbox', { name: 'Search airport by ICAO code' });
  await search.fill('test');
  await search.press('Enter');
  await expect(airportCard(page, 'TEST')).toBeVisible();

  await search.fill('AB1');
  await search.press('Enter');
  await expect(page.getByRole('status')).toContainText('valid four-letter ICAO');
  await expect(airportCard(page, 'AB1')).toHaveCount(0);
});

test('adding the same airport twice does not create duplicate cards', async ({ page }) => {
  await addAirport(page, 'TEST');
  const search = page.getByRole('searchbox', { name: 'Search airport by ICAO code' });
  await search.fill('TEST');
  await search.press('Enter');
  await expect(page.getByRole('status')).toContainText('already in');
  await expect(airportCard(page, 'TEST')).toHaveCount(1);
});

test('an airport can be removed from a user group and added again', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await card.getByRole('button', { name: 'Remove TEST' }).click();
  await expect(airportCard(page, 'TEST')).toHaveCount(0);
  await addAirport(page, 'TEST');
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('built-in airports can be removed from the personal briefing without disappearing from All Sweden', async ({ page }) => {
  await addAirport(page, 'ESSA');
  await airportCard(page, 'ESSA').getByRole('button', { name: 'Remove ESSA' }).click();
  await expect(airportCard(page, 'ESSA')).toHaveCount(0);

  await page.getByRole('button', { name: 'Open groups' }).click();
  await page.getByRole('tab', { name: 'All Sweden' }).click();
  await expect(airportCard(page, 'ESSA')).toBeVisible();
});

test('selected airports can be grouped, renamed, recolored, and deleted', async ({ page }) => {
  await addAirport(page, 'TEST');
  const card = airportCard(page, 'TEST');
  await card.hover();
  await card.getByRole('checkbox', { name: 'Select TEST' }).check();
  await page.getByRole('button', { name: 'Open groups' }).click();
  page.once('dialog', dialog => dialog.accept('Training'));
  await page.getByRole('button', { name: /Add group/ }).click();
  await expect(page.getByRole('tab', { name: 'Training' })).toBeVisible();
  await expect(airportCard(page, 'TEST')).toBeVisible();

  await page.getByRole('button', { name: 'Rename group Training' }).click();
  await page.getByLabel('Choose color for Training').fill('#336699');
  await page.getByRole('textbox', { name: 'Group name' }).fill('Flight plan');
  await page.getByRole('button', { name: 'Save group name' }).click();
  await expect(page.getByRole('tab', { name: 'Flight plan' })).toBeVisible();

  await page.getByRole('button', { name: 'Rename group Flight plan' }).click();
  await expect(page.getByLabel('Choose color for Flight plan')).toHaveValue('#336699');
  await page.getByRole('textbox', { name: 'Group name' }).press('Escape');
  await page.getByRole('button', { name: 'Delete group Flight plan' }).click();
  await expect(page.getByRole('tab', { name: 'Flight plan' })).toHaveCount(0);
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('an airport may belong to more than one group and cannot be removed from its final user group', async ({ page }) => {
  await addAirport(page, 'TEST');
  await page.getByRole('button', { name: 'Open groups' }).click();
  page.once('dialog', dialog => dialog.accept('Secondary'));
  await page.getByRole('button', { name: /Add group/ }).click();

  await page.getByRole('tab', { name: 'General' }).click();
  const card = airportCard(page, 'TEST');
  await card.hover();
  await card.getByLabel('Manage groups for TEST').click();
  const secondMembership = card.getByLabel('Secondary');
  await secondMembership.focus();
  await page.keyboard.press('Space');
  await expect(card.getByLabel('Secondary')).toBeChecked();
  await page.getByRole('tab', { name: 'Secondary' }).click();
  const secondaryCard = airportCard(page, 'TEST');
  await secondaryCard.hover();
  await secondaryCard.getByLabel('Manage groups for TEST').click();
  await secondaryCard.getByLabel('General').uncheck();

  await secondaryCard.hover();
  await secondaryCard.getByLabel('Manage groups for TEST').click();
  const finalMembership = secondaryCard.getByLabel('Secondary');
  await finalMembership.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('must remain in at least one group');
  await expect(secondaryCard.getByLabel('Secondary')).toBeChecked();
});

test('a created airport group and its membership survive reload', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  await airportCard(page, 'TEST').hover();
  await airportCard(page, 'TEST').getByRole('checkbox', { name: 'Select TEST' }).check();
  await page.getByRole('button', { name: 'Open groups' }).click();
  page.once('dialog', dialog => dialog.accept('Flight plan'));
  await page.getByRole('button', { name: /Add group/ }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Open groups' }).click();
  await page.getByRole('tab', { name: 'Flight plan' }).click();
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('invalid flight time input is rejected and Clear resets both times', async ({ page }) => {
  const departure = page.getByLabel('Departure time UTC');
  await departure.fill('29:75');
  await departure.press('Tab');
  await expect(page.getByRole('status')).toContainText('Enter a time as HH or HH:MM');
  await expect(departure).toHaveValue('');

  await departure.fill('13:00');
  await departure.press('Tab');
  await page.getByLabel('Arrival time UTC').fill('14:30');
  await page.getByLabel('Arrival time UTC').press('Tab');
  await page.getByRole('button', { name: 'Clear DEP and ARR times' }).click();
  await expect(departure).toHaveValue('');
  await expect(page.getByLabel('Arrival time UTC')).toHaveValue('');
});

test('manual refresh updates weather and reports completion', async ({ page }) => {
  await addAirport(page, 'TEST');
  const card = airportCard(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  await expect(card).toContainText(goodTaf('TEST'));
  const refresh = page.getByRole('button', { name: /Refresh all/ });
  await expect(refresh).toBeEnabled({ timeout: 15_000 });
  const previousWeatherRequests = fixtures.requests.filter(request => request.service === 'weather').length;
  fixtures.setMetarText('METAR TEST 271201Z 26010KT 9999 SCT035 06/03 Q1009');
  fixtures.setTafText('TAF TEST 271201Z 2712/2812 26010KT 9999 SCT035');

  await refresh.click();
  await expect(card).toContainText('METAR TEST 271201Z');
  await expect(card).toContainText('TAF TEST 271201Z');
  await expect(refresh).toBeEnabled();
  expect(fixtures.requests.filter(request => request.service === 'weather').length).toBeGreaterThan(previousWeatherRequests);
});

test('failed weather refresh keeps the last report visible and marks the failure', async ({ page }) => {
  const card = await addAirport(page, 'TEST');
  await expect(card).toContainText(goodMetar('TEST'));
  fixtures.setWeatherFailure(true);
  await page.getByRole('button', { name: /Refresh all/ }).click();
  await expect(card).toContainText('[ERROR]');
  await expect(card).toContainText(goodMetar('TEST'));
});

test('opening a group changes the visible airport cards', async ({ page }) => {
  await addAirport(page, 'TEST');
  await addAirport(page, 'ZZZZ');
  const zzzzCard = airportCard(page, 'ZZZZ');
  await zzzzCard.hover();
  await zzzzCard.getByRole('checkbox', { name: 'Select ZZZZ' }).check();
  await page.getByRole('button', { name: 'Open groups' }).click();
  page.once('dialog', dialog => dialog.accept('Only ZZZZ'));
  await page.getByRole('button', { name: /Add group/ }).click();
  await expect(airportCard(page, 'ZZZZ')).toBeVisible();
  await expect(airportCard(page, 'TEST')).toHaveCount(0);

  await page.getByRole('tab', { name: 'General' }).click();
  await expect(airportCard(page, 'TEST')).toBeVisible();
});

test('airport card drag reorders the visible group and persists after reload', async ({ page }) => {
  await addAirport(page, 'TEST');
  await addAirport(page, 'ZZZZ');
  const testCard = airportCard(page, 'TEST');
  await testCard.getByRole('button', { name: 'Drag to move TEST' }).dragTo(airportCard(page, 'ZZZZ'));
  await expect(page.getByRole('article').first()).toContainText('ZZZZ');
  await page.reload();
  await expect(page.getByRole('article').first()).toContainText('ZZZZ');
});

test('group tab drag changes the visible group order', async ({ page }) => {
  await page.getByRole('button', { name: 'Open groups' }).click();
  page.once('dialog', dialog => dialog.accept('Group A'));
  await page.getByRole('button', { name: /Add group/ }).click();
  page.once('dialog', dialog => dialog.accept('Group B'));
  await page.getByRole('button', { name: /Add group/ }).click();
  await page.getByLabel('Drag Group A to reorder').dragTo(page.getByLabel('Drag Group B to reorder'));
  const tabs = page.getByRole('tab');
  await expect(tabs.nth(3)).toHaveText('General');
  await expect(tabs.nth(4)).toHaveText('Group B');
  await expect(tabs.nth(5)).toHaveText('Group A');
});
