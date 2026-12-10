
import { test, expect } from '@playwright/test';

const primaryNavigation = [
  { name: 'Standards of Care', href: '/standards-of-care' },
  { name: 'Meetings', href: '/meetings' },
  { name: 'Clinical Support', href: '/clinical-support' },
  { name: 'Professional Development', href: '/professional-development' },
  { name: 'Journals & Resources', href: '/journals-resources' },
  {
    name: 'Education Recognition Program',
    href: '/education-recognition-program',
  },
  { name: 'Research & Grants', href: '/research-grants' },
  { name: 'Membership', href: '/membership' },
];

test.describe('DPRO staging - Responsive navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
  });

  test('hamburger menu is visible on mobile and tablet', async ({ page }) => {
    const menuButton = page.locator('header button.hamburger-icon');

    await expect(menuButton).toBeVisible();
  });

  test('main navigation is hidden initially and opens on click', async ({
    page,
  }) => {
    const menuButton = page.locator('header button.hamburger-icon');
    const mainNavigation = page.locator(
      'nav[aria-label="Main menu"].block-system-menu-blockmain'
    );

    await expect(menuButton).toBeVisible();
    await expect(mainNavigation).toBeHidden();

    await menuButton.click();

    await expect(mainNavigation).toBeVisible();

    for (const item of primaryNavigation) {
      const link = mainNavigation.getByRole('link', {
        name: item.name,
        exact: true,
      });

      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', item.href);
    }
  });

  test('hamburger menu closes when clicked again', async ({ page }) => {
    const menuButton = page.locator('header button.hamburger-icon');
    const mainNavigation = page.locator(
      'nav[aria-label="Main menu"].block-system-menu-blockmain'
    );

    await menuButton.click();
    await expect(mainNavigation).toBeVisible();

    await menuButton.click();
    await expect(mainNavigation).toBeHidden();
  });

  test('selecting a primary navigation link opens the correct page', async ({
    page,
  }) => {
    const menuButton = page.locator('header button.hamburger-icon');
    const mainNavigation = page.locator(
      'nav[aria-label="Main menu"].block-system-menu-blockmain'
    );

    await menuButton.click();
    await expect(mainNavigation).toBeVisible();

    await mainNavigation
      .getByRole('link', { name: 'Standards of Care', exact: true })
      .click();

    await expect(page).toHaveURL(/\/standards-of-care\/?$/);
    await expect(page.locator('main.main-content')).toBeVisible();
  });

  test('page has no horizontal overflow', async ({ page }) => {
    const dimensions = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
    }));

    expect(
      dimensions.documentWidth,
      `Horizontal overflow detected: ${JSON.stringify(dimensions)}`
    ).toBeLessThanOrEqual(dimensions.viewportWidth);
  });
});
