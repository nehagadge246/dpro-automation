
import { test } from '@playwright/test';

test('Discover DPRO navigation links', async ({ page }) => {
  await page.goto('/', {
    waitUntil: 'domcontentloaded',
  });

  await page.waitForTimeout(3000);

  const navigationLinks = await page.locator('header a:visible').evaluateAll(
    (links) =>
      links.map((link) => ({
        text: link.textContent?.trim().replace(/\s+/g, ' ') || '',
        href: (link as HTMLAnchorElement).href,
      }))
  );

  const mainLinks = await page.locator('main a:visible').evaluateAll(
    (links) =>
      links.map((link) => ({
        text: link.textContent?.trim().replace(/\s+/g, ' ') || '',
        href: (link as HTMLAnchorElement).href,
      }))
  );

  console.log('\n========== DPRO HEADER NAVIGATION ==========');
  console.log(JSON.stringify(navigationLinks, null, 2));

  console.log('\n========== DPRO MAIN CONTENT LINKS ==========');
  console.log(JSON.stringify(mainLinks, null, 2));
});
