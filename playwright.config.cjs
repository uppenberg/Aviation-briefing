const { defineConfig, devices } = require('@playwright/test');
const testPort = Number(process.env.TEST_PORT || 4173);

module.exports = defineConfig({
  testDir: './tests/acceptance',
  testMatch: '**/*.spec.cjs',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: `http://127.0.0.1:${testPort}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block'
  },
  projects: [
    {
      name: 'desktop-chromium',
      testIgnore: ['**/*.mobile.spec.cjs', '**/*.pwa.spec.cjs'],
      use: { ...devices['Desktop Chrome'], browserName: 'chromium' }
    },
    {
      name: 'mobile-chromium',
      testMatch: '**/*.mobile.spec.cjs',
      use: { ...devices['iPhone 13'], browserName: 'chromium' }
    },
    {
      name: 'pwa-chromium',
      testMatch: '**/*.pwa.spec.cjs',
      use: { ...devices['Desktop Chrome'], browserName: 'chromium', serviceWorkers: 'allow' }
    }
  ],
  webServer: {
    command: 'node tests/acceptance/support/static-server.cjs',
    url: `http://127.0.0.1:${testPort}`,
    reuseExistingServer: !process.env.CI,
    timeout: 10_000
  }
});
