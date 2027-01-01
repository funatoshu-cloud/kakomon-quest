/**
 * content/private/questions/*.json を検査し、通ったものを content/private/dist/ に書き出す。
 * PLAN.md §6 の規則のうち、機械的に確かめられるものを検査する。
 * 画面には件数と問題 ID だけを出し、問題文は表示しない。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseQuestionBank } from '../src/content/load';
import { withReadings } from './readings';
import type { Question, QuestionBank } from '../src/content/schema';

/**
 * 現在も正しいと確認するまで needs_review にするグループ（PLAN.md §10）。
 * 例外: 過去問は試験の法令基準日（lawBasisDate）を表示すれば出題してよい（§15 決定15）。
 * JR・国内航空は assemble の hold で needs_review にする。
 */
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
    q.explanation.status !== 'verified' &&
    !q.lawBasisDate
  ) {
    errors.push('運賃・料金・出入国は、法令基準日を付けるか確認するまで needs_review');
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

/** 法令・告示の原文。条項 ID → 本文（content/law/*.json の clauses を合わせたもの） */
export type LawIndex = ReadonlyMap<string, string>;

/**
 * 出典の検査（PLAN.md §6-1、§6-3）。
 * - 過去問: 取得日が必須。確認日がない問題は notes に数える（本人の照合待ち）
 * - 過去問以外の active: 出典 URL、取得日、確認日が必須
 *   （ボス用で生成器が作った問題は本人が戦う前に見ないので、確認日は不要。検査は自動だけ。PLAN §15 決定13）
 * - 原文から作った問題: 引用が必須で、条項の本文にそのまま含まれること
 */
export function lintSource(q: Question, law: LawIndex = new Map()): { errors: string[]; unchecked: boolean } {
  const errors: string[] = [];
  const s = q.source;
  if (s.kind === 'past') {
    if (!s.retrievedAt) errors.push('過去問は source.retrievedAt（取得日）が必須');
  } else if (q.status === 'active') {
    const autoChecked = q.pool !== 'practice' && s.method === 'generator';
    for (const key of autoChecked
      ? (['url', 'retrievedAt'] as const)
      : (['url', 'retrievedAt', 'checkedAt'] as const)) {
      if (!s[key]) errors.push(`出題する自作問題は source.${key} が必須`);
    }
  }
  if (s.method === 'fromText') {
    if (!s.citations?.length) errors.push('原文から作った問題は source.citations が必須');
    for (const c of s.citations ?? []) {
      const text = law.get(c.clauseId);
      if (text === undefined) errors.push(`原文がない条項: ${c.clauseId}`);
      else if (!text.includes(c.quote)) errors.push(`引用が原文と一致しない: ${c.clauseId}`);
    }
  }
  return { errors, unchecked: s.kind === 'past' && !s.checkedAt };
}

export function validateBank(
  json: string,
  law: LawIndex = new Map(),
): { bank?: QuestionBank; errors: string[]; unchecked: number } {
  const parsed = parseQuestionBank(json);
  if (!parsed.ok) return { errors: parsed.errors, unchecked: 0 };
  let unchecked = 0;
  const errors = parsed.bank.questions.flatMap((q) => {
    const src = lintSource(q, law);
    if (src.unchecked) unchecked++;
    const own = q.source.kind === 'past' ? lintPastQuestion(q) : [];
    return [...own, ...src.errors].map((e) => `${q.id}: ${e}`);
  });
  return errors.length ? { errors, unchecked } : { bank: parsed.bank, errors: [], unchecked };
}

/** content/law/*.json を読む。形式: { "clauses": { "<条項ID>": "<本文>" } } */
export function loadLaw(dir: string): LawIndex {
  const index = new Map<string, string>();
  if (!existsSync(dir)) return index;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const { clauses } = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { clauses: Record<string, string> };
    for (const [id, text] of Object.entries(clauses)) {
      if (index.has(id)) throw new Error(`条項 ID が重複: ${id}`);
      index.set(id, text);
    }
  }
  return index;
}

function main(): void {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const inDir = join(root, 'content/private/questions');
  const outDir = join(root, 'content/private/dist');
  mkdirSync(outDir, { recursive: true });
  const law = loadLaw(join(root, 'content/law'));
  let failed = false;
  for (const f of readdirSync(inDir)
    .filter((n) => n.endsWith('.json'))
    .sort()) {
    const { bank, errors, unchecked } = validateBank(readFileSync(join(inDir, f), 'utf8'), law);
    if (!bank) {
      failed = true;
      console.error(`NG ${f}`);
      for (const e of errors) console.error(`  ${e}`);
      continue;
    }
    writeFileSync(
      join(outDir, f),
      JSON.stringify(withReadings(bank, join(root, 'content/private/readings.json')), null, 2) + '\n',
    );
    const count = (k: string) => bank.questions.filter((q) => q.status === k).length;
    console.log(
      `OK ${f}: ${bank.questions.length} 問（active ${count('active')}, needs_review ${count('needs_review')}, void ${count('void')}、本人の照合待ち ${unchecked}）`,
    );
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
