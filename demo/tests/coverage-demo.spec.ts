import { test, expect } from 'playwright-coverage-heatmaps';

test.describe('Orbit demo app coverage', () => {
  test('home interactions and sign-in redirect to dashboard', async ({ trackedPage: page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Home - Orbit Demo');

    await page.click('#cta-explore');
    await expect(page.locator('#home-status')).toHaveText('Dashboard preview opened');
    await page.click('#cta-tour');
    await expect(page.locator('#home-status')).toHaveText('Product tour queued');

    await page.fill('#signin-name', 'Ada Lovelace');
    await page.fill('#signin-email', 'ada@example.com');
    await page.click('#signin-submit');

    await expect(page).toHaveURL(/\/dashboard\.html$/);
    await expect(page).toHaveTitle('Dashboard - Orbit Demo');

    await page.click('#quick-new-task');
    await expect(page.locator('#dashboard-status')).toHaveText('New task created');
  });

  test('dashboard controls and link navigation', async ({ trackedPage: page }) => {
    await page.goto('/?utm_source=newsletter');
    await expect(page).toHaveTitle('Home - Orbit Demo');

    await page.click('#nav-dashboard');
    await expect(page).toHaveTitle('Dashboard - Orbit Demo');

    await page.click('#stat-projects');
    await expect(page.locator('#dashboard-status')).toHaveText('Active projects selected');
    await page.click('#bar-wed');
    await expect(page.locator('#dashboard-status')).toHaveText('Wednesday progress selected');
    await page.click('#refresh-dashboard');
    await expect(page.locator('#dashboard-status')).toHaveText('Dashboard refreshed');
    await page.click('#view-activity-2');
    await expect(page.locator('#dashboard-status')).toHaveText('Opened Q4 roadmap activity');

    await page.click('#nav-projects');
    await expect(page).toHaveTitle('Projects - Orbit Demo');
  });

  test('projects filtering, creation, and query-string grouping', async ({ trackedPage: page }) => {
    await page.goto('/projects.html?view=active');
    await expect(page).toHaveTitle('Projects - Orbit Demo');

    await page.click('#filter-active');
    await expect(page.locator('#projects-status')).toHaveText('Showing active projects');
    await expect(page.locator('.project-card[data-status="completed"]')).toBeHidden();

    await page.click('#filter-completed');
    await expect(page.locator('#projects-status')).toHaveText('Showing completed projects');
    await page.click('#filter-all');

    await page.click('#open-project-2');
    await expect(page.locator('#projects-status')).toHaveText('Opening project 2');

    await page.fill('#project-name', 'Mobile onboarding');
    await page.fill('#project-owner', 'Ada');
    await page.click('#create-project');
    await expect(page.locator('#projects-status')).toHaveText('Created project Mobile onboarding');
    await expect(page.locator('#project-grid')).toContainText('Mobile onboarding');
  });

  test('tasks board, list view, and task actions', async ({ trackedPage: page }) => {
    await page.goto('/tasks.html');
    await expect(page).toHaveTitle('Tasks - Orbit Demo');

    await page.click('#start-task-1');
    await expect(page.locator('#tasks-status')).toHaveText('Started Design onboarding flow');
    await page.click('#complete-task-2');
    await expect(page.locator('#tasks-status')).toHaveText('Completed Build analytics chart');
    await page.click('#archive-task-4');
    await expect(page.locator('#tasks-status')).toHaveText('Archived Draft pricing page copy');
    await page.click('#reopen-task-3');
    await expect(page.locator('#tasks-status')).toHaveText('Reopened Publish demo page');

    await page.click('#tasks-tab-list');
    await expect(page.locator('#tasks-status')).toHaveText('List view selected');
    await page.click('#list-complete-task-2');
    await expect(page.locator('#tasks-status')).toHaveText(
      'Completed Build analytics chart from list'
    );
  });

  test('analytics ranges, metrics, channels, and export', async ({ trackedPage: page }) => {
    await page.goto('/analytics.html');
    await expect(page).toHaveTitle('Analytics - Orbit Demo');

    await page.click('#range-30d');
    await expect(page.locator('#analytics-status')).toHaveText('Range set to Last 30 days');
    await page.click('#metric-conversion');
    await expect(page.locator('#analytics-status')).toHaveText('Conversion rate selected');
    await page.click('#channel-referral');
    await expect(page.locator('#analytics-status')).toHaveText('Referral channel selected');
    await page.click('#inspect-page-3');
    await expect(page.locator('#analytics-status')).toHaveText('Inspecting /dashboard');
    await page.click('#export-csv');
    await expect(page.locator('#analytics-status')).toHaveText('CSV export ready');
  });

  test('workspace SPA routes for general settings and billing', async ({ trackedPage: page }) => {
    await page.goto('/');
    await page.click('#open-workspace');

    await expect(page).toHaveURL(/#\/workspace$/);
    await expect(page).toHaveTitle('Workspace - Orbit Demo');
    await expect(page.locator('#workspace-general-panel')).toBeVisible();

    await page.fill('#workspace-name', 'Orbit Labs');
    await page.click('#toggle-dark-mode');
    await page.click('#save-workspace');
    await expect(page.locator('#workspace-status')).toHaveText('Saved Orbit Labs');
    await page.click('#invite-member');
    await expect(page.locator('#workspace-status')).toHaveText('Invitation sent');

    await page.click('#workspace-tab-billing');
    await expect(page).toHaveURL(/#\/workspace\/billing$/);
    await expect(page).toHaveTitle('Billing - Orbit Demo');
    await expect(page.locator('#workspace-billing-panel')).toBeVisible();

    await page.click('#choose-pro');
    await expect(page.locator('#billing-status')).toHaveText('Pro plan selected');
    await page.click('#download-invoice');
    await expect(page.locator('#billing-status')).toHaveText('Invoice download ready');
  });

  test('redirects, back/forward history, and link navigation', async ({ trackedPage: page }) => {
    await page.goto('/redirect/dashboard');
    await expect(page).toHaveURL(/\/dashboard\.html$/);
    await expect(page).toHaveTitle('Dashboard - Orbit Demo');

    await page.click('#quick-export');
    await expect(page.locator('#dashboard-status')).toHaveText('Summary exported');

    await page.click('#nav-projects');
    await expect(page).toHaveTitle('Projects - Orbit Demo');
    await page.click('#nav-tasks');
    await expect(page).toHaveTitle('Tasks - Orbit Demo');

    await page.goBack();
    await expect(page).toHaveTitle('Projects - Orbit Demo');
    await page.click('#filter-active');
    await expect(page.locator('#projects-status')).toHaveText('Showing active projects');

    await page.goBack();
    await expect(page).toHaveTitle('Dashboard - Orbit Demo');
    await page.goForward();
    await expect(page).toHaveTitle('Projects - Orbit Demo');
  });
});
