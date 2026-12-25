import { expect, test } from '@playwright/test';

test('ホームが表示され、横スクロールが出ない', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('過去問クエスト');
  await expect(page.getByText('サンプル 12 問')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
