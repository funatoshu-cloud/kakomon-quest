import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'no-preference' });

test('レッスンの開始で離陸の画面が出て、タップで飛ばせる', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('旅パス');
  await page.getByRole('button', { name: /続ける/ }).click();
  const fx = page.getByRole('status').filter({ hasText: '離陸します' });
  await expect(fx).toBeVisible();
  await fx.click();
  await expect(fx).toHaveCount(0);
  await expect(page.locator('h1.prompt')).toBeVisible();
});

test('離陸の画面は1秒ほどで消える', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /続ける/ }).click();
  await expect(page.getByText('離陸します')).toBeVisible();
  await expect(page.getByText('離陸します')).toHaveCount(0, { timeout: 3000 });
  await expect(page.locator('h1.prompt')).toBeVisible();
});
