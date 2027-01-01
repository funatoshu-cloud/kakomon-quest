/**
 * PDF のページから文字を位置つきで取り出す。
 *
 * 一部の PDF（令和4〜6年度）は、数字を文字コードの対応表がない埋め込みフォントで印字している。
 * pdfjs はその字を制御文字として返すか、符号が空白（09, 0a, 0d など）と同じときは空白として捨てる。
 * ここでは次のようにして、どちらも「未解決の字」として残す。
 * - 制御文字・私用領域の字はそのまま残す
 * - 描画命令で、空白の符号なのに字の幅を持つグリフを数え、テキスト上の同じ幅の隙間に戻す。
 *   ページごとに数が合わなければエラー
 * 未解決の字は、glyphmap.json（見本画像を目で見て作る）で置き換える。
 */
import { getDocument, OPS, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fileURLToPath } from 'node:url';

export const PDFJS_DIR = fileURLToPath(new URL('../../node_modules/pdfjs-dist/', import.meta.url));

export const isUnmapped = (ch: string): boolean => {
  const n = ch.codePointAt(0) ?? 0;
  return n < 0x20 || (n >= 0xe000 && n <= 0xf8ff) || n === 0xfffd;
};
export const codeHex = (ch: string) => (ch.codePointAt(0) ?? 0).toString(16).padStart(2, '0');

export interface PdfItem {
  str: string;
  /**
   * フォントの識別子（例: f13）。同じ名前で符号の割り当てが違うフォントがあるので、名前ではなく実体で分ける。
   * pdfjs の読み込み順で決まるため、必ず openPdf → pageItems を 1 ページ目から順に呼ぶ。
   */
  font: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const WHITESPACE = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20]);
/**
 * 空白扱いされる符号のうち、数字フォントで字に使われうるもの。数字フォントは符号 02 から順に
 * 10 個ほどしか使わないので 0x20 は対象外（全角幅の本物の空白がある）。
 */
// 0x0b・0x0c も pdfjs が空白にする（令和4・6年度の国内実務で、数字の 2 が 0x0b だった）
const HIDDEN_CODES = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d]);

export async function openPdf(
  data: Uint8Array,
): Promise<{ doc: PDFDocumentProxy; close: () => Promise<void> }> {
  const task = getDocument({
    data,
    cMapUrl: PDFJS_DIR + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: PDFJS_DIR + 'standard_fonts/',
    fontExtraProperties: true,
    useSystemFonts: true,
    verbosity: 0,
  });
  const doc = await task.promise;
  return { doc, close: () => task.destroy() };
}

interface Glyph {
  unicode?: string;
  width?: number;
}

/** 位置の決まらなかった字は U+FFFD として行末に置き、呼び出し側で未解決として数える。 */
export async function pageItems(doc: PDFDocumentProxy, pageNo: number): Promise<PdfItem[]> {
  const page = await doc.getPage(pageNo);
  const ops = await page.getOperatorList();
  const fontName = (loaded: string): string => loaded.replace(/^g_d\d+_/, '');

  // 空白の符号なのに字の幅を持つグリフ（描画順）。前後の文字列で位置を確かめる
  const hidden: { font: string; code: number; width: number; before: string; after: string }[] = [];
  const stream: (string | number)[] = []; // 文字、または hidden の番号
  let font = '';
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i] as unknown[];
    if (fn === OPS.setFont) font = String(args[0]);
    if (fn !== OPS.showText) continue;
    for (const g of args[0] as (Glyph | number | null)[]) {
      if (!g || typeof g !== 'object' || !g.unicode) continue;
      const cp = g.unicode.codePointAt(0) ?? 0;
      if (g.unicode.length === 1 && HIDDEN_CODES.has(cp) && (g.width ?? 0) >= 400) {
        stream.push(hidden.length);
        hidden.push({ font: fontName(font), code: cp, width: g.width ?? 0, before: '', after: '' });
      } else if (!WHITESPACE.has(cp)) {
        stream.push(g.unicode);
      }
    }
  }

  const CTX = 4;
  stream.forEach((v, i) => {
    if (typeof v !== 'number') return;
    const h = hidden[v];
    if (!h) return;
    const text = (from: number, to: number) =>
      stream
        .slice(Math.max(0, from), to)
        .filter((x): x is string => typeof x === 'string')
        .join('');
    h.before = text(i - CTX * 3, i).slice(-CTX);
    h.after = text(i + 1, i + 1 + CTX * 3).slice(0, CTX);
  });

  const content = await page.getTextContent();
  const items: PdfItem[] = [];
  for (const it of content.items) {
    if (!('str' in it) || it.str === '') continue;
    items.push({
      str: it.str,
      font: fontName(it.fontName),
      x: it.transform[4] as number,
      y: it.transform[5] as number,
      w: it.width,
      h: Math.abs(it.transform[3] as number) || it.height,
    });
  }
  if (hidden.length === 0) return items;

  // 隙間を探して戻す。隙間 = 次の字の開始 − 直前の字の終わり（空白だけの項目は飛ばす）。
  // 隙間の幅と、前後の文字列の両方が一致する場所だけに戻す
  const squash = (s: string) => s.replace(/\s+/g, '');
  const out: PdfItem[] = [];
  let k = 0;
  let prev: PdfItem | null = null;
  let seen = '';
  for (const [idx, it] of items.entries()) {
    const target = hidden[k];
    if (target && prev && it.str.trim() !== '') {
      const sameLine = Math.abs(prev.y - it.y) < 2;
      const gap = it.x - (prev.x + prev.w);
      const expected = (target.width / 1000) * it.h;
      const ahead = squash(
        items
          .slice(idx, idx + 6)
          .map((x) => x.str)
          .join(''),
      );
      // 前は直前の1文字、後ろは直後の2文字で照合する。テキストの順番は描画順と少し違うことがあるため。
      // 戻した位置は glyph-specimen の見本画像で目で確かめる
      const before = squash(target.before).slice(-1);
      const after = squash(target.after).slice(0, 2);
      const context = seen.endsWith(before) && ahead.startsWith(after);
      // 同じ行なら隙間の幅も一致すること。行頭・行末をまたぐときは前後の文字列だけで決める
      // 字は次の項目の直前に描かれる。表の列の隙間のように広い場合もあるので、上限は設けない
      const fits = sameLine ? gap >= expected * 0.6 : true;
      if (context && fits && before.length === 1 && after.length === 2) {
        out.push({
          str: String.fromCodePoint(target.code),
          font: target.font,
          x: it.x - expected,
          y: it.y,
          w: expected,
          h: it.h,
        });
        k++;
      }
    }
    out.push(it);
    seen = squash(seen + it.str).slice(-40);
    if (it.str.trim() !== '') prev = it;
  }
  if (k !== hidden.length && !process.env.STRICT_HIDDEN) {
    for (const h of hidden.slice(k)) {
      out.push({ str: '\u{FFFD}', font: `unplaced:${h.font}`, x: 0, y: -1, w: 0, h: 0 });
    }
    return out;
  }
  if (k !== hidden.length) {
    const h = hidden[k];
    throw new Error(
      `p.${pageNo}: 空白扱いされた字 ${hidden.length} 個のうち ${k} 個しか位置が決まらない` +
        (process.env.DEBUG_HIDDEN && h
          ? ` 次: ${JSON.stringify({ ...h, before: [...h.before].map(codeHex), after: [...h.after].map(codeHex) })}`
          : ''),
    );
  }
  return out;
}
