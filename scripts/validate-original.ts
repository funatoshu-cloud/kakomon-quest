/**
 * 公開データから作った自作問題（content/original/*.json）を検査する。コミットするファイルなので CI でも動く。
 * - スキーマと出典（PLAN.md §6-1）。出題する問題は確認日が必須
 * - ID は geo- / code- で始め、source.kind は original
 * - checked.json の ID が問題に存在する
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseQuestionBank } from '../src/content/load';
import { lintSource } from './validate';

export const ORIGINAL_ID = /^(geo|code)-[a-z0-9-]+$/;

export function checkOriginal(dir: string): { errors: string[]; summary: string[] } {
  const errors: string[] = [];
  const summary: string[] = [];
  const ids = new Set<string>();
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith('.json') && n !== 'checked.json' && n !== 'readings.json')
    .sort()) {
    const parsed = parseQuestionBank(readFileSync(join(dir, f), 'utf8'));
    if (!parsed.ok) {
      errors.push(...parsed.errors.map((e) => `${f}: ${e}`));
      continue;
    }
    for (const q of parsed.bank.questions) {
      if (ids.has(q.id)) errors.push(`${f}: ID が重複: ${q.id}`);
      ids.add(q.id);
      if (!ORIGINAL_ID.test(q.id)) errors.push(`${f}: ${q.id}: ID は geo- か code- で始める`);
      if (q.source.kind !== 'original') errors.push(`${f}: ${q.id}: source.kind は original`);
      if (!q.source.url || !q.source.retrievedAt) errors.push(`${f}: ${q.id}: 出典 URL と取得日が必須`);
      errors.push(...lintSource(q).errors.map((e) => `${f}: ${q.id}: ${e}`));
    }
    const active = parsed.bank.questions.filter((q) => q.status === 'active').length;
    summary.push(
      `${f}: ${parsed.bank.questions.length} 問（active ${active}、確認待ち ${parsed.bank.questions.length - active}）`,
    );
  }
  const checkedPath = join(dir, 'checked.json');
  if (existsSync(checkedPath)) {
    const checked = JSON.parse(readFileSync(checkedPath, 'utf8')) as Record<string, string>;
    for (const [id, date] of Object.entries(checked)) {
      if (!ids.has(id)) errors.push(`checked.json: 問題がない: ${id}`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`checked.json: 日付の形式: ${id}`);
    }
  }
  return { errors, summary };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const { errors, summary } = checkOriginal(join(root, 'content/original'));
  for (const s of summary) console.log(`OK ${s}`);
  for (const e of errors) console.error(`NG ${e}`);
  process.exit(errors.length ? 1 : 0);
}
