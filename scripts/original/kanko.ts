/**
 * 観光資源の基本リスト（PLAN §6-7）を作る: content/original/tables/kanko-base.json（コミットする）。
 * 入力: 文化庁・環境省の表（tables.ts）、Wikidata（fetch-kanko.ts が保存した wikidata-kanko.json）、
 * 主要都市の表（国名の通称）。本人の入力は使わない。
 * 使い方: npx tsx scripts/original/kanko.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tables } from './tables';
import { JP_DESIGNATIONS, QUASI_PARK } from './fetch-kanko';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const raw = (f: string) => join(root, 'content/private/public/raw', f);
export const KANKO_PATH = join(root, 'content/original/tables/kanko-base.json');

/** 最初は国内・海外それぞれこの件数まで（PLAN §6-7）。公的な表（世界遺産・国立公園）は必ず入れる */
export const LIMIT = 500;

export interface Place {
  /** Wikidata の ID。公的な表だけにある名所は whs-jp-<番号> / np-<番号> */
  id: string;
  ja: string;
  area: 'jp' | 'world';
  /** 分類（世界遺産、国立公園、国宝、…）。複数あり得る */
  kinds: string[];
  prefectures?: string[];
  country?: string;
  countryJa?: string;
  /** Wikidata のサイトリンク数（各言語版ウィキペディアの記事数）。知名度の目安 */
  links: number;
  /** 指定年・登録年（公的な表にあるとき） */
  year?: number;
  sources: string[];
}

export interface KankoBase {
  rule: string;
  sources: { name: string; url: string; retrievedAt: string; license: string }[];
  places: Place[];
}

export const PREFS = new Set(
  '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(
    ' ',
  ),
);

/**
 * 日本語名を、よく使われる表記にする（本人の指示、2027-01-01）。Wikidata の記事名が正式名や歴史的な表記のもの。
 * 正式名と通称の両方が使われるものは、過去問と同じ「正式名（通称）」の形にする。キーは Wikidata の ID
 */
export const COMMON_NAMES: Record<string, string> = {
  Q270983: '鹿苑寺（金閣寺）',
  Q257473: '慈照寺（銀閣寺）',
  Q321242: '大阪城',
  Q672056: '高徳院（鎌倉大仏）',
  Q875301: '宮島',
  Q700448: '賀茂別雷神社（上賀茂神社）',
  Q701620: '賀茂御祖神社（下鴨神社）',
  Q1516753: '西芳寺（苔寺）',
  Q211585: '平城宮跡',
  Q144845: '大宰府政庁跡',
  Q1756307: '園城寺（三井寺）',
  Q11548410: '水城跡',
  Q1377689: '岡山後楽園',
  // 海外（日本語でよく使われる表記）
  Q22647: 'トロイ遺跡',
  Q131013: 'アテネのアクロポリス',
  Q181123: 'サーンチー',
  Q31347: '京杭大運河',
  Q22889: 'バース市街',
  Q126084: 'アッコ旧市街',
};
/** 名所でないもの（日本遺産の物語の項目など）。キーは Wikidata の ID */
export const NOT_PLACES = new Set(['Q41927' /* 沖縄料理 */]);

type B = Record<string, { value: string } | undefined>;
const qid = (u: string) => u.replace('http://www.wikidata.org/entity/', '');
/** ja.wikipedia の記事名の「 (広島市)」のような曖昧さ回避を外す */
const clean = (s: string) => s.replace(/ \([^)]*\)$/, '').trim();

export function build(): KankoBase {
  const wd = JSON.parse(readFileSync(raw('wikidata-kanko.json'), 'utf8')) as Record<string, unknown> & {
    retrievedAt: string;
  };
  const W = tables.whs();
  const P = tables.parks();
  const wdUrl = (id: string) => `https://www.wikidata.org/wiki/${id}`;

  // --- 国内 ---
  const jp = new Map<string, Place>();
  const fromWd = new Map<string, Place>();
  const designations: [string, string][] = [...Object.entries(JP_DESIGNATIONS), [QUASI_PARK, '国定公園']];
  const buildings = new Set(
    (wd.kokuhoBuildings as { results: { bindings: B[] } }).results.bindings.map((b) =>
      qid(b.i?.value as string),
    ),
  );
  for (const [q, kind] of designations) {
    for (const b of (wd[q] as { results: { bindings: B[] } }).results.bindings) {
      const id = qid(b.i?.value as string);
      if (NOT_PLACES.has(id)) continue;
      if (kind === '国宝' && !buildings.has(id)) continue; // 美術工芸品
      const ja = COMMON_NAMES[id] ?? clean(b.jawiki?.value ?? (b.label?.value as string));
      const pref = b.prefLabel?.value as string;
      if (!PREFS.has(pref)) continue; // 東京府など、今の都道府県でないもの
      const p = fromWd.get(id) ?? {
        id,
        ja,
        area: 'jp' as const,
        kinds: [],
        prefectures: [],
        links: Number(b.links?.value),
        sources: [wdUrl(id)],
      };
      if (!p.kinds.includes(kind)) p.kinds.push(kind);
      if (!p.prefectures?.includes(pref)) p.prefectures?.push(pref);
      fromWd.set(id, p);
    }
  }
  // 公的な表（文化庁の世界遺産、環境省の国立公園）は必ず入れる
  for (const s of W.sites)
    jp.set(`whs-jp-${s.no}`, {
      id: `whs-jp-${s.no}`,
      ja: s.name,
      area: 'jp',
      kinds: [`世界${s.type}遺産`],
      prefectures: s.prefectures,
      links: Number.MAX_SAFE_INTEGER,
      year: s.year,
      sources: [W.source.url],
    });
  for (const n of P.parks)
    jp.set(`np-${n.no}`, {
      id: `np-${n.no}`,
      ja: n.name,
      area: 'jp',
      kinds: ['国立公園'],
      prefectures: n.prefectures,
      links: Number.MAX_SAFE_INTEGER,
      year: Number(n.designated.slice(0, 4)),
      sources: [P.source.url],
    });
  const jpRest = [...fromWd.values()]
    .filter((p) => !/^Q\d+$/.test(p.ja))
    .sort((a, b) => b.links - a.links || a.id.localeCompare(b.id));
  for (const p of jpRest) {
    // 公的な表と同じ名前・同じ都道府県なら、同じ名所として分類と出典を足す（例: 姫路城）
    const twin = [...jp.values()].find(
      (x) => x.ja === p.ja && x.prefectures?.some((r) => p.prefectures?.includes(r)),
    );
    if (twin) {
      for (const k of p.kinds) if (!twin.kinds.includes(k)) twin.kinds.push(k);
      twin.sources.push(...p.sources);
      continue;
    }
    if (jp.size >= LIMIT) break;
    jp.set(p.id, p);
  }

  // --- 海外（主要都市の表の国の世界遺産） ---
  const cities = JSON.parse(
    readFileSync(join(root, 'content/original/tables/cities-major.json'), 'utf8'),
  ) as { cities: { country: string; countryJa: string }[] };
  const countryJa = new Map(cities.cities.map((c) => [c.country, c.countryJa]));
  const world = new Map<string, Place>();
  for (const b of (wd.whs as { results: { bindings: B[] } }).results.bindings) {
    const id = qid(b.i?.value as string);
    const ja = COMMON_NAMES[id] ?? clean(b.iLabel?.value as string);
    const iso = b.iso?.value as string;
    if (/^Q\d+$/.test(ja) || !countryJa.has(iso)) continue; // 日本語名のないもの、国名の通称がないもの
    const p = world.get(id);
    if (p) {
      // 複数の国にまたがる資産は、国を1つに決められないので出題しない（表から外す）
      if (p.country !== iso) p.country = 'MULTI';
      continue;
    }
    world.set(id, {
      id,
      ja,
      area: 'world',
      kinds: ['世界遺産'],
      country: iso,
      countryJa: countryJa.get(iso),
      links: Number(b.links?.value),
      sources: [wdUrl(id)],
    });
  }
  const worldList = [...world.values()]
    .filter((p) => p.country !== 'MULTI')
    .sort((a, b) => b.links - a.links || a.id.localeCompare(b.id))
    .slice(0, LIMIT);

  const places = [...jp.values(), ...worldList].map((p) =>
    p.links === Number.MAX_SAFE_INTEGER ? { ...p, links: 0 } : p,
  );
  return {
    rule: `国内: 文化庁の世界遺産と環境省の国立公園は全件、残りは Wikidata の国宝（建造物）・特別史跡・特別名勝・特別天然記念物・重要伝統的建造物群保存地区・日本遺産・国定公園からサイトリンク数の多い順に、合わせて${LIMIT}件まで。海外: 主要都市の表の国の世界遺産（構成資産と複数国の資産を除く）をサイトリンク数の多い順に${LIMIT}件まで。links 0 は公的な表から入れたもの。`,
    sources: [
      {
        name: W.source.name,
        url: W.source.url,
        retrievedAt: W.source.retrievedAt,
        license: W.source.license,
      },
      {
        name: P.source.name,
        url: P.source.url,
        retrievedAt: P.source.retrievedAt,
        license: P.source.license,
      },
      {
        name: 'Wikidata',
        url: 'https://www.wikidata.org/',
        retrievedAt: wd.retrievedAt,
        license: 'CC0 1.0',
      },
    ],
    places,
  };
}

export const loadKanko = (): KankoBase => JSON.parse(readFileSync(KANKO_PATH, 'utf8')) as KankoBase;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = build();
  writeFileSync(KANKO_PATH, JSON.stringify(base, null, 2) + '\n');
  const count = (f: (p: Place) => boolean) => base.places.filter(f).length;
  const kinds = new Map<string, number>();
  for (const p of base.places) for (const k of p.kinds) kinds.set(k, (kinds.get(k) ?? 0) + 1);
  console.log(`国内 ${count((p) => p.area === 'jp')}、海外 ${count((p) => p.area === 'world')}`);
  console.log([...kinds].map(([k, n]) => `${k} ${n}`).join('、'));
}
