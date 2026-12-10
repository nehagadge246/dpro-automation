
import { test, expect, Page } from '@playwright/test';

const BASE_URL =
  process.env.TEST_BASE_URL || 'https://stage.dpro.diabetes.org';

type ImageResponseInfo = {
  status: number;
  statusText: string;
  contentType: string;
  contentLength: string;
  url: string;
};

const pageErrors = new WeakMap<Page, string[]>();
const thirdPartyErrors = new WeakMap<Page, string[]>();
const consoleErrors = new WeakMap<Page, string[]>();
const imageResponses = new WeakMap<Page, Map<string, ImageResponseInfo>>();

function isThirdPartyError(error: string): boolean {
  return (
    error.includes('cdn.cookielaw.org') ||
    error.includes('otBannerSdk.js')
  );
}

function isFirstPartyImage(src: string, pageUrl: string): boolean {
  try {
    const imageUrl = new URL(src, pageUrl);
    const pageOrigin = new URL(pageUrl).origin;

    return (
      imageUrl.origin === pageOrigin &&
      imageUrl.pathname.includes('/sites/dpro/files/') &&
      !/favicon|apple-touch|tracking|pixel|analytics/i.test(
        imageUrl.pathname
      )
    );
  } catch {
    return false;
  }
}

async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const delay = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    let previousHeight = 0;

    for (let i = 0; i < 10; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await delay(400);

      const currentHeight = document.body.scrollHeight;

      if (currentHeight === previousHeight) {
        break;
      }

      previousHeight = currentHeight;
    }

    window.scrollTo(0, 0);
  });
}

async function detectChallenge(page: Page): Promise<boolean> {
  const title = await page.title().catch(() => '');
  const body = await page.locator('body').innerText().catch(() => '');

  return (
    /just a moment/i.test(title) ||
    /checking your browser|verify you are human|access denied/i.test(
      body
    )
  );
}

test.describe('DPRO staging - Homepage', () => {
  test.beforeEach(async ({ page }) => {
    pageErrors.set(page, []);
    thirdPartyErrors.set(page, []);
    consoleErrors.set(page, []);
    imageResponses.set(page, new Map());

    // Capture JavaScript errors before navigation.
    page.on('pageerror', (error) => {
      const message = error.stack || error.message;

      if (isThirdPartyError(message)) {
        thirdPartyErrors.get(page)?.push(message);
      } else {
        pageErrors.get(page)?.push(message);
      }
    });

    // Capture browser console errors separately.
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.get(page)?.push(message.text());
      }
    });

    // Capture actual browser network responses for image requests.
    page.on('response', (response) => {
      const url = response.url();

      if (!url.includes('/sites/dpro/files/')) {
        return;
      }

      const headers = response.headers();

      imageResponses.get(page)?.set(url, {
        status: response.status(),
        statusText: response.statusText(),
        contentType: headers['content-type'] || 'Unknown',
        contentLength: headers['content-length'] || 'Unknown',
        url,
      });
    });

    await page.goto('/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    await page.waitForLoadState('load', {
      timeout: 30000,
    }).catch(() => {
      console.log('Page load event did not complete within 30 seconds.');
    });

    // Do not run homepage assertions against a Cloudflare challenge page.
    test.skip(
      await detectChallenge(page),
      'Homepage is blocked by a staging security challenge.'
    );
  });

  test('homepage has the correct page title', async ({ page }) => {
    await expect(page).toHaveTitle(/Diabetes Professionals/i);
  });

  test('homepage has visible header, main and footer', async ({ page }) => {
    await expect(page.locator('header').first()).toBeVisible();
    await expect(page.locator('main').first()).toBeVisible();
    await expect(page.locator('footer').first()).toBeVisible();
  });

  test('homepage has at least one main heading', async ({ page }) => {
    const headings = page.locator('h1');
    const count = await headings.count();

    expect(count).toBeGreaterThan(0);

    const visibleHeadings: string[] = [];

    for (let i = 0; i < count; i++) {
      const heading = headings.nth(i);

      if (await heading.isVisible()) {
        visibleHeadings.push(
          (await heading.innerText()).trim()
        );
      }
    }

    expect(visibleHeadings.length).toBeGreaterThan(0);

    if (visibleHeadings.length > 1) {
      console.log(
        'ACCESSIBILITY REVIEW - Multiple visible H1 headings:',
        visibleHeadings
      );
    }
  });

  test('all header navigation links have valid href attributes', async ({
    page,
  }) => {
    const links = page.locator('header a');
    const count = await links.count();

    expect(count).toBeGreaterThan(0);

    const invalidLinks: string[] = [];

    for (let i = 0; i < count; i++) {
      const link = links.nth(i);

      if (!(await link.isVisible())) {
        continue;
      }

      const href = await link.getAttribute('href');

      if (!href || !href.trim()) {
        invalidLinks.push(
          (await link.innerText().catch(() => '')).trim() ||
            `Header link ${i + 1}`
        );
      }
    }

    expect(
      invalidLinks,
      'Visible header links must have href attributes.'
    ).toEqual([]);
  });

  test('sample internal homepage links respond correctly', async ({
    page,
  }) => {
    const links = page.locator('main a[href]');
    const count = await links.count();

    const checkedUrls = new Set<string>();
    const failures: string[] = [];
    const inconclusive: string[] = [];

    for (let i = 0; i < count && checkedUrls.size < 5; i++) {
      const link = links.nth(i);

      const href = await link.getAttribute('href');

      if (!href) {
        continue;
      }

      let targetUrl: URL;

      try {
        targetUrl = new URL(href, BASE_URL);
      } catch {
        continue;
      }

      if (targetUrl.origin !== new URL(BASE_URL).origin) {
        continue;
      }

      if (
        targetUrl.pathname.startsWith('/sites/default/files/') ||
        targetUrl.pathname.startsWith('/sites/dpro/files/')
      ) {
        continue;
      }

      if (checkedUrls.has(targetUrl.href)) {
        continue;
      }

      checkedUrls.add(targetUrl.href);

      try {
        const response = await page.request.get(targetUrl.href, {
          timeout: 20000,
        });

        const status = response.status();

        if ([403, 429].includes(status)) {
          inconclusive.push(`${status} - ${targetUrl.href}`);
        } else if (status >= 400) {
          failures.push(`${status} - ${targetUrl.href}`);
        }
      } catch (error) {
        inconclusive.push(
          `Request error - ${targetUrl.href} - ${String(error)}`
        );
      }
    }

    console.log('INTERNAL LINKS CHECKED:', [...checkedUrls]);

    if (inconclusive.length) {
      console.log('INTERNAL LINK CHECK INCONCLUSIVE:', inconclusive);
    }

    expect(
      failures,
      'Internal links returned definite HTTP errors.'
    ).toEqual([]);
  });

  test('all visible content images load properly', async ({ page }) => {
    // Scroll to trigger lazy-loaded images.
    await scrollToBottom(page);
    await page.waitForTimeout(1500);

    const images = await page.locator('img').evaluateAll((elements) => {
      return elements
        .filter((element) => {
          const img = element as HTMLImageElement;
          const rect = img.getBoundingClientRect();
          const style = window.getComputedStyle(img);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            style.opacity !== '0'
          );
        })
        .map((element) => {
          const img = element as HTMLImageElement;

          return {
            src: img.currentSrc || img.src,
            complete: img.complete,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
          };
        });
    });

    const firstPartyImages = images.filter((image) =>
      isFirstPartyImage(image.src, page.url())
    );

    console.log(
      'FIRST-PARTY CONTENT IMAGES FOUND:',
      firstPartyImages.length
    );

    const brokenImages = firstPartyImages.filter(
      (image) =>
        !image.complete ||
        image.naturalWidth === 0 ||
        image.naturalHeight === 0
    );

    if (brokenImages.length > 0) {
      const browserResponses = imageResponses.get(page);

      const diagnostics = [];

      for (const image of brokenImages) {
        const browserResponse = browserResponses?.get(image.src);

        let fallbackResponse: {
          status: number;
          statusText: string;
          contentType: string;
          contentLength: string;
        } | null = null;

        let requestError: string | null = null;

        // Additional diagnostic request. The browser response above
        // remains the primary source of network evidence.
        try {
          const response = await page.request.get(image.src, {
            timeout: 20000,
          });

          const headers = response.headers();

          fallbackResponse = {
            status: response.status(),
            statusText: response.statusText(),
            contentType: headers['content-type'] || 'Unknown',
            contentLength: headers['content-length'] || 'Unknown',
          };
        } catch (error) {
          requestError = String(error);
        }

        diagnostics.push({
          image: image.src,
          browser: {
            complete: image.complete,
            naturalWidth: image.naturalWidth,
            naturalHeight: image.naturalHeight,
          },
          browserNetworkResponse: browserResponse || {
            message:
              'No matching browser response was captured for this image.',
          },
          fallbackHttpResponse: fallbackResponse,
          fallbackRequestError: requestError,
        });
      }

      console.log(
        '\n========== IMAGE HTTP DIAGNOSTICS ==========\n',
        JSON.stringify(diagnostics, null, 2),
        '\n============================================'
      );
    }

    expect(
      brokenImages,
      'Visible first-party content images failed to load. Check IMAGE HTTP DIAGNOSTICS.'
    ).toEqual([]);
  });

  test('all visible content images have alt attributes', async ({
    page,
  }) => {
    const images = await page.locator('img').evaluateAll((elements) => {
      return elements
        .filter((element) => {
          const img = element as HTMLImageElement;
          const rect = img.getBoundingClientRect();
          const style = window.getComputedStyle(img);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== 'none' &&
            style.visibility !== 'hidden'
          );
        })
        .map((element) => {
          const img = element as HTMLImageElement;

          return {
            src: img.currentSrc || img.src,
            alt: img.getAttribute('alt'),
          };
        });
    });

    const firstPartyImages = images.filter((image) =>
      isFirstPartyImage(image.src, page.url())
    );

    const missingAlt = firstPartyImages.filter(
      (image) => image.alt === null
    );

    expect(
      missingAlt,
      'First-party content images must have an alt attribute. Use alt="" for decorative images.'
    ).toEqual([]);
  });

  test('homepage has no horizontal overflow', async ({ page }) => {
    const overflow = await page.evaluate(() => {
      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth,
        bodyWidth: document.body.scrollWidth,
      };
    });

    console.log('HORIZONTAL OVERFLOW CHECK:', overflow);

    expect(
      overflow.documentWidth,
      'Homepage has horizontal overflow.'
    ).toBeLessThanOrEqual(overflow.viewportWidth);
  });

  test('no uncaught first-party JavaScript errors', async ({ page }) => {
    const applicationErrors = pageErrors.get(page) || [];
    const externalErrors = thirdPartyErrors.get(page) || [];
    const browserConsoleErrors = consoleErrors.get(page) || [];

    if (externalErrors.length > 0) {
      console.log(
        'THIRD-PARTY JAVASCRIPT ERRORS (not treated as DPRO application errors):',
        externalErrors
      );
    }

    if (browserConsoleErrors.length > 0) {
      console.log(
        'BROWSER CONSOLE ERRORS:',
        browserConsoleErrors
      );
    }

    expect(
      applicationErrors,
      'Uncaught first-party JavaScript errors were detected.'
    ).toEqual([]);
  });
});
