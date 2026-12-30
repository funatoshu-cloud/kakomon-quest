/**
 * コード問題で使う「主要都市」の表を作る（content/original/tables/cities-major.json。コミットする）。
 *
 * 都市の選び方（PLAN.md §6-5）:
 * 1. OpenTravelData の路線表（optd_airline_por.csv）で、国際線の便数が多い空港の上位 TOP 位（日本の空港を除く）
 * 2. 令和4〜6年度の過去問に出た空港・都市コード（content/private/public/past-codes.json）
 * の都市を合わせる。各都市の空港は、上の 1 か 2 に入るもの、または国際線が1便でもあるものに限る
 * （国内線だけの小さな空港を外す）。都市名は、過去問に「リマ（LIM）」のように書かれていればその表記を使う。都市名の末尾の「市」「特別市」は外す（国名と同じになるときは残す）。日本語名は Wikidata（空港は IATA コード、都市は GeoNames ID）から取る。
 *
 * 使い方:
 *   npx tsx scripts/original/past-codes.ts      （過去問のコード）
 *   npx tsx scripts/original/fetch-wikidata.ts  （日本語名を取得）
 *   npx tsx scripts/original/cities.ts
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const raw = (f: string) => join(root, 'content/private/public/raw', f);
const dateOf = (f: string) => statSync(raw(f)).mtime.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });

export const TOP = 150;
/**
 * Wikidata の日本語ラベルが正式名称になっている国・地域の通称（外務省の国・地域名の表記に合わせる）。
 * 本人が確認する。ここにない国は Wikidata のラベルをそのまま使う。
 */
export const COUNTRY_SHORT: Record<string, string> = {
  US: 'アメリカ',
  CN: '中国',
  KR: '韓国',
  TW: '台湾',
  TH: 'タイ',
  NL: 'オランダ',
  NO: 'ノルウェー',
  CZ: 'チェコ',
  ZA: '南アフリカ',
};

interface Por {
  type: string;
  name: string;
  country: string;
  cities: string[];
  geonameId: string;
}

function readOptd() {
  const lines = readFileSync(raw('optd_por_public.csv'), 'utf8').split('\n');
  const head = (lines[0] as string).split('^');
  const i = (k: string) => head.indexOf(k);
  const por = new Map<string, Por[]>();
  for (const line of lines.slice(1)) {
    const r = line.split('^');
    if (!r[i('iata_code')] || r[i('date_until')]) continue;
    const code = r[i('iata_code')] as string;
    const list = por.get(code) ?? [];
    list.push({
      type: r[i('location_type')] as string,
      name: r[i('name')] as string,
      country: r[i('country_code')] as string,
      cities: (r[i('city_code_list')] as string).split(',').filter(Boolean),
      geonameId: r[i('geoname_id')] as string,
    });
    por.set(code, list);
  }
  return por;
}

/** 空港ごとの国際線の便数（出発と到着の国が違う路線の flt_freq の合計） */
export function intlRanking(por = readOptd()) {
  const airportCountry = (c: string) => por.get(c)?.find((p) => p.type.includes('A'))?.country;
  const total = new Map<string, number>();
  for (const line of readFileSync(raw('optd_airline_por.csv'), 'utf8').split('\n').slice(1)) {
    const [, o, d, f] = line.split('^');
    if (!o || !d || !f) continue;
    const co = airportCountry(o);
    const cd = airportCountry(d);
    if (!co || !cd || co === cd) continue;
    total.set(o, (total.get(o) ?? 0) + Number(f));
    total.set(d, (total.get(d) ?? 0) + Number(f));
  }
  const ranked = [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return new Map(ranked.map(([code, flights], k) => [code, { rank: k + 1, flights }]));
}

export interface Candidate {
  cityCode: string;
  country: string;
  geonameId: string;
  airports: { code: string; rank?: number; geonameId: string }[];
  from: ('optd-top' | 'past-r4-r6')[];
}

/** 日本語名を付ける前の都市の一覧 */
export function candidates(): Candidate[] {
  const por = readOptd();
  const rank = intlRanking(por);
  const airportOf = (c: string) => por.get(c)?.find((p) => p.type.includes('A'));
  const cityOf = (c: string) => por.get(c)?.find((p) => p.type.includes('C'));
  const past = existsSync(join(root, 'content/private/public/past-codes.json'))
    ? Object.keys(
        (
          JSON.parse(readFileSync(join(root, 'content/private/public/past-codes.json'), 'utf8')) as {
            codes: Record<string, number>;
          }
        ).codes,
      )
    : [];

  const cities = new Map<string, Candidate>();
  const add = (cityCode: string, why: Candidate['from'][number]) => {
    const city = cityOf(cityCode);
    if (!city || city.country === 'JP') return;
    const c = cities.get(cityCode) ?? {
      cityCode,
      country: city.country,
      geonameId: city.geonameId,
      airports: [],
      from: [],
    };
    if (!c.from.includes(why)) c.from.push(why);
    cities.set(cityCode, c);
  };
  const seeded = new Set<string>();
  for (const [code, r] of rank) {
    if (r.rank > TOP) break;
    const a = airportOf(code);
    if (!a || a.country === 'JP') continue;
    seeded.add(code);
    add(a.cities[0] as string, 'optd-top');
  }
  for (const code of past) {
    if (cityOf(code)) add(code, 'past-r4-r6');
    else if (airportOf(code)) {
      seeded.add(code);
      add(airportOf(code)?.cities[0] as string, 'past-r4-r6');
    }
  }
  // 都市に属する空港（主要なものだけ）
  for (const [code, list] of por) {
    const a = list.find((p) => p.type.includes('A'));
    if (!a) continue;
    const r = rank.get(code)?.rank;
    if (!seeded.has(code) && !r) continue;
    for (const cc of a.cities) {
      cities.get(cc)?.airports.push({ code, rank: r, geonameId: a.geonameId });
    }
  }
  for (const c of cities.values()) c.airports.sort((x, y) => (x.rank ?? 1e9) - (y.rank ?? 1e9));
  return [...cities.values()]
    .filter((c) => c.airports.length > 0)
    .sort((a, b) => a.cityCode.localeCompare(b.cityCode));
}

interface WdBinding {
  [k: string]: { value: string } | undefined;
}
const wd = (f: string) =>
  (JSON.parse(readFileSync(raw(f), 'utf8')) as { results: { bindings: WdBinding[] } }).results.bindings;
const isLabel = (v?: string) => !!v && !/^Q\d+$/.test(v);

export function majorCities() {
  const cand = candidates();
  const wdCities = wd('wikidata-cities.json');
  const wdAirports = wd('wikidata-airports.json');
  /** 日本語版ウィキペディアの記事名（「ポルト (ポルトガル)」の括弧は外す） */
  const title = (b: WdBinding) => b.jawiki?.value.replace(/ \(.*\)$/, '');
  /** 都市名: 日本語版ウィキペディアの記事名、なければ Wikidata のラベル */
  const cityJa = (g: string) => {
    const names = [
      ...new Set(wdCities.filter((b) => b.gn?.value === g).map((b) => title(b) ?? b.itemLabel?.value)),
    ];
    return names.filter(isLabel) as string[];
  };
  const wdCountries = wd('wikidata-countries.json');
  /** 国名: 国・地域コード（ISO 3166）で Wikidata から引き、正式名称のものは COUNTRY_SHORT の通称にする */
  const countryJa = (iso: string) =>
    COUNTRY_SHORT[iso] ??
    wdCountries.find((b) => b.iso?.value === iso && isLabel(b.itemLabel?.value))?.itemLabel?.value;
  /** 都市の空港の「所在地」（Wikidata P931）の日本語名。多い順 */
  const servedJa = (codes: string[]) => {
    const n = new Map<string, number>();
    for (const code of codes) {
      const labels = new Set(
        wdAirports
          .filter((b) => b.code?.value === code && isLabel(b.cityLabel?.value))
          .map((b) => b.cityLabel?.value as string),
      );
      for (const l of labels) n.set(l, (n.get(l) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]);
  };
  /**
   * 都市名: GeoNames ID で引いた名前が1つならそれ。2つ以上なら空港の所在地と一致するもの。
   * なければ空港の所在地のうち最も多いもの（同数なら決めずに外す）。
   */
  const pastFile = join(root, 'content/private/public/past-codes.json');
  const pastNames = existsSync(pastFile)
    ? ((JSON.parse(readFileSync(pastFile, 'utf8')) as { names?: Record<string, string[]> }).names ?? {})
    : {};
  /** 過去問での表記（都市コードか、その都市の空港コードの前に書かれた名前）。1つに決まるときだけ */
  const examName = (c: Candidate) => {
    const ns = new Set([c.cityCode, ...c.airports.map((a) => a.code)].flatMap((k) => pastNames[k] ?? []));
    return ns.size === 1 ? [...ns][0] : undefined;
  };
  const cityName = (c: Candidate) => {
    const exam = examName(c);
    if (exam) return exam;
    const byGn = cityJa(c.geonameId);
    const served = servedJa(c.airports.map((a) => a.code));
    if (byGn.length === 1) return byGn[0];
    if (byGn.length > 1) {
      const hit = byGn.filter((n) => served.some(([s]) => s === n));
      return hit.length === 1 ? hit[0] : undefined;
    }
    const [first, second] = served;
    if (!first || (second && second[1] === first[1])) return undefined;
    return first[0];
  };
  /** 空港名: 日本語版ウィキペディアの記事名。記事のない空港は小さいので表に入れない */
  const airportJa = (code: string) => {
    // 同じコードに駅や基地の項目もあるので、記事名が「空港」で終わるものだけを見る
    const ts = [
      ...new Set(
        wdAirports
          .filter((b) => b.code?.value === code)
          .map(title)
          .filter((t): t is string => !!t && /空港$/.test(t)),
      ),
    ];
    return ts.length === 1 ? ts[0] : undefined;
  };

  const missing: string[] = [];
  const cities = [];
  for (const c of cand) {
    const country = countryJa(c.country);
    const full = cityName(c);
    const short = full?.replace(/(特別市|市)$/, '');
    const ja = short && short !== country ? short : full;
    const airports = c.airports
      .map((a) => ({ code: a.code, ja: airportJa(a.code), intlRank: a.rank ?? null }))
      .filter((a) => a.ja);
    const notCity = !!ja && /空港$|エアポート$/.test(ja);
    if (!ja || notCity || !country || airports.length === 0) {
      const why = [
        !ja && '都市名が決まらない',
        !country && '国名がない',
        notCity && `都市ではない（${ja}）`,
        airports.length === 0 && '日本語版ウィキペディアに記事のある空港がない',
      ];
      missing.push(`${c.cityCode}（${why.filter(Boolean).join('、')}）`);
      continue;
    }
    cities.push({
      cityCode: c.cityCode,
      ja,
      nameFrom: examName(c) ? '過去問' : 'Wikidata',
      country: c.country,
      countryJa: country,
      airports,
      from: c.from,
    });
  }
  return {
    sources: [
      {
        name: 'OpenTravelData（optd_por_public.csv、optd_airline_por.csv）',
        url: 'https://github.com/opentraveldata/opentraveldata',
        license: 'CC BY 4.0',
        retrievedAt: dateOf('optd_airline_por.csv'),
        note: '路線表は2022年1月更新。国際線の便数の順位にだけ使い、いまの就航の有無には使わない',
      },
      {
        name: 'Wikidata（日本語名）',
        url: 'https://www.wikidata.org/',
        license: 'CC0',
        retrievedAt: dateOf('wikidata-cities.json'),
      },
      {
        name: '国名の通称',
        note: `Wikidata のラベルが正式名称の国だけ通称にする: ${Object.entries(COUNTRY_SHORT)
          .map(([k, v]) => `${k}=${v}`)
          .join('、')}`,
      },
      { name: '令和4〜6年度 総合旅行業務取扱管理者試験に出た空港・都市コード', note: 'コードだけを使う' },
    ],
    rule: `国際線の便数の上位 ${TOP} 空港（日本を除く）の都市と、令和4〜6年度の過去問に出た都市。空港は国際線のあるものだけ。都市名の末尾の「市」「特別市」は外す`,
    cities,
    missing,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t = majorCities();
  writeFileSync(join(root, 'content/original/tables/cities-major.json'), JSON.stringify(t, null, 1) + '\n');
  console.log(`主要都市 ${t.cities.length} 件（日本語名がそろわず外した ${t.missing.length} 件）`);
  if (t.missing.length) console.log('外した都市:', t.missing.join('、'));
}
