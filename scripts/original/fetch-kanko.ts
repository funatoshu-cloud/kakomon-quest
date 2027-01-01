/**
 * 観光資源の基本リスト（PLAN §6-7）の材料を Wikidata から取得し、content/private/public/raw/ に保存する（コミットしない）。
 * 世界遺産（日本）と国立公園は、文化庁・環境省の表（tables.ts）を使う。ここではそれ以外を取る。
 * 使い方: npx tsx scripts/original/fetch-kanko.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sparql as once } from './fetch-wikidata';

/** Wikidata はときどき 500 を返すので、間をおいて3回まで試す */
async function sparql(query: string): Promise<unknown> {
  for (let k = 1; ; k++) {
    try {
      return await once(query);
    } catch (e) {
      if (k >= 3) throw e;
      await new Promise((r) => setTimeout(r, 5000 * k));
    }
  }
}

type Bindings = { results: { bindings: Record<string, { value: string } | undefined>[] } };

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const raw = (f: string) => join(root, 'content/private/public/raw', f);

/** 日本の指定（Wikidata の heritage designation。ID は Wikidata で確かめた） */
export const JP_DESIGNATIONS = {
  Q1139795: '国宝',
  Q26764449: '特別史跡',
  Q94987823: '特別名勝',
  Q96207459: '特別天然記念物',
  Q850649: '重要伝統的建造物群保存地区',
  Q18382798: '日本遺産',
} as const;
/** 国定公園（instance of） */
export const QUASI_PARK = 'Q11832860';

const JP_FIELDS = `?i ?label ?jawiki ?pref ?prefLabel ?links`;
const JP_TAIL = `
  ?i wdt:P131+ ?pref . ?pref wdt:P31 wd:Q50337 .
  ?i wikibase:sitelinks ?links .
  ?i rdfs:label ?label . FILTER(LANG(?label) = "ja")
  OPTIONAL { ?article schema:about ?i ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jawiki }
  ?pref rdfs:label ?prefLabel . FILTER(LANG(?prefLabel) = "ja")`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out: Record<string, unknown> = { retrievedAt: new Date().toISOString().slice(0, 10) };
  for (const [qid, name] of Object.entries(JP_DESIGNATIONS)) {
    // 国宝は座標のある項目だけ取り、建造物かどうかは下の kokuhoBuildings で絞る（一度に絞ると時間切れになる）
    const coord = qid === 'Q1139795' ? '?i wdt:P625 ?c .' : '';
    out[qid] = await sparql(
      `SELECT DISTINCT ${JP_FIELDS} WHERE { ?i wdt:P1435 wd:${qid} . ${coord} ${JP_TAIL} }`,
    );
    console.log(name, (out[qid] as { results: { bindings: unknown[] } }).results.bindings.length);
  }
  // 国宝のうち建造物（architectural structure Q811979 の下位）。美術工芸品を除くのに使う
  out.kokuhoBuildings = await sparql(
    `SELECT DISTINCT ?i WHERE { ?i wdt:P1435 wd:Q1139795 ; wdt:P625 ?c . FILTER EXISTS { ?i wdt:P31/wdt:P279* wd:Q811979 } }`,
  );
  out[QUASI_PARK] = await sparql(
    `SELECT DISTINCT ${JP_FIELDS} WHERE { ?i wdt:P31 wd:${QUASI_PARK} . ${JP_TAIL} }`,
  );
  console.log('国定公園', (out[QUASI_PARK] as { results: { bindings: unknown[] } }).results.bindings.length);
  // 海外の世界遺産（構成資産を除く: 世界遺産 ID が数字だけのもの）。
  // 国から引くと時間切れになるので、まず世界遺産の項目を全部取り、200件ずつ国・名前・サイトリンク数を引く。
  // 国は主要都市の表の国（fetch-wikidata.ts が取得した wikidata-countries.json）に限る
  const isos = new Set(
    (JSON.parse(readFileSync(raw('wikidata-countries.json'), 'utf8')) as Bindings).results.bindings
      .map((b) => b.iso?.value as string)
      .filter((x) => x && x !== 'JP'),
  );
  const items = (
    (await sparql(`SELECT ?i WHERE { ?i wdt:P757 ?whsId . FILTER(REGEX(?whsId, "^[0-9]+$")) }`)) as Bindings
  ).results.bindings.map((b) => (b.i?.value as string).replace('http://www.wikidata.org/entity/', ''));
  const whs: Bindings['results']['bindings'] = [];
  for (let k = 0; k < items.length; k += 200) {
    const part = items
      .slice(k, k + 200)
      .map((x) => `wd:${x}`)
      .join(' ');
    const r = (await sparql(`SELECT ?i ?whsId ?iLabel ?iso ?links WHERE {
      VALUES ?i { ${part} } ?i wdt:P757 ?whsId ; wdt:P17 ?c ; wikibase:sitelinks ?links . ?c wdt:P297 ?iso .
      FILTER(REGEX(?whsId, "^[0-9]+$"))
      SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". }
    }`)) as Bindings;
    whs.push(...r.results.bindings.filter((b) => isos.has(b.iso?.value as string)));
  }
  out.whs = { results: { bindings: whs } };
  console.log('海外の世界遺産', whs.length, `（${isos.size} か国、全 ${items.length} 件から）`);
  writeFileSync(raw('wikidata-kanko.json'), JSON.stringify(out));
}
