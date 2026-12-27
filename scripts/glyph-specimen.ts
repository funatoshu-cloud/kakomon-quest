/**
 * 文字コードの対応表がないグリフ（pdfjs が制御文字や私用領域として返す文字）を、
 * PDF を描画して拡大した見本画像にする。content/private/glyphs/<PDF名>.png に出力。
 * 見本を目で見て content/private/glyphmap.json に対応を書く。推測では書かない。
 *
 * 使い方: npx tsx scripts/glyph-specimen.ts 2023_eqq01.pdf [...]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '@playwright/test';
import { createServer } from 'vite';
import { findUnmapped } from './lib/unmapped';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function main(): Promise<void> {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error('PDF のファイル名を指定してください');
  const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  const addr = server.httpServer?.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${port}/scripts/specimen/index.html`);
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready === true);
    mkdirSync(join(root, 'content/private/glyphs'), { recursive: true });
    for (const f of files) {
      const bytes = readFileSync(join(root, 'content/private/pdf', f));
      const found = await findUnmapped(new Uint8Array(bytes));
      // 同じフォント・同じ文字列は最初の2か所だけ
      const seen = new Map<string, number>();
      const targets = found.filter((t) => {
        const k = `${t.font}|${t.codes.join(' ')}`;
        const n = seen.get(k) ?? 0;
        seen.set(k, n + 1);
        return n < 2;
      });
      targets.sort((a, b) => a.font.localeCompare(b.font) || a.codes.join().localeCompare(b.codes.join()));
      const payload = targets.map((t) => ({
        page: t.page,
        x: t.x,
        y: t.y,
        w: t.w,
        h: t.h,
        label: `${t.font.split('+')[0]} ${t.codes.join(' ')}`,
      }));
      // 読みやすいように 30 行ずつの画像に分ける
      const CHUNK = 30;
      for (let i = 0; i * CHUNK < payload.length; i++) {
        const part = payload.slice(i * CHUNK, (i + 1) * CHUNK);
        const url = await page.evaluate(
          ([b64, ts]) =>
            (
              window as unknown as { renderSpecimen: (b: string, t: unknown) => Promise<string> }
            ).renderSpecimen(b64, ts),
          [bytes.toString('base64'), part] as const,
        );
        const name = f.replace(/\.pdf$/i, `-${i + 1}.png`);
        writeFileSync(
          join(root, 'content/private/glyphs', name),
          Buffer.from(url.split(',')[1] ?? '', 'base64'),
        );
        console.log(`${f}: ${part.length} 件 → glyphs/${name}`);
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

await main();
