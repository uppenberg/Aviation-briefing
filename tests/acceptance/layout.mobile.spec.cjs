const { test, expect } = require('@playwright/test');
const { addAirport, airportCard, configureWorker, openApp } = require('./support/aviation-fixtures.cjs');

test('briefing controls remain usable in a portrait touch viewport without horizontal overflow', async ({ page }) => {
  await openApp(page);
  await addAirport(page, 'TEST');
  await expect(page.getByRole('button', { name: 'Open groups' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Nearby/ })).toBeVisible();
  await expect(airportCard(page, 'TEST')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('group drawer and settings remain reachable in the portrait touch viewport', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Open groups' }).tap();
  await expect(page.getByRole('heading', { name: 'Groups' })).toBeVisible();
  await page.getByRole('button', { name: 'Close groups' }).tap();
  await page.getByRole('button', { name: 'Open settings' }).tap();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
});

test('AWOS report pinch zoom increases report size on a touch device', async ({ page, context }) => {
  await openApp(page);
  await configureWorker(page);
  await addAirport(page, 'ESSA');
  await airportCard(page, 'ESSA').getByRole('button', { name: 'AWOS' }).tap();
  const report = page.getByRole('dialog', { name: 'AWOS' }).getByText(/ESSA METAR 271200Z/);
  await expect(report).toBeVisible();
  const bounds = await report.boundingBox();
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const input = await context.newCDPSession(page);
  await input.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: centerX - 30, y: centerY },
      { x: centerX + 30, y: centerY }
    ]
  });
  await input.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: centerX - 60, y: centerY },
      { x: centerX + 60, y: centerY }
    ]
  });
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => report.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(14);
});
