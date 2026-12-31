/**
 * 読み仮名の台帳を作り直し、問題集に読みを入れる（§6-9）。
 * 使い方: npx tsx scripts/readings.ts <台帳.json> <問題集.json>...
 *   自作:   npx tsx scripts/readings.ts content/original/readings.json content/original/geo-first10.json content/original/codes-first10.json
 *   過去問: npx tsx scripts/readings.ts content/private/readings.json content/private/dist/*.json
 * 地名は content/original/tables/kana-wikidata.json（Wikidata）を優先し、ほかは kuromoji の辞書で読む。
 * 報告には件数だけを出す（過去問の語を端末のログに出さない）。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import kuromoji from 'kuromoji';
import { questionBankSchema, type QuestionBank } from '../src/content/schema';
import {
  addReading,
  attachReadings,
  bankTexts,
  emptyStore,
  expandWikidata,
  sortStore,
  wordsFromTokens,
  type ReadingStore,
  type Token,
} from './lib/readings';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

export function loadStore(path: string): ReadingStore {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as ReadingStore) : emptyStore();
}

/** 台帳があれば、問題集に読みを入れる（questions.ts と validate.ts から使う）。 */
export function withReadings(bank: QuestionBank, storePath: string): QuestionBank {
  return existsSync(storePath) ? attachReadings(bank, loadStore(storePath)) : bank;
}

function tokenizer(): Promise<{ tokenize: (s: string) => Token[] }> {
  return new Promise((ok, ng) =>
    kuromoji
      .builder({ dicPath: join(root, 'node_modules/kuromoji/dict') })
      .build((err, t) => (err ? ng(err) : ok(t as unknown as { tokenize: (s: string) => Token[] }))),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [storeArg, ...bankArgs] = process.argv.slice(2);
  if (!storeArg || bankArgs.length === 0) {
    console.error('使い方: npx tsx scripts/readings.ts <台帳.json> <問題集.json>...');
    process.exit(2);
  }
  const store = loadStore(storeArg);
  const before = new Set(Object.keys(store.words));
  const altBefore = Object.values(store.words).filter((r) => r.alt?.length).length;
  const kanaPath = join(root, 'content/original/tables/kana-wikidata.json');
  const wikidata = expandWikidata(
    existsSync(kanaPath)
      ? (JSON.parse(readFileSync(kanaPath, 'utf8')) as { words: Record<string, string> }).words
      : {},
  );
  const t = await tokenizer();

  const banks = bankArgs.map((p) => ({
    p,
    bank: questionBankSchema.parse(JSON.parse(readFileSync(p, 'utf8'))),
  }));
  for (const { bank } of banks) {
    const texts = bankTexts(bank).map((x) => x.text);
    const all = texts.join('\n');
    for (const [word, kana] of Object.entries(wikidata))
      if (all.includes(word)) addReading(store, word, kana, 'wikidata');
    for (const text of texts)
      for (const w of wordsFromTokens(t.tokenize(text))) addReading(store, w.word, w.kana, 'dict');
  }
  writeFileSync(storeArg, JSON.stringify(sortStore(store), null, 2) + '\n');

  for (const { p, bank } of banks) {
    const out = questionBankSchema.parse(attachReadings(bank, store));
    writeFileSync(p, JSON.stringify(out, null, 2) + '\n');
    const draft = out.readings.filter((r) => r.draft).length;
    console.log(`${p}: 読み ${out.readings.length} 語（未確認 ${draft}）`);
  }
  const words = Object.values(store.words);
  console.log(
    `台帳 ${storeArg}: ${words.length} 語（新規 ${words.length - before.size}、Wikidata ${words.filter((r) => r.from === 'wikidata').length}、` +
      `確認済み ${words.filter((r) => r.checkedAt).length}、読みが割れた語 ${words.filter((r) => r.alt?.length).length}（前回 ${altBefore}））`,
  );
}
