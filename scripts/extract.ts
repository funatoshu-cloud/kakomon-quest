/**
 * 抽出テキストから設問と公式の正解を取り出し、content/private/raw/r{年度}-{科目}.json に書く。
 * 画面には件数と形式・配点の集計だけを出し、問題文は表示しない。
 *
 * 使い方: npx tsx scripts/extract.ts <年度> <科目> <問題テキスト> <正解表PDF>
 * 例:     npx tsx scripts/extract.ts 5 gyoho 2023_eqq01.txt 2023_examsogo_correctan.pdf
 * 一部だけ: --only=5-20,25 を付けると、その設問番号だけを出す（出力は r{年度}-{科目}-only.json）
 * 出力名: --out=r4-kokunai-fare のように付けると、その名前で出す（-only を上書きしないため）
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAnswerPdf } from './lib/answers';
import { parseQuestions, SUBJECT_LABEL, type SubjectKey } from './lib/parse';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const [yearArg, subjectArg, qFile, aFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const only = onlyArg
  ? new Set(
      onlyArg
        .slice('--only='.length)
        .split(',')
        .flatMap((r) => {
          const [a, b] = r.split('-').map(Number) as [number, number | undefined];
          return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
        }),
    )
  : undefined;
const year = Number(yearArg);
const subject = subjectArg as SubjectKey;
if (!year || !(subject in SUBJECT_LABEL) || !qFile || !aFile) {
  console.error('使い方: extract.ts <年度> <科目> <問題テキスト> <正解表PDF>');
  process.exit(1);
}
const textDir = join(root, 'content/private/text');
const questions = parseQuestions(readFileSync(join(textDir, qFile), 'utf8'), only && ((no) => only.has(no)));
const answers = (await readAnswerPdf(new Uint8Array(readFileSync(join(root, 'content/private/pdf', aFile)))))[
  subject
];

const problems: string[] = [];
// 取得日: 問題 PDF を保存した日（content/private/pdf/ のファイルの更新日）
const pdfName = qFile.replace(/\.txt$/, '.pdf');
const retrievedAt = statSync(join(root, 'content/private/pdf', pdfName)).mtime.toLocaleDateString('sv-SE', {
  timeZone: 'Asia/Tokyo',
});

const out = questions.map((q) => {
  const answer = answers.get(q.no);
  const ids = q.choices.map((c) => c.id).join('');
  const trueFalse = ids === 'ab' && q.choices.map((c) => c.text).join() === '正しい,誤り';
  if (ids !== 'abcd' && !trueFalse) problems.push(`問${q.no}: 選択肢が a〜d でない（${ids}）`);
  if (!answer || answer.length === 0) problems.push(`問${q.no}: 正解表に正解がない`);
  else if (q.format === 'single' && answer.length !== 1)
    problems.push(`問${q.no}: 一つ選ぶ設問なのに正解が ${answer.length} 件`);
  return {
    id: `r${year}-${subject}-q${q.no}`,
    no: q.no,
    section: q.section,
    format: q.format,
    prompt: q.prompt,
    choices: q.choices,
    answer: answer ?? [],
    points: q.points,
    status: !answer || answer.length === 0 ? 'needs_review' : 'active',
  };
});
const expectedNos = [...answers.keys()].filter((n) => !only || only.has(n)).sort((a, b) => a - b);
const gotNos = out.map((q) => q.no);
if (expectedNos.join() !== gotNos.join()) {
  problems.push(`設問番号が正解表と合わない（問題 ${gotNos.length} 問、正解表 ${expectedNos.length} 問）`);
}

mkdirSync(join(root, 'content/private/raw'), { recursive: true });
const outArg = process.argv.find((a) => a.startsWith('--out='))?.slice('--out='.length);
const file = outArg ? `${outArg}.json` : `r${year}-${subject}${only ? '-only' : ''}.json`;
writeFileSync(
  join(root, 'content/private/raw', file),
  JSON.stringify(
    { exam: '総合旅行業務取扱管理者試験', year, subject, retrievedAt, questions: out },
    null,
    2,
  ) + '\n',
);

const fmt = (k: string) => out.filter((q) => q.format === k).length;
const total = out.reduce((s, q) => s + q.points, 0);
console.log(
  `${file}: ${out.length} 問（一つ選ぶ ${fmt('single')}、すべて選ぶ ${fmt('multi')}）、配点合計 ${total}`,
);
for (const p of problems) console.error(`  要確認: ${p}`);
process.exit(problems.length ? 1 : 0);
