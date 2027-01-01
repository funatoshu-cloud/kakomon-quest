/**
 * 地名の読み（Wikidata の仮名表記 P1814）を取得する（§6-9）。
 * 対象: 世界遺産・国立公園の表にある名称と都道府県、観光資源の基本リスト（国内）の名所。日本語版 Wikipedia の記事名で引く。
 * 出力: content/original/tables/kana-wikidata.json（公開データ、CC0。コミットする）
 * 使い方: npx tsx scripts/original/fetch-kana.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toHiragana } from '../lib/readings';
import { sparql } from './fetch-wikidata';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const table = (f: string) => join(root, 'content/original/tables', f);

interface Named {
  name: string;
  prefectures: string[];
}

export function placeNames(): string[] {
  const whs = (JSON.parse(readFileSync(table('whs-japan.json'), 'utf8')) as { sites: Named[] }).sites;
  const parks = (JSON.parse(readFileSync(table('parks-japan.json'), 'utf8')) as { parks: Named[] }).parks;
  const names = new Set<string>();
  for (const x of [...whs, ...parks]) {
    names.add(x.name);
    x.prefectures.forEach((p) => names.add(p));
  }
  // 観光資源の基本リスト（国内）の名所（PLAN §6-7）
  const kanko = JSON.parse(readFileSync(table('kanko-base.json'), 'utf8')) as {
    places: { ja: string; area: string }[];
  };
  for (const p of kanko.places) if (p.area === 'jp') names.add(p.ja);
  return [...names].sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = placeNames();
  type Res = { results: { bindings: { title: { value: string }; kana: { value: string } }[] } };
  const bindings: Res['results']['bindings'] = [];
  for (let i = 0; i < names.length; i += 25) {
    const values = names
      .slice(i, i + 25)
      .map((n) => `"${n.replace(/"/g, '\\"')}"@ja`)
      .join(' ');
    const res = (await sparql(`SELECT ?title ?kana WHERE {
      VALUES ?title { ${values} }
      ?article schema:name ?title; schema:isPartOf <https://ja.wikipedia.org/>; schema:about ?item.
      ?item wdt:P1814 ?kana.
    }`)) as Res;
    bindings.push(...res.results.bindings);
  }
  const words: Record<string, string> = {};
  const conflicts: string[] = [];
  for (const b of bindings) {
    const kana = toHiragana(b.kana.value);
    if (!/^[\u3041-\u309f\u30fc]+$/.test(kana)) continue;
    const cur = words[b.title.value];
    if (cur && cur !== kana) conflicts.push(b.title.value);
    else words[b.title.value] = kana;
  }
  const sorted = Object.fromEntries(
    Object.entries(words)
      .filter(([w]) => !conflicts.includes(w))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  writeFileSync(
    table('kana-wikidata.json'),
    JSON.stringify(
      {
        source: {
          name: 'Wikidata（仮名表記 P1814、日本語版 Wikipedia の記事名で照合）',
          url: 'https://query.wikidata.org/',
          retrievedAt: new Date().toISOString().slice(0, 10),
          license: 'CC0 1.0',
        },
        words: sorted,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `名称 ${names.length} 件のうち読みあり ${Object.keys(sorted).length} 件（読みが割れて除外 ${conflicts.length} 件）`,
  );
  console.log(`読みなし: ${names.filter((n) => !(n in sorted)).length} 件`);
}
