/**
 * 公開データから、自作問題の照合表を作る（content/original/tables/*.json。コミットする）。
 * 入力は content/private/public/raw/（取得したままのファイル。コミットしない）。
 * 使い方: npx tsx scripts/original/tables.ts
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const raw = (f: string) => join(root, 'content/private/public/raw', f);
const out = (f: string) => join(root, 'content/original/tables', f);
const dateOf = (f: string) => statSync(raw(f)).mtime.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });

function htmlLines(f: string): string[] {
  const s = readFileSync(raw(f), 'utf8').replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
  return s
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((l) => l.replace(/[\s\u3000]+/g, ' ').trim())
    .filter(Boolean);
}

const splitPrefs = (s: string) =>
  s
    .split('・')
    .map((p) => p.trim())
    .filter(Boolean);
const ERA: Record<string, number> = { 平成: 1988, 令和: 2018 };
const eraYear = (s: string) => {
  const m = /^(平成|令和)(元|\d+)年$/.exec(s);
  if (!m) throw new Error(`年の形式: ${s}`);
  return (ERA[m[1] as string] as number) + (m[2] === '元' ? 1 : Number(m[2]));
};

// --- 世界遺産（文化庁「日本の世界遺産一覧」） ---
function whs() {
  const L = htmlLines('bunka-whs.html');
  const start = L.indexOf('区分') + 1;
  const sites: { no: number; name: string; prefectures: string[]; year: number; type: '文化' | '自然' }[] =
    [];
  for (let i = start; i < L.length;) {
    if (!/^\d+$/.test(L[i] as string)) break;
    const no = Number(L[i]);
    const name = L[i + 1] as string;
    let j = i + 2;
    const pref = L[j++] as string;
    if ((L[j] ?? '').startsWith('※')) j++; // 海外の構成資産の注記
    const year = eraYear(L[j++] as string);
    const type = L[j++] as '文化' | '自然';
    if (type !== '文化' && type !== '自然') throw new Error(`区分: ${type}`);
    sites.push({ no, name, prefectures: splitPrefs(pref), year, type });
    i = j;
  }
  return {
    source: {
      name: '文化庁「日本の世界遺産一覧」',
      url: 'https://www.bunka.go.jp/seisaku/bunkazai/shokai/sekai_isan/ichiran/',
      retrievedAt: dateOf('bunka-whs.html'),
      license: '政府標準利用規約（第2.0版）に準拠（出典の記載）',
    },
    sites,
  };
}

// --- 国立公園（環境省「日本の国立公園一覧」） ---
function parks() {
  const L = htmlLines('env-parks.html');
  const parks = new Map<string, { no: number; name: string; designated: string; prefectures: string[] }>();
  for (let i = 0; i < L.length; i++) {
    const name = L[i] as string;
    if (!/国立公園$/.test(name) || !/^\d+$/.test(L[i - 1] ?? '')) continue;
    const no = Number(L[i - 1]);
    const des = /指定：(\d{4})年(\d+)月(\d+)日/.exec(L[i + 2] ?? '');
    if (!des) throw new Error(`指定日: ${name}`);
    let j = i + 3;
    while (j < L.length && !/^(面積：|.*[都道府県](・|$))/.test(L[j] as string)) j++;
    while ((L[j] ?? '').startsWith('面積') || (L[j] ?? '').startsWith('/')) j++;
    let prefText = '';
    while (j < L.length && /[都道府県]・?$/.test(L[j] as string)) prefText += L[j++];
    const [, yy, mm, dd] = des as unknown as [string, string, string, string];
    const designated = `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    parks.set(name, { no, name, designated, prefectures: splitPrefs(prefText) });
  }
  return {
    source: {
      name: '環境省「日本の国立公園一覧」',
      url: 'https://www.env.go.jp/park/parks/index.html',
      retrievedAt: dateOf('env-parks.html'),
      license: '政府標準利用規約（第2.0版）に準拠（出典の記載）',
    },
    parks: [...parks.values()].sort((a, b) => a.no - b.no),
  };
}

// --- 都市・空港・航空会社コード ---
function csvRows(f: string, sep = ','): string[][] {
  const text = readFileSync(raw(f), 'utf8');
  if (sep !== ',')
    return text
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split(sep));
  const rows: string[][] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const cells: string[] = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') {
        cells.push(cur);
        cur = '';
      } else cur += c;
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
}

interface WdBinding {
  [k: string]: { value: string } | undefined;
}
const wd = (f: string) =>
  (JSON.parse(readFileSync(raw(f), 'utf8')) as { results: { bindings: WdBinding[] } }).results.bindings;

function codes() {
  const [ahead, ...arows] = csvRows('airports.csv');
  const ai = (k: string) => (ahead as string[]).indexOf(k);
  const ourAirports = new Map(
    arows
      .filter((r) => r[ai('iata_code')])
      .map((r) => [
        r[ai('iata_code')] as string,
        {
          name: r[ai('name')] as string,
          type: r[ai('type')] as string,
          country: r[ai('iso_country')] as string,
          municipality: r[ai('municipality')] as string,
          scheduled: r[ai('scheduled_service')] === 'yes',
        },
      ]),
  );
  const [phead, ...prows] = csvRows('optd_por_public.csv', '^');
  const pi = (k: string) => (phead as string[]).indexOf(k);
  const optd = new Map<string, { type: string; name: string; country: string; cities: string[] }[]>();
  for (const r of prows) {
    if (r[pi('date_until')]) continue; // 廃止済み
    const code = r[pi('iata_code')] as string;
    if (!code) continue;
    const list = optd.get(code) ?? [];
    list.push({
      type: r[pi('location_type')] as string,
      name: r[pi('name')] as string,
      country: r[pi('country_code')] as string,
      cities: (r[pi('city_code_list')] as string).split(',').filter(Boolean),
    });
    optd.set(code, list);
  }
  const [lhead, ...lrows] = csvRows('optd_airlines.csv', '^');
  const li = (k: string) => (lhead as string[]).indexOf(k);
  const airlinesOptd = lrows
    .filter((r) => !r[li('validity_to')] && r[li('2char_code')] && r[li('type')] !== 'C')
    .map((r) => ({
      code: r[li('2char_code')] as string,
      name: r[li('name')] as string,
      icao: r[li('3char_code')] as string,
      /** 加盟しているアライアンス（Member のときだけ） */
      alliance: r[li('alliance_status')] === 'Member' ? (r[li('alliance_code')] as string) : '',
    }));

  const wdAirports = wd('wikidata-airports.json');
  const wdAirlines = wd('wikidata-airlines.json');
  const jaAirport = (code: string) => {
    const b = wdAirports.find((x) => x.code?.value === code && !/^Q\d+$/.test(x.itemLabel?.value ?? ''));
    return b?.itemLabel?.value;
  };
  const jaCity = (code: string) =>
    [...new Set(wdAirports.filter((x) => x.code?.value === code).map((x) => x.cityLabel?.value))].filter(
      (v): v is string => !!v && !/^Q\d+$/.test(v),
    );

  return {
    sources: [
      {
        name: 'OurAirports（airports.csv）',
        url: 'https://ourairports.com/data/',
        license: 'Public Domain',
        retrievedAt: dateOf('airports.csv'),
      },
      {
        name: 'OpenTravelData（optd_por_public.csv、optd_airlines.csv）',
        url: 'https://github.com/opentraveldata/opentraveldata',
        license: 'CC BY 4.0',
        retrievedAt: dateOf('optd_por_public.csv'),
      },
      {
        name: 'Wikidata（日本語名）',
        url: 'https://www.wikidata.org/',
        license: 'CC0',
        retrievedAt: dateOf('wikidata-airports.json'),
      },
    ],
    airport(code: string) {
      return {
        code,
        ourAirports: ourAirports.get(code),
        optd: optd.get(code) ?? [],
        ja: jaAirport(code),
        jaCity: jaCity(code),
        jaCountry: wdAirports.find((x) => x.code?.value === code && x.countryLabel)?.countryLabel?.value,
      };
    },
    cityCode(code: string) {
      return (optd.get(code) ?? []).filter((p) => p.type.includes('C'));
    },
    airportsOfCity(cityCode: string) {
      return [...optd.entries()]
        .filter(([, list]) => list.some((p) => p.type.includes('A') && p.cities.includes(cityCode)))
        .map(([code]) => code)
        .filter((c) => ourAirports.get(c)?.scheduled);
    },
    airline(code: string) {
      const active = airlinesOptd.filter((a) => a.code === code);
      const ja = wdAirlines
        .filter((x) => x.code?.value === code && !/^Q\d+$/.test(x.itemLabel?.value ?? ''))
        .map((x) => ({
          // 日本語版ウィキペディアの記事名、なければ Wikidata のラベル
          ja: (x.jawiki?.value.replace(/ \(.*\)$/, '') ?? x.itemLabel?.value) as string,
          en: x.enLabel?.value ?? '',
          country: x.countryLabel?.value ?? '',
        }));
      return { code, active, wikidata: ja };
    },
  };
}

export const tables = { whs, parks, codes };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const w = whs();
  const p = parks();
  writeFileSync(out('whs-japan.json'), JSON.stringify(w, null, 1) + '\n');
  writeFileSync(out('parks-japan.json'), JSON.stringify(p, null, 1) + '\n');
  console.log(`世界遺産 ${w.sites.length} 件、国立公園 ${p.parks.length} 件`);
  const bad = p.parks.filter((x) => x.prefectures.length === 0).map((x) => x.name);
  if (bad.length) console.log('都道府県が読めない国立公園:', bad.join('、'));
}
