/**
 * 令和4〜6年度の過去問テキストから、空港・都市コード（3文字）を集める。
 * 結果は content/private/public/past-codes.json に置く（コミットしない）。令和7・8年度は使わない（CLAUDE.md）。
 * コードとして数えるのは、かっこ内「（LIM）」「(TAO)」と、区切り「−」「/」「、」の間に置かれた3文字だけ。
 * 使い方: npx tsx scripts/original/past-codes.ts
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const textDir = join(root, 'content/private/text');
/** 令和4〜6年度（2022〜2024）の問題と資料編だけ。正解表は除く */
export const PAST_FILES = /^(2022|2023|2024)_eqq/;

const CODE = /(?<=[（(−\-/、・] ?)([A-Z]{3})(?= ?[）)−\-/、・]|$)/gm;
/** 運賃計算などの用語で、コードではない3文字（空港コードと重なるものもある） */
export const NOT_CODES = new Set([
  'TPM',
  'MPM',
  'NUC',
  'ROE',
  'HIP',
  'OAG',
  'VIP',
  'ANA',
  'LOT',
  'HST',
  'ETA',
  'JPY',
  'USD',
  'EUR',
]);

export function pastCodes(texts: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of texts) {
    for (const m of t.matchAll(CODE)) {
      const c = m[1] as string;
      if (!NOT_CODES.has(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }
  return counts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = readdirSync(textDir).filter((f) => PAST_FILES.test(f));
  const counts = pastCodes(files.map((f) => readFileSync(join(textDir, f), 'utf8')));
  const out = join(root, 'content/private/public/past-codes.json');
  writeFileSync(
    out,
    JSON.stringify({ files, codes: Object.fromEntries([...counts].sort()) }, null, 1) + '\n',
  );
  console.log(
    `${files.length} ファイルから ${counts.size} 個の3文字を集めた（照合表で空港・都市コードか確かめる）`,
  );
}
