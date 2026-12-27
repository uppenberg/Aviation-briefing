const { test, expect } = require('@playwright/test');
const { installAviationFixtures } = require('./support/aviation-fixtures.cjs');

test('the app shell can be reopened offline after a successful online visit', async ({ page, context }) => {
  await installAviationFixtures(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });

  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle('Aviation Briefing');
  await expect(page.getByRole('searchbox', { name: 'Search airport by ICAO code' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open settings' })).toBeVisible();
});

test('manual update check reports the current version when no update is available', async ({ page }) => {
  await installAviationFixtures(page);
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByText(/You are using the latest available version/)).toBeVisible({ timeout: 20_000 });
});

test('a waiting service-worker update can be installed from the app prompt', async ({ page, context }) => {
  await installAviationFixtures(page);
  const workerV1 = `
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
    self.addEventListener('message', event => {
      if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
    });
  `;
  let serveUpdatedWorker = false;
  await context.route('**/sw.js', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: serveUpdatedWorker ? `${workerV1}\n// release 2` : workerV1
  }));
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
  });

  serveUpdatedWorker = true;
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByRole('alert')).toContainText('A new Aviation Briefing version is ready', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Install update' }).click();
  await expect(page).toHaveTitle('Aviation Briefing', { timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

