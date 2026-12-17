import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [
    ['list'],
    [
      'playwright-coverage-heatmaps/reporter',
      {
        outputDir: './heatmap-report',
        screenshotQuality: 80,
        viewportWidth: 1280,
        viewportHeight: 720,
        heatmapRadius: 30,
        heatmapOpacity: 0.6,
        includeHoverEvents: false,
        normalizeUrlParams: true,
        elementFilter: [],
        expectedRoutes: ['/', '/dashboard.html', '/#/settings', '/profile.html'],
      },
    ],
  ],
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { channel: 'chrome' },
    },
  ],
  webServer: {
    command: 'node app/server.js',
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
  },
});
