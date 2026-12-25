/**
 * content/private/questions/*.json を検査し、通ったものを content/private/dist/ に書き出す。
 * PLAN.md §6 の規則のうち、機械的に確かめられるものを検査する。
 * 画面には件数と問題 ID だけを出し、問題文は表示しない。
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseQuestionBank } from '../src/content/load';
import type { Question, QuestionBank } from '../src/content/schema';

/** 現在も正しいと確認するまで needs_review にするグループ（PLAN.md §6）。 */
const NEEDS_CURRENT_CHECK = ['kokunai.fare', 'kaigai.fare', 'kaigai.immigration'];
/** 解説で使ってはいけない、選択肢の記号での指し方。 */
const SYMBOL_REF = /(選択肢|肢)\s*[アイウエオ1-4１-４]|[アイウエオ]は(正しい|誤り)|「[アイウエオ]」/;

export function lintPastQuestion(q: Question): string[] {
  const errors: string[] = [];
  if (q.source.kind !== 'past') errors.push('source.kind は past');
  if (!/^r\d{1,2}-[a-z]+(?:-[a-z]+)*-q\d+$/.test(q.id)) errors.push('ID は r{年度}-{科目}-q{番号}');
  if (q.source.year !== undefined && !q.id.startsWith(`r${q.source.year}-`)) {
    errors.push('ID の年度と source.year が違う');
  }
  if (q.source.questionNo !== undefined && !q.id.endsWith(`-q${q.source.questionNo}`)) {
    errors.push('ID の番号と source.questionNo が違う');
  }
  if (
    q.status === 'active' &&
    NEEDS_CURRENT_CHECK.includes(q.category) &&
    q.explanation.status !== 'verified'
  ) {
    errors.push('運賃・料金・出入国は確認するまで needs_review');
  }
  if (q.status === 'active' && q.answer.length === 0) errors.push('正解のない active');
  const texts = [
    q.explanation.keyPoint,
    ...Object.values(q.explanation.perOption),
    ...(q.explanation.steps ?? []),
  ];
  if (texts.some((t) => SYMBOL_REF.test(t))) errors.push('解説で記号（ア、1 など）を使っている');
  for (const [id, reason] of Object.entries(q.explanation.perOption)) {
    if (/^(誤り|正しい)[。.]?$/.test(reason.trim())) errors.push(`理由が言い換えだけ: ${id}`);
  }
  if (q.explanation.status === 'verified' && q.explanation.reference.includes('未確認')) {
    errors.push('参照先が未確認のまま verified');
  }
  return errors;
}

export function validateBank(json: string): { bank?: QuestionBank; errors: string[] } {
  const parsed = parseQuestionBank(json);
  if (!parsed.ok) return { errors: parsed.errors };
  const errors = parsed.bank.questions.flatMap((q) => lintPastQuestion(q).map((e) => `${q.id}: ${e}`));
  return errors.length ? { errors } : { bank: parsed.bank, errors: [] };
}

function main(): void {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const inDir = join(root, 'content/private/questions');
  const outDir = join(root, 'content/private/dist');
  mkdirSync(outDir, { recursive: true });
  let failed = false;
  for (const f of readdirSync(inDir)
    .filter((n) => n.endsWith('.json'))
    .sort()) {
    const { bank, errors } = validateBank(readFileSync(join(inDir, f), 'utf8'));
    if (!bank) {
      failed = true;
      console.error(`NG ${f}`);
      for (const e of errors) console.error(`  ${e}`);
      continue;
    }
    writeFileSync(join(outDir, f), JSON.stringify(bank, null, 2) + '\n');
    const count = (k: string) => bank.questions.filter((q) => q.status === k).length;
    console.log(
      `OK ${f}: ${bank.questions.length} 問（active ${count('active')}, needs_review ${count('needs_review')}, void ${count('void')}）`,
    );
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
