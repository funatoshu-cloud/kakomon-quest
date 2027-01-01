/**
 * PDF の1ページを画像にする（content/private/glyphs/<PDF名>-p<ページ>.png）。
 * テキスト化で字が抜けた箇所を、目で見て確かめるために使う。推測で補わない。
 * 使い方: npx tsx scripts/page-image.ts <PDF名> <ページ>... [--scale=2]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '@playwright/test';
import { createServer } from 'vite';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const scale = Number(args.find((a) => a.startsWith('--scale='))?.slice(8) ?? 2);
const [file, ...pages] = args.filter((a) => !a.startsWith('--'));
if (!file || pages.length === 0) throw new Error('PDF 名とページ番号を指定してください');
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0 } });
await server.listen();
const addr = server.httpServer?.address();
const port = typeof addr === 'object' && addr ? addr.port : 0;
const browser = await webkit.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${port}/scripts/specimen/index.html`);
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
  const b64 = readFileSync(join(root, 'content/private/pdf', file)).toString('base64');
  mkdirSync(join(root, 'content/private/glyphs'), { recursive: true });
  for (const p of pages) {
    const url = await page.evaluate(
      ([b, n, s]) =>
        (
          window as unknown as { renderPage: (b: string, n: number, s: number) => Promise<string> }
        ).renderPage(b, n, s),
      [b64, Number(p), scale] as const,
    );
    const name = file.replace(/\.pdf$/i, `-p${p}.png`);
    writeFileSync(join(root, 'content/private/glyphs', name), Buffer.from(url.split(',')[1] ?? '', 'base64'));
    console.log(`glyphs/${name}`);
  }
} finally {
  await browser.close();
  await server.close();
}
