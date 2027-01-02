/**
 * JR の運賃・料金の生成問題、最初の10問（決定23）。
 * 生成問題は DB に保存しないので、ここでは問題 ID の一覧（content/original/generated.json）と、
 * 本人が確認するための照合用ページだけを作る。
 *   npx tsx scripts/original/jr-first10.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionBankSchema } from '../../src/content/schema';
import { jrQuestion, type JrRule } from '../../src/domain/generators/jr';
import { seedOf } from '../../src/domain/random';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** 規則ごとの数（計10問）。種は名前から決める（毎回同じ） */
const PLAN: [JrRule, number][] = [
  ['validity', 2],
  ['validity-date', 1],
  ['child', 2],
  ['student', 2],
  ['stopover', 1],
  ['fare', 2],
];

const seedsFor = (rule: JrRule, n: number) => {
  const out: number[] = [];
  for (let i = 0; out.length < n; i++) {
    const s = seedOf(`jr-first10/${rule}/${i}`) % 1_000_000;
    // 学生割引は1問を「ちょうど100km」（種が3の倍数）、もう1問を100km超にする
    if (rule === 'student' && (s % 3 === 0) !== (out.length === 0)) continue;
    out.push(s);
  }
  return out;
};

const ids: string[] = [];
const questions = PLAN.flatMap(([rule, n]) =>
  seedsFor(rule, n).map((seed) => {
    const q = jrQuestion(rule, seed);
    ids.push(q.id);
    return q;
  }),
);

const checkedPath = join(root, 'content/original/checked.json');
const checked = existsSync(checkedPath)
  ? (JSON.parse(readFileSync(checkedPath, 'utf8')) as Record<string, string>)
  : {};
const manifest = {
  note: '生成問題の ID の一覧（決定23）。問題は ID から生成器で作り直す。本人が確認した日は checked.json',
  banks: { 'fare-jr-first10': ids.map((id) => ({ id, ...(checked[id] ? { checkedAt: checked[id] } : {}) })) },
};
writeFileSync(join(root, 'content/original/generated.json'), `${JSON.stringify(manifest, null, 2)}\n`);

// 照合用ページの入力（検査済みの形）。確認用なので content/private に置く
const bank = questionBankSchema.parse({ version: 1, contexts: [], questions });
mkdirSync(join(root, 'content/private/review'), { recursive: true });
const tmp = join(root, 'content/private/review/fare-jr-first10.json');
writeFileSync(tmp, JSON.stringify(bank, null, 1));
console.log(`${questions.length} 問: ${PLAN.map(([r, n]) => `${r} ${n}`).join('、')}`);
console.log(
  'content/original/generated.json を更新。照合用: npx tsx scripts/review.ts content/private/review/fare-jr-first10.json',
);
