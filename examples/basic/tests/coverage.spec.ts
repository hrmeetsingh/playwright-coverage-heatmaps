import { test, expect } from 'playwright-coverage-heatmaps';

test.describe('Sample Tasks coverage', () => {
  test('home page interactions', async ({ trackedPage: page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Sample Tasks - Heatmap Demo');

    await page.click('#learn-more');
    await page.click('#explore');
    await expect(page.locator('#activity-status')).toHaveText('Explore clicked');

    await page.fill('#name', 'Ada Lovelace');
    await page.fill('#email', 'ada@example.com');
    await page.fill('#message', 'Hello from the sample project');
    await page.click('#submit-form');
    await expect(page.locator('#form-status')).toContainText('Submitted! Thanks, Ada Lovelace.');
  });

  test('navigates to the dashboard and interacts', async ({ trackedPage: page }) => {
    await page.goto('/');
    await page.click('#nav-dashboard');

    await expect(page).toHaveURL(/\/dashboard\.html$/);
    await expect(page).toHaveTitle('Dashboard - Sample Tasks');

    await page.click('#view-task-1');
    await expect(page.locator('#dashboard-status')).toHaveText('Viewing Prepare launch notes');
    await page.click('#edit-task-1');
    await page.click('#bar-wed');
    await expect(page.locator('#dashboard-status')).toContainText('Selected wed activity');
  });

  test('tracks SPA hash route changes', async ({ trackedPage: page }) => {
    await page.goto('/');
    await page.click('#nav-settings');

    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page).toHaveTitle('Settings - Sample Tasks');
    await expect(page.locator('#settings-view')).toBeVisible();

    await page.click('#toggle-notifications');
    await page.click('#save-settings');
    await expect(page.locator('#settings-status')).toHaveText('Preferences saved');
  });

  test('groups query-string visits with the home page', async ({ trackedPage: page }) => {
    await page.goto('/?ref=newsletter');
    await expect(page).toHaveTitle('Sample Tasks - Heatmap Demo');

    await page.click('#get-started');
    await expect(page.locator('#activity-status')).toHaveText('Get Started clicked');
  });
});
