import { test as base } from '@playwright/test';
import { createTrackedTest } from 'playwright-coverage-heatmaps';

export const test = createTrackedTest(
  base.extend<{ testUser: string }>({
    testUser: async ({}, use) => {
      await use('Ada Lovelace');
    },
  })
);

export { expect } from '@playwright/test';
