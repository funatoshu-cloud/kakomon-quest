/**
 * 自作問題の日本語名を Wikidata から取得し、content/private/public/raw/ に保存する（コミットしない）。
 * 使い方: npx tsx scripts/original/fetch-wikidata.ts
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidates } from './cities';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const raw = (f: string) => join(root, 'content/private/public/raw', f);

export const AIRPORT_CODES = [
  'LIS',
  'MAD',
  'BCN',
  'OPO',
  'ZRH',
  'GVA',
  'FRA',
  'VIE',
  'CDG',
  'ATH',
  'IST',
  'SOF',
  'BEG',
  'DOH',
  'AUH',
  'DXB',
  'BAH',
  'ORD',
  'MDW',
  'IAD',
  'DCA',
  'BWI',
  'YVR',
  'YYC',
  'YYZ',
  'YUL',
  'IAH',
  'HOU',
];
export const AIRLINE_CODES = ['LH', 'LX', 'OS', 'SK', 'QR', 'EK', 'EY', 'GF'];

export async function sparql(query: string): Promise<unknown> {
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'kakomon-quest-data-check/0.1' },
  });
  if (!res.ok) throw new Error(`Wikidata: ${res.status}`);
  return res.json();
}

const values = (xs: string[]) => xs.map((x) => `"${x}"`).join(' ');

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cand = candidates();
  const codes = [
    ...new Set([...AIRPORT_CODES, ...cand.flatMap((c) => c.airports.map((a) => a.code))]),
  ].sort();
  const chunks = <T>(xs: T[], n: number) =>
    Array.from({ length: Math.ceil(xs.length / n) }, (_, k) => xs.slice(k * n, k * n + n));
  const merged = (parts: unknown[]) => ({
    results: { bindings: parts.flatMap((p) => (p as { results: { bindings: unknown[] } }).results.bindings) },
  });
  const airportParts = [];
  for (const part of chunks(codes, 80)) {
    airportParts.push(
      await sparql(
        `SELECT ?jawiki ?code ?item ?itemLabel ?city ?cityLabel ?country ?countryLabel WHERE { VALUES ?code { ${values(part)} } ?item wdt:P238 ?code . OPTIONAL { ?item wdt:P931 ?city } OPTIONAL { ?item wdt:P17 ?country } OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jawiki } SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
      ),
    );
  }
  writeFileSync(raw('wikidata-airports.json'), JSON.stringify(merged(airportParts)));
  // 都市は GeoNames ID（P1566）で引く。OpenTravelData の都市の geoname_id と同じもの
  const gns = [...new Set(cand.map((c) => c.geonameId).filter(Boolean))].sort();
  const cityParts = [];
  for (const part of chunks(gns, 80)) {
    cityParts.push(
      await sparql(
        `SELECT ?jawiki ?gn ?item ?itemLabel ?country ?countryLabel WHERE { VALUES ?gn { ${values(part)} } ?item wdt:P1566 ?gn . OPTIONAL { ?item wdt:P17 ?country } OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jawiki } SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
      ),
    );
  }
  writeFileSync(raw('wikidata-cities.json'), JSON.stringify(merged(cityParts)));
  // 国・地域は ISO 3166 の2文字コード（P297）で引く
  const isos = [...new Set(cand.map((c) => c.country))].sort();
  const countries = await sparql(
    `SELECT ?iso ?item ?itemLabel WHERE { VALUES ?iso { ${values(isos)} } ?item wdt:P297 ?iso . SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
  );
  writeFileSync(raw('wikidata-countries.json'), JSON.stringify(countries));
  console.log(`空港 ${codes.length}、都市 ${gns.length} の日本語名を取得`);
  const airlines = await sparql(
    `SELECT ?jawiki ?code ?item ?itemLabel ?enLabel ?country ?countryLabel WHERE { VALUES ?code { ${values(AIRLINE_CODES)} } ?item wdt:P229 ?code . OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> ; schema:name ?jawiki } OPTIONAL { ?item wdt:P17 ?country } OPTIONAL { ?item rdfs:label ?enLabel FILTER(lang(?enLabel)="en") } SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
  );
  writeFileSync(raw('wikidata-airlines.json'), JSON.stringify(airlines));
  console.log('Wikidata の空港と航空会社を保存');
}
