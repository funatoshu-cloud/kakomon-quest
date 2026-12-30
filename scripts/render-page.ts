/**
 * PDF の1ページを画像にする（content/private/review/img/。コミットしない）。資料編の表を目で確かめるため。
 * 使い方: npx tsx scripts/render-page.ts <PDF名> <ページ番号>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const [file, pageNo] = process.argv.slice(2);
if (!file || !pageNo) throw new Error('使い方: render-page.ts <PDF名> <ページ番号>');
const doc = await getDocument({ data: new Uint8Array(readFileSync(join(root, 'content/private/pdf', file))) })
  .promise;
const page = await doc.getPage(Number(pageNo));
const viewport = page.getViewport({ scale: 2.5 });
const canvas = createCanvas(viewport.width, viewport.height);
const ctx = canvas.getContext('2d');
ctx.fillStyle = '#fff';
ctx.fillRect(0, 0, viewport.width, viewport.height);
await page.render({
  canvasContext: ctx as unknown as CanvasRenderingContext2D,
  viewport,
  canvas: canvas as never,
}).promise;
mkdirSync(join(root, 'content/private/review/img'), { recursive: true });
const out = join(root, 'content/private/review/img', file.replace(/\.pdf$/i, `-p${pageNo}.png`));
writeFileSync(out, canvas.toBuffer('image/png'));
console.log(out);
