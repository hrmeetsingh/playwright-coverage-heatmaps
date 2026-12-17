import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['html'],
    [
      './dist/reporter.js',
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
        // forceViewport: false,
        // includeUrls: [],
        // excludeUrls: [],
        // expectedRoutes: ['/', '/dashboard.html'],
        // routeManifest: './routes.json',
        // zip: false,
        // zipPath: '',
      },
    ],
  ],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { channel: 'chrome' },
    },
  ],
  webServer: {
    command: 'node tests/server.js',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
  },
});
