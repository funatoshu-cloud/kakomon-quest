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

/** 問題集ごとの、規則と数（各10問）。種は名前から決める（毎回同じ。前の問題集の ID は変わらない） */
const BANKS: { name: string; prefix: string; plan: [JrRule, number][] }[] = [
  {
    name: 'fare-jr-first10',
    prefix: 'jr-first10',
    plan: [
      ['validity', 2],
      ['validity-date', 1],
      ['child', 2],
      ['student', 2],
      ['stopover', 1],
      ['fare', 2],
    ],
  },
  {
    name: 'fare-jr-express-first10',
    prefix: 'jr-express-first10',
    plan: [
      ['express-season', 2],
      ['express-free', 2],
      ['express-green', 2],
      ['express-child', 2],
      ['express-transfer', 2],
    ],
  },
];

const seedsFor = (prefix: string, rule: JrRule, n: number) => {
  const out: number[] = [];
  for (let i = 0; out.length < n; i++) {
    const s = seedOf(`${prefix}/${rule}/${i}`) % 1_000_000;
    // 学生割引は1問を「ちょうど100km」（種が3の倍数）、もう1問を100km超にする
    if (rule === 'student' && (s % 3 === 0) !== (out.length === 0)) continue;
    // シーズンを使う規則は、同じ問題集の中でシーズンを変える
    const season = (x: number) => jrQuestion(rule, x).prompt.match(/(最繁忙期|繁忙期|閑散期)に/)?.[1];
    if (season(s) && out.some((o) => season(o) === season(s))) continue;
    out.push(s);
  }
  return out;
};

const checkedPath = join(root, 'content/original/checked.json');
const checked = existsSync(checkedPath)
  ? (JSON.parse(readFileSync(checkedPath, 'utf8')) as Record<string, string>)
  : {};
const manifest: { note: string; banks: Record<string, { id: string; checkedAt?: string }[]> } = {
  note: '生成問題の ID の一覧（決定23）。問題は ID から生成器で作り直す。本人が確認した日は checked.json',
  banks: {},
};
mkdirSync(join(root, 'content/private/review'), { recursive: true });
for (const { name, prefix, plan } of BANKS) {
  const questions = plan.flatMap(([rule, n]) =>
    seedsFor(prefix, rule, n).map((seed) => jrQuestion(rule, seed)),
  );
  manifest.banks[name] = questions.map(({ id }) => ({
    id,
    ...(checked[id] ? { checkedAt: checked[id] } : {}),
  }));
  // 照合用ページの入力（検査済みの形）。確認用なので content/private に置く
  const bank = questionBankSchema.parse({ version: 1, contexts: [], questions });
  writeFileSync(join(root, `content/private/review/${name}.json`), JSON.stringify(bank, null, 1));
  console.log(`${name}: ${questions.length} 問（${plan.map(([r, n]) => `${r} ${n}`).join('、')}）`);
}
writeFileSync(join(root, 'content/original/generated.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  'content/original/generated.json を更新。照合用: npx tsx scripts/review.ts content/private/review/<name>.json',
);
