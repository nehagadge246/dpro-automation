
import { test, expect } from '@playwright/test';

test.describe('DPRO staging - Responsive homepage layout', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
  });

  test('homepage content is visible and fits the viewport', async ({ page }) => {
    await expect(page.locator('header').first()).toBeVisible();
    await expect(page.locator('main.main-content')).toBeVisible();
    await expect(page.locator('footer').first()).toBeAttached();

    const dimensions = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      viewportHeight: window.innerHeight,
    }));

    console.log('RESPONSIVE VIEWPORT:', dimensions);

    expect(
      dimensions.documentWidth,
      'Homepage should not exceed the viewport width'
    ).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
  });

  test('visible homepage images fit the viewport width', async ({ page }) => {
    const imageResults = await page
      .locator('main.main-content img')
      .evaluateAll((images) => {
        const viewportWidth = document.documentElement.clientWidth;

        const visibleImages = images
          .map((image) => {
            const rect = image.getBoundingClientRect();
            const style = window.getComputedStyle(image);

            const isVisible =
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== 'none' &&
              style.visibility !== 'hidden' &&
              rect.right > 0 &&
              rect.left < viewportWidth;

            if (!isVisible) {
              return null;
            }

            return {
              alt: image.getAttribute('alt'),
              left: Math.round(rect.left),
              right: Math.round(rect.right),
              width: Math.round(rect.width),
            };
          })
          .filter((image) => image !== null);

        const oversizedImages = visibleImages.filter(
          (image) => image.width > viewportWidth + 1
        );

        return {
          viewportWidth,
          visibleImageCount: visibleImages.length,
          oversizedImages,
        };
      });

    console.log('VISIBLE IMAGE RESPONSIVE CHECK:', imageResults);

    expect(
      imageResults.visibleImageCount,
      'Homepage should contain visible content images'
    ).toBeGreaterThan(0);

    expect(
      imageResults.oversizedImages,
      'Visible homepage images should not be wider than the viewport'
    ).toEqual([]);
  });

  test('main content does not create horizontal overflow', async ({ page }) => {
    const dimensions = await page
      .locator('main.main-content')
      .evaluate((main) => ({
        clientWidth: main.clientWidth,
        scrollWidth: main.scrollWidth,
      }));

    console.log('MAIN CONTENT WIDTH:', dimensions);

    expect(
      dimensions.scrollWidth,
      'Main content should not create horizontal overflow'
    ).toBeLessThanOrEqual(dimensions.clientWidth + 1);
  });

});
