/** public/icon.svg から PNG アイコンを作る（WebKit で描画）。使い方: npx tsx scripts/icons.ts */
import { readFileSync } from 'node:fs';
import { webkit } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
const browser = await webkit.launch();
const page = await browser.newPage();
for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0}</style>${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}`,
  );
  await page.screenshot({ path: `public/${name}`, omitBackground: false });
}
await browser.close();
console.log('public/ にアイコンを作成');
