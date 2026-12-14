import { expect, type Page } from '@playwright/test';

export async function selectTheme(page: Page, theme: 'light' | 'dark') {
  const label = theme === 'dark' ? 'Midnight' : 'Blue';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await page.getByRole('button', { name: `Theme: ${label}. Click to switch.`, exact: true }).count()) break;
    const toggle = page.getByRole('button', { name: /^Theme: .*Click to switch\.$/ });
    await toggle.focus();
    await expect(toggle).toBeFocused();
    await toggle.press('Enter');
  }
  await expect(page.getByRole('button', { name: `Theme: ${label}. Click to switch.`, exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
  // The heading can reach its new colour before inherited text and page paint.
  // Require the body paint to reach its declared tokens and the root canvas to
  // remain opaque across successive independent observations before taking images.
  // Linux WebKit color-manages the root canvas independently, so its RGB channels are not a
  // reliable token comparison even though the selected theme class is correct.
  // Resolve both tokens through the same CSS engine as the body. Canvas
  // fillStyle uses a separate parser and silently ignores invalid assignments.
  let lastSample: unknown = 'No completed browser sample';
  let completed = 0;
  let consecutive = 0;
  try {
    await expect.poll(async () => {
      // Keep each browser observation synchronous: headless WebKit can stop
      // delivering animation frames on complex pages, leaving an async
      // page.evaluate pending for the whole poll timeout. The outer poll owns
      // scheduling and the same paint assertions must pass three times in a row.
      const sample = await page.evaluate(() => {
        const root = document.documentElement;
        const probe = document.createElement('div');
        probe.style.cssText = 'all:initial;position:fixed;visibility:hidden;pointer-events:none;color:hsl(var(--foreground));background-color:var(--page-bg-base)';
        document.body.appendChild(probe);
        try {
          const tokens = getComputedStyle(root);
          const fg = tokens.getPropertyValue('--foreground').trim();
          const bg = tokens.getPropertyValue('--page-bg-base').trim();
          if (!CSS.supports('color', 'hsl(' + fg + ')') || !CSS.supports('background-color', bg)) {
            return { invalidTokens: [fg, bg] };
          }
          const expected = getComputedStyle(probe);
          const body = getComputedStyle(document.body);
          const canvas = tokens.backgroundColor;
          const opaque = /^rgb\([\d.,\s]+\)$/.test(canvas);
          if (body.color !== expected.color || body.backgroundColor !== expected.backgroundColor || !opaque) {
            return {
              foreground: [body.color, expected.color],
              background: [body.backgroundColor, expected.backgroundColor],
              canvas,
            };
          }
          return true;
        } finally {
          probe.remove();
        }
      });
      lastSample = sample;
      completed += 1;
      consecutive = sample === true ? consecutive + 1 : 0;
      return consecutive >= 3;
    }, { message: 'Body text and html/body backgrounds have settled to the selected theme' }).toEqual(true);
  } catch (error) {
    console.error('Theme settlement failure', JSON.stringify({ theme, completed, consecutive, lastSample }));
    throw error;
  }
}
