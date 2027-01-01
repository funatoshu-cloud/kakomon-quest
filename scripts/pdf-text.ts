/**
 * content/private/pdf/*.pdf のテキストを content/private/text/*.txt に書き出す。
 * 位置情報から行を組み立て、ページごとに "=== page N ===" を入れる。
 * 画面には件数だけを出し、本文は表示しない。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeHex, isUnmapped, openPdf, pageItems, type PdfItem } from './lib/pdf';

/**
 * フォント名 → 符号（16進2桁）→ 文字。見本画像を目で見て作る（scripts/glyph-specimen.ts）。
 * 記号フォントで字が誤って対応している場合は、その字をキーにする（scripts/page-image.ts で確かめる）。
 */
export type GlyphMap = Record<string, Record<string, string>>;

export async function pdfToText(
  data: Uint8Array,
  glyphs: GlyphMap = {},
): Promise<{ text: string; pages: number; missing: string[] }> {
  const missing = new Set<string>();
  const { doc, close } = await openPdf(data);
  const out: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const items: PdfItem[] = (await pageItems(doc, p)).map((it) => ({
      ...it,
      str: [...it.str]
        .map((ch) => {
          if (ch === '\u{FFFD}' && it.font.startsWith('unplaced:')) {
            missing.add(`${it.font}（位置不明）`);
            return ch;
          }
          // 記号フォントの字が別の字になっている場合は、字そのものをキーにして直す（例: 或 → →）
          if (!isUnmapped(ch)) return glyphs[it.font]?.[ch] ?? ch;
          const mapped = glyphs[it.font]?.[codeHex(ch)];
          if (mapped === undefined) {
            missing.add(`${it.font}:${codeHex(ch)}`);
            return '\u{FFFD}';
          }
          return mapped;
        })
        .join(''),
    }));
    // y の近いものを同じ行にまとめる（上から下、左から右）
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: PdfItem[][] = [];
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
  await close();
  return { text: out.join('\n') + '\n', pages, missing: [...missing].sort() };
}

async function main(): Promise<void> {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const inDir = join(root, 'content/private/pdf');
  const outDir = join(root, 'content/private/text');
  mkdirSync(outDir, { recursive: true });
  const only = process.argv.slice(2);
  const glyphPath = join(root, 'content/private/glyphmap.json');
  const glyphMap = existsSync(glyphPath)
    ? (JSON.parse(readFileSync(glyphPath, 'utf8')) as Record<string, GlyphMap>)
    : {};
  const files = readdirSync(inDir).filter(
    (f) => f.toLowerCase().endsWith('.pdf') && (only.length === 0 || only.includes(f)),
  );
  let incomplete = 0;
  if (files.length === 0) {
    console.error(`PDF がありません: content/private/pdf/`);
    process.exit(1);
  }
  for (const f of files.sort()) {
    const { text, pages, missing } = await pdfToText(
      new Uint8Array(readFileSync(join(inDir, f))),
      glyphMap[f],
    );
    const name = basename(f, '.pdf') + '.txt';
    writeFileSync(join(outDir, name), text);
    const note = missing.length ? `  対応表にない符号 ${missing.length} 種（${missing.join(' ')}）` : '';
    if (missing.length) incomplete++;
    console.log(`${f}: ${pages} ページ, ${text.length} 文字 → text/${name}${note}`);
  }
  if (incomplete) {
    console.error(
      `${incomplete} ファイルに未解決の文字（U+FFFD）がある。glyph-specimen で見本を作り glyphmap.json に追加する。`,
    );
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
