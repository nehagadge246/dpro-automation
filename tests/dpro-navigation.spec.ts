
import { test, expect } from '@playwright/test';

const navigationItems = [
  { label: 'Standards of Care', path: '/standards-of-care' },
  { label: 'Meetings', path: '/meetings' },
  { label: 'Clinical Support', path: '/clinical-support' },
  { label: 'Professional Development', path: '/professional-development' },
  { label: 'Journals & Resources', path: '/journals-resources' },
  {
    label: 'Education Recognition Program',
    path: '/education-recognition-program',
  },
  { label: 'Research & Grants', path: '/research-grants' },
  { label: 'Membership', path: '/membership' },
];

test.describe('DPRO staging - Primary navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('header')).toBeVisible();
  });

  for (const item of navigationItems) {
    test(`navigates to ${item.label}`, async ({ page }) => {
      const link = page
        .locator('header')
        .getByRole('link', { name: item.label, exact: true });

      await expect(link).toBeVisible();

      const navigation = page.waitForURL(
        (url) => url.pathname.replace(/\/$/, '') === item.path,
      );

      await link.click();
      await navigation;

await expect(page.locator('main.main-content')).toBeVisible();
      console.log(`Successfully navigated to: ${item.path}`);
    });
  }

  test('primary navigation links have valid internal destinations', async ({
    page,
  }) => {
    for (const item of navigationItems) {
      const link = page
        .locator('header')
        .getByRole('link', { name: item.label, exact: true });

      await expect(link).toHaveAttribute('href', item.path);
    }
  });
});
