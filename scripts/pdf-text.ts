/**
 * content/private/pdf/*.pdf のテキストを content/private/text/*.txt に書き出す。
 * 位置情報から行を組み立て、ページごとに "=== page N ===" を入れる。
 * 画面には件数だけを出し、本文は表示しない。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const PDFJS_DIR = fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url));

interface Item {
  str: string;
  x: number;
  y: number;
}

export async function pdfToText(data: Uint8Array): Promise<{ text: string; pages: number }> {
  const task = getDocument({
    data,
    useSystemFonts: true,
    // 日本語の PDF は CMap が必要
    cMapUrl: PDFJS_DIR + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: PDFJS_DIR + 'standard_fonts/',
  });
  const doc = await task.promise;
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const it of content.items) {
      if (!('str' in it) || it.str === '') continue;
      items.push({ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number });
    }
    // y の近いものを同じ行にまとめる（上から下、左から右）
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: Item[][] = [];
    for (const it of items) {
      const last = lines[lines.length - 1];
      const head = last?.[0];
      if (last && head && Math.abs(head.y - it.y) < 3) last.push(it);
      else lines.push([it]);
    }
    out.push(`=== page ${p} ===`);
    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      out.push(line.map((i) => i.str).join(''));
    }
  }
  const pages = doc.numPages;
  await task.destroy();
  return { text: out.join('\n') + '\n', pages };
}

async function main(): Promise<void> {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const inDir = join(root, 'content/private/pdf');
  const outDir = join(root, 'content/private/text');
  mkdirSync(outDir, { recursive: true });
  const files = readdirSync(inDir).filter((f) => f.toLowerCase().endsWith('.pdf'));
  if (files.length === 0) {
    console.error(`PDF がありません: content/private/pdf/`);
    process.exit(1);
  }
  for (const f of files.sort()) {
    const { text, pages } = await pdfToText(new Uint8Array(readFileSync(join(inDir, f))));
    const name = basename(f, '.pdf') + '.txt';
    writeFileSync(join(outDir, name), text);
    console.log(`${f}: ${pages} ページ, ${text.length} 文字 → text/${name}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
