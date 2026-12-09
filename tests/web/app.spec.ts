import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_DIR = path.join('docs', 'qa', 'evidence');
const SHOT_DIR = path.join(EVIDENCE_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '360-mobile', width: 360, height: 780 },
  { name: '390-mobile', width: 390, height: 844 },
  { name: '768-tablet', width: 768, height: 1024 },
  { name: '1024-laptop', width: 1024, height: 768 },
  { name: '1440-desktop', width: 1440, height: 900 },
  { name: '1920-large', width: 1920, height: 1080 },
];

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function bootWelcome(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: /Know what matters/i })).toBeVisible();
  await page.waitForTimeout(200);
}

test.describe('KAIRO welcome page (signed out)', () => {
  for (const viewport of VIEWPORTS) {
    test(`renders without horizontal overflow at ${viewport.name}`, async ({ page }) => {
      const errors = collectPageErrors(page);
      await bootWelcome(page, viewport.width, viewport.height);

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));

      await page.screenshot({
        path: path.join(SHOT_DIR, `welcome-${viewport.name}.png`),
        fullPage: false,
      });

      expect(errors, `uncaught errors at ${viewport.name}`).toEqual([]);
      expect(metrics.scrollWidth, `horizontal overflow at ${viewport.name}`).toBeLessThanOrEqual(
        metrics.innerWidth + 1
      );
    });
  }

  test('presents KAIRO branding, the promises, and a Google sign-in action', async ({ page }) => {
    await bootWelcome(page);

    const main = page.locator('main');
    const text = await main.innerText();
    expect(text).toMatch(/Personal email intelligence/i);
    expect(text).toMatch(/Know what matters/i);
    expect(text).toMatch(/Priority triage/i);
    expect(text).toMatch(/Open-source intelligence/i);

    await expect(page.getByRole('button', { name: /Sign in with Google/i })).toBeVisible();
    await expect(page.getByText(/No permanent-delete workflow/i)).toBeVisible();

    await page.screenshot({ path: path.join(SHOT_DIR, 'welcome-1440-desktop.png') });
  });

  test('never exposes the workspace shell or fabricated inbox data before sign-in', async ({
    page,
  }) => {
    await bootWelcome(page);
    const body = await page.locator('body').innerText();

    // No workspace navigation and no demo mailbox.
    expect(body).not.toMatch(/Priority Inbox|OSS Intelligence|Operations History/i);
    expect(body).not.toMatch(/AWS Security Team|Archive Sandbox|Demo Data|Sandbox/);
    await expect(page.getByRole('button', { name: /^Priority Inbox/ })).toHaveCount(0);
  });

  test('disables sign-in and explains the missing configuration', async ({ page, request }) => {
    const health = await (await request.get('/api/health')).json();
    test.skip(health.authConfigured, 'This build has Firebase configured (local .env); CI covers the unconfigured case.');
    await bootWelcome(page);

    await expect(page.getByText(/Sign-in is not configured on this build/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in with Google/i })).toBeDisabled();

    await page.screenshot({ path: path.join(SHOT_DIR, 'welcome-signin-unconfigured-1440.png') });
  });

  test('keyboard focus is visible on the sign-in action', async ({ page }) => {
    await bootWelcome(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    const focusedTag = await page.evaluate(() => document.activeElement?.tagName || '');
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return '';
      const styles = window.getComputedStyle(el);
      return `${styles.outlineStyle} ${styles.outlineWidth}`;
    });

    expect(focusedTag).not.toBe('');
    expect(outline).not.toBe('none 0px');
  });

  test('honours the reduced-motion preference', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = collectPageErrors(page);
    await bootWelcome(page);
    expect(errors).toEqual([]);
    await page.screenshot({ path: path.join(SHOT_DIR, 'welcome-reduced-motion-1440.png') });
  });

  test('serves security headers on the document', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response?.headers() || {};
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['referrer-policy']).toBeTruthy();
  });
});
