/**
 * 正解表の PDF を、文字の位置から列に分けて読む。
 * 列は左から 業法・約款・国内・海外（海外は2列あることがある）。
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { toHalfWidth, type AnswerTable, type SubjectKey } from './parse';
import { PDFJS_DIR } from './pdf';

interface Tok {
  x: number;
  y: number;
  s: string;
}

export function answerTableFromTokens(tokens: Tok[]): AnswerTable {
  const table: AnswerTable = { gyoho: new Map(), yakkan: new Map(), kokunai: new Map(), kaigai: new Map() };
  // 行ごとに並べ、各行を「問」で区切る
  const rows = new Map<number, Tok[]>();
  for (const t of tokens) {
    const key = [...rows.keys()].find((y) => Math.abs(y - t.y) < 3) ?? t.y;
    rows.set(key, [...(rows.get(key) ?? []), t]);
  }
  const cells: { x: number; y: number; text: string }[] = [];
  for (const [y, toks] of rows) {
    toks.sort((a, b) => a.x - b.x);
    let cur: { x: number; y: number; text: string } | null = null;
    for (const t of toks) {
      if (/^\s*問/.test(t.s) || (t.s.includes('問') && !cur)) {
        if (cur) cells.push(cur);
        cur = { x: t.x, y, text: '' };
      }
      if (cur) cur.text += t.s;
    }
    if (cur) cells.push(cur);
  }
  const answerCells = cells
    .map((c) => ({
      ...c,
      m: /問\s*(\d+)\s*[.．]\s*((?:[a-d]\s*[.．]?\s*)+)$/.exec(toHalfWidth(c.text).trim()),
    }))
    .filter((c) => c.m);
  // x の近いものを列にまとめる
  const xs = [...new Set(answerCells.map((c) => Math.round(c.x)))].sort((a, b) => a - b);
  const columns: number[][] = [];
  for (const x of xs) {
    const last = columns.at(-1);
    if (last && x - (last.at(-1) ?? 0) < 25) last.push(x);
    else columns.push([x]);
  }
  if (columns.length < 4 || columns.length > 5)
    throw new Error(`正解表の列が ${columns.length} 列（4〜5 列を想定）`);
  const subjects: SubjectKey[] = ['gyoho', 'yakkan', 'kokunai', 'kaigai', 'kaigai'];
  for (const c of answerCells) {
    const col = columns.findIndex((xsInCol) => xsInCol.includes(Math.round(c.x)));
    const subject = subjects[col] as SubjectKey;
    const n = Number(c.m?.[1]);
    if (table[subject].has(n)) throw new Error(`正解表で ${subject} 問${n} が重複`);
    table[subject].set(
      n,
      [...(c.m?.[2] ?? '').matchAll(/[a-d]/g)].map((x) => x[0]),
    );
  }
  // 記号のない設問（全員正解など）は空の正解として残す。呼び出し側で needs_review や void にする
  for (const s of Object.keys(table) as SubjectKey[]) {
    const max = Math.max(0, ...table[s].keys());
    for (let n = 1; n <= max; n++) if (!table[s].has(n)) table[s].set(n, []);
  }
  return table;
}

export async function readAnswerPdf(data: Uint8Array): Promise<AnswerTable> {
  const task = getDocument({ data, cMapUrl: PDFJS_DIR + 'cmaps/', cMapPacked: true, verbosity: 0 });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const content = await page.getTextContent();
  const tokens: Tok[] = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    tokens.push({ x: it.transform[4] as number, y: it.transform[5] as number, s: it.str });
  }
  await task.destroy();
  return answerTableFromTokens(tokens);
}
