/** content/sample/*.json をスキーマで検査する。 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseQuestionBank } from '../src/content/load';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dir = join(root, 'content/sample');
let failed = false;

for (const name of readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'readings.json')) {
  const result = parseQuestionBank(readFileSync(join(dir, name), 'utf8'));
  if (result.ok) {
    const byFormat: Record<string, number> = {};
    for (const q of result.bank.questions) byFormat[q.format] = (byFormat[q.format] ?? 0) + 1;
    console.log(`OK ${name}: ${result.bank.questions.length} 問`, byFormat);
  } else {
    failed = true;
    console.error(`NG ${name}`);
    for (const e of result.errors) console.error(`  ${e}`);
  }
}
process.exit(failed ? 1 : 0);
