/**
 * 自作問題の日本語名を Wikidata から取得し、content/private/public/raw/ に保存する（コミットしない）。
 * 使い方: npx tsx scripts/original/fetch-wikidata.ts
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

async function sparql(query: string): Promise<unknown> {
  const url = `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'kakomon-quest-data-check/0.1' },
  });
  if (!res.ok) throw new Error(`Wikidata: ${res.status}`);
  return res.json();
}

const values = (xs: string[]) => xs.map((x) => `"${x}"`).join(' ');

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const airports = await sparql(
    `SELECT ?code ?item ?itemLabel ?city ?cityLabel ?country ?countryLabel WHERE { VALUES ?code { ${values(AIRPORT_CODES)} } ?item wdt:P238 ?code . OPTIONAL { ?item wdt:P931 ?city } OPTIONAL { ?item wdt:P17 ?country } SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
  );
  writeFileSync(raw('wikidata-airports.json'), JSON.stringify(airports));
  const airlines = await sparql(
    `SELECT ?code ?item ?itemLabel ?enLabel ?country ?countryLabel WHERE { VALUES ?code { ${values(AIRLINE_CODES)} } ?item wdt:P229 ?code . OPTIONAL { ?item wdt:P17 ?country } OPTIONAL { ?item rdfs:label ?enLabel FILTER(lang(?enLabel)="en") } SERVICE wikibase:label { bd:serviceParam wikibase:language "ja". } }`,
  );
  writeFileSync(raw('wikidata-airlines.json'), JSON.stringify(airlines));
  console.log('Wikidata の空港と航空会社を保存');
}
