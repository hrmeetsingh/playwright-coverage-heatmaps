import { test, expect } from '../src/fixtures';

test.describe('Sample App Coverage', () => {
  test('user explores home page', async ({ trackedPage: page }) => {
    await page.goto('http://localhost:3000');
    expect(page.viewportSize()).toEqual({ width: 1024, height: 768 });
    expect(await page.title()).toContain('Sample App');

    await page.click('text=Learn More');
    await page.click('text=Explore');
    await page.click('text=Get Started');

    await page.fill('#name', 'John Doe');
    await page.fill('#email', 'john@example.com');
    await page.fill('#message', 'This is a test message');
    await page.click('text=Submit');
  });

  test('user navigates to dashboard', async ({ trackedPage: page }) => {
    await page.goto('http://localhost:3000');
    await page.click('text=Dashboard');

    expect(await page.title()).toContain('Dashboard');

    await page.click('text=View');
    await page.click('[class*="bar"]');
    await page.click('text=Edit');
  });

  test('user returns to home and uses form', async ({ trackedPage: page }) => {
    await page.goto('http://localhost:3000');
    await page.click('text=Dashboard');
    await page.click('text=Home');

    expect(await page.title()).toContain('Sample App');

    const buttons = await page.locator('.button').count();
    for (let i = 0; i < Math.min(buttons, 3); i++) {
      await page.locator('.button').nth(i).click();
    }
  });

  test('tracks SPA history route changes', async ({ trackedPage: page }) => {
    await page.goto('http://localhost:3000');
    await page.evaluate(() => {
      history.pushState({}, '', '/#/settings');
    });
    await page.waitForTimeout(100);
    await page.click('text=Get Started');
    expect(page.url()).toContain('/#/settings');
  });
});
