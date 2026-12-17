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
      './dist/reporter.js',
      {
        outputDir: './heatmap-report',
        screenshotQuality: 70,
        viewportWidth: 1024,
        viewportHeight: 768,
        heatmapRadius: 24,
        heatmapOpacity: 0.5,
        includeHoverEvents: false,
        normalizeUrlParams: true,
        elementFilter: [],
      },
    ],
  ],
  use: {
    baseURL: 'http://localhost:3000',
    viewport: { width: 1024, height: 768 },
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
    command: 'node tests/server.js',
    url: 'http://localhost:3000',
    reuseExistingServer: false,
  },
});
