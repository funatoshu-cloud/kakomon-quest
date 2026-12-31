/**
 * 抽出結果から、問題文と選択肢だけで解ける設問を選び、新しい raw ファイルにする。
 * 除くもの: 下線部の問題（下線の範囲が抽出で分からない）、写真・図、行程表や本文の①②を参照する問題、
 * 選択肢が3つ未満のもの、ほかのファイルで使った問題（--exclude）。
 * 空欄の枠は抽出で消えるので、助詞（は・には・では・を・の・に・が）や「駅」の直前の空白に空欄の枠を入れる。
 * 画面には問題番号と件数だけを出す。
 *
 * 使い方: npx tsx scripts/pick-plain.ts <出力名> <raw名>... [--exclude=<raw名>,...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const raw = (n: string) => JSON.parse(readFileSync(join(root, 'content/private/raw', `${n}.json`), 'utf8'));
const args = process.argv.slice(2);
const exclude = new Set<string>(
  (
    args
      .find((a) => a.startsWith('--exclude='))
      ?.slice(10)
      .split(',') ?? []
  ).flatMap((n) => raw(n).questions.map((q: { id: string }) => q.id)),
);
const [out, ...names] = args.filter((a) => !a.startsWith('--'));
if (!out || names.length === 0) throw new Error('使い方: pick-plain.ts <出力名> <raw名>...');

const B = '［　　　］';
const HEAD = /^次の空欄に該当するものはどれか。/;
const DEP = /写真|下線部|[①-⑩]|日程|行程|資料|地図|図の/;
let base: Record<string, unknown> | undefined;
const kept: unknown[] = [];
const skipped: string[] = [];
for (const n of names) {
  const r = raw(n);
  base ??= r;
  for (const q of r.questions) {
    const text = q.prompt + q.choices.map((c: { text: string }) => c.text).join('');
    if (exclude.has(q.id)) continue;
    if (DEP.test(text) || q.choices.length < 3 || q.choices.some((c: { text: string }) => !c.text)) {
      skipped.push(q.id);
      continue;
    }
    let prompt: string = q.prompt;
    const edits: string[] = [];
    // 表の見出しだけが問題文の末尾に付いたもの（「都市名 観光ポイント」など）を除く
    const tail = /(?<=[。か])\s*([^\s。、]{1,12}(?:\s+[^\s。、]{1,12}){1,2})$/.exec(prompt);
    if (tail && !/[。]$/.test(prompt)) {
      prompt = prompt.slice(0, tail.index).trimEnd();
      edits.push('表の見出しを除いた');
    }
    if (HEAD.test(prompt)) {
      const head = HEAD.exec(prompt)?.[0] ?? '';
      let body = prompt.slice(head.length);
      const spaces = [...body.matchAll(/(?<=[^ -~]) (?=(?:は|には|では|を|の|に|が|駅)[^ -~])/g)];
      if (spaces.length !== 1) {
        skipped.push(q.id);
        continue;
      }
      const m = spaces[0] as RegExpMatchArray;
      body = body.slice(0, m.index) + B + body.slice((m.index ?? 0) + 1);
      prompt = head + body;
      edits.push('抽出で消えた空欄の枠を、残った空白の位置に入れた');
    }
    kept.push({ ...q, prompt, ...(edits.length ? { edits } : {}) });
  }
}
writeFileSync(
  join(root, 'content/private/raw', `${out}.json`),
  JSON.stringify({ ...base, subject: out, questions: kept }, null, 2) + '\n',
);
const ids = (xs: unknown[]) => xs.map((q) => (q as { id: string }).id.replace(/^r\d+-/, '')).join(' ');
console.log(`${out}: ${kept.length} 問（${ids(kept)}）`);
console.log(`除いた ${skipped.length} 問: ${skipped.map((s) => s.replace(/^r\d+-/, '')).join(' ')}`);
