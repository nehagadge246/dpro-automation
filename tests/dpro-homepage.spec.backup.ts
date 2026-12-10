
import { test, expect, Page } from '@playwright/test';

/**
 * Scroll through the page to trigger lazy-loaded content.
 */
async function scrollToBottom(page: Page) {
  await page.evaluate(async () => {
    const step = Math.max(window.innerHeight - 100, 300);
    const height = document.body.scrollHeight;

    for (let y = 0; y < height; y += step) {
      window.scrollTo(0, y);

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    }

    window.scrollTo(0, 0);
  });
}

/**
 * Check internal links in small batches to avoid overwhelming staging.
 */
async function checkInternalLinks(page: Page) {
  const links = await page.locator('a[href]').evaluateAll((anchors) => {
    return anchors
      .map((anchor) => (anchor as HTMLAnchorElement).href)
      .filter(Boolean);
  });

  const baseURL = new URL(page.url());
  const internalLinks = [
    ...new Set(
      links.filter((href) => {
        try {
          const url = new URL(href);

          return (
            url.origin === baseURL.origin &&
            !['mailto:', 'tel:', 'javascript:'].includes(url.protocol)
          );
        } catch {
          return false;
        }
      }),
    ),
  ];

  const failures: {
    url: string;
    status?: number;
    error?: string;
  }[] = [];

  // Process five links at a time.
  for (let i = 0; i < internalLinks.length; i += 5) {
    const batch = internalLinks.slice(i, i + 5);

    const results = await Promise.all(
      batch.map(async (url) => {
        try {
          const response = await page.request.get(url, {
            timeout: 10000,
            maxRedirects: 5,
          });

          if (response.status() >= 400) {
            return {
              url,
              status: response.status(),
            };
          }

          return null;
        } catch (error) {
          return {
            url,
            error:
              error instanceof Error
                ? error.message
                : String(error),
          };
        }
      }),
    );

    failures.push(
      ...results.filter(
        (result): result is NonNullable<typeof result> =>
          result !== null,
      ),
    );
  }

  return {
    total: internalLinks.length,
    failures,
  };
}

test.describe('DPRO staging - Homepage', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/', {
      waitUntil: 'domcontentloaded',
    });
  });

  // 1. Verify homepage loads and has the expected title.
  test('page opens and has a title', async ({ page }) => {
    await expect(page).toHaveTitle(/Diabetes Professionals/i);
  });

  // 2. Verify header, main content and footer.
  test('header, main content and footer are visible', async ({
    page,
  }) => {
    await expect(page.locator('header').first()).toBeVisible();
    await expect(page.locator('main').first()).toBeVisible();
    await expect(page.locator('footer').first()).toBeVisible();
  });

  // 3. Verify the page has exactly one H1.
  test('page has exactly one main heading (H1)', async ({ page }) => {
    const headings = await page.locator('h1').evaluateAll((items) =>
      items.map((heading) => ({
        text: heading.textContent?.trim(),
        visible:
          (heading as HTMLElement).getBoundingClientRect().width > 0,
      })),
    );

    const visibleHeadings = headings.filter(
      (heading) => heading.visible,
    );

    console.log(
      'VISIBLE H1 HEADINGS:',
      JSON.stringify(visibleHeadings, null, 2),
    );

    expect(
      visibleHeadings.length,
      `Expected exactly one visible H1 but found ${visibleHeadings.length}: ${visibleHeadings
        .map((heading) => heading.text)
        .join(' | ')}`,
    ).toBe(1);
  });

  // 4. Verify header links have valid destinations.
  test('header links all have a destination', async ({ page }) => {
    const headerLinks = page.locator('header a');

    const count = await headerLinks.count();

    expect(count).toBeGreaterThan(0);

    const missingDestinations = await headerLinks.evaluateAll(
      (anchors) =>
        anchors
          .filter((anchor) => {
            const href = anchor.getAttribute('href');

            return !href || !href.trim();
          })
          .map((anchor) => anchor.textContent?.trim()),
    );

    expect(
      missingDestinations,
      'Some header links do not have an href attribute.',
    ).toEqual([]);
  });

  // 5. Verify internal links do not return HTTP errors.
  test(
    'internal links on page are not broken',
    async ({ page }) => {
      test.setTimeout(120000);

      const result = await checkInternalLinks(page);

      console.log(
        'INTERNAL LINK CHECK:',
        JSON.stringify(
          {
            totalLinksChecked: result.total,
            failedLinks: result.failures,
          },
          null,
          2,
        ),
      );

      expect(
        result.failures,
        `${result.failures.length} internal link(s) failed. Check the test output for URLs and errors.`,
      ).toEqual([]);
    },
  );

  // 6. Verify actual content images load successfully.
  test('all content images load properly', async ({ page }) => {
    await scrollToBottom(page);
    await page.waitForTimeout(1000);

    const imageResults = await page.locator('img').evaluateAll(
      (images) => {
        return images.map((image) => {
          const img = image as HTMLImageElement;

          return {
            src: img.currentSrc || img.src,
            complete: img.complete,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            width: img.getBoundingClientRect().width,
            height: img.getBoundingClientRect().height,
          };
        });
      },
    );

    const trackingPatterns = [
      /adroll/i,
      /doubleclick/i,
      /google-analytics/i,
      /googletagmanager/i,
      /facebook\.com\/tr/i,
      /analytics/i,
    ];

    const contentImages = imageResults.filter((image) => {
      const isTracking = trackingPatterns.some((pattern) =>
        pattern.test(image.src),
      );

      // Ignore tracking pixels and 1x1 invisible images.
      const isTrackingPixel =
        image.width <= 1 || image.height <= 1;

      return !isTracking && !isTrackingPixel;
    });

    const brokenImages = contentImages.filter(
      (image) =>
        !image.complete ||
        image.naturalWidth === 0 ||
        image.naturalHeight === 0,
    );

    console.log(
      'IMAGE CHECK:',
      JSON.stringify(
        {
          totalImages: imageResults.length,
          contentImagesChecked: contentImages.length,
          brokenImages,
        },
        null,
        2,
      ),
    );

    expect(
      brokenImages,
      `${brokenImages.length} content image(s) failed to load.`,
    ).toEqual([]);
  });

  // 7. Verify every image has an alt attribute.
  test('all images have alt text attributes', async ({ page }) => {
    const images = await page.locator('img').evaluateAll((items) => {
      return items.map((image) => ({
        src: (image as HTMLImageElement).src,
        alt: image.getAttribute('alt'),
      }));
    });

    const missingAlt = images.filter(
      (image) => image.alt === null,
    );

    console.log(
      'IMAGE ALT CHECK:',
      JSON.stringify(
        {
          totalImages: images.length,
          missingAlt,
        },
        null,
        2,
      ),
    );

    expect(
      missingAlt,
      `${missingAlt.length} image(s) are missing an alt attribute.`,
    ).toEqual([]);
  });

  // 8. Verify there is no horizontal overflow.
  test('page does not scroll sideways', async ({ page }) => {
    const dimensions = await page.evaluate(() => ({
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
    }));

    console.log('PAGE DIMENSIONS:', dimensions);

    expect(
      dimensions.documentWidth,
      'Horizontal overflow detected on the homepage.',
    ).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
  });

  // 9. Capture and verify uncaught JavaScript errors.
  test('no uncaught JavaScript errors occur during page load', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    // Navigate again after registering listeners so errors during
    // the page load are captured.
    await page.goto('/', {
      waitUntil: 'domcontentloaded',
    });

    await page.waitForTimeout(1500);

    console.log(
      'JAVASCRIPT ERROR CHECK:',
      JSON.stringify(
        {
          uncaughtJavaScriptErrors: pageErrors,
          consoleErrors,
        },
        null,
        2,
      ),
    );

    expect(
      pageErrors,
      'Uncaught JavaScript errors were detected.',
    ).toEqual([]);
  });
});
