/**
 * 地理総合の大ボス（30問）を公開データの照合表から作る（PLAN.md §3-2、§15 決定13）。
 * - 本人は戦う前に見ないので、確認は自動検査だけ（正解は照合表から計算、別解がないことを検査）
 * - 出題する資産・公園・都市は、種を固定した乱数で選ぶ（毎回同じ結果）。通常戦の自作問題（geo-first10）に出たものは使わない
 * - 誤りの選択肢は、同じ地方（海外は同じ地域）から選ぶ
 * 使い方: npx tsx scripts/original/boss-geo.ts → npx tsx scripts/readings.ts content/original/readings.json content/original/geo-boss.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionBankSchema, type Question } from '../../src/content/schema';
import { rngFrom, seedOf, shuffled } from '../../src/domain/random';
import { withReadings } from '../readings';
import { finish, type Draft } from './questions';
import { tables } from './tables';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const outDir = join(root, 'content/original');
const NAME = 'geo-boss';

/** 8地方区分 */
export const REGIONS: Record<string, string[]> = {
  北海道: ['北海道'],
  東北: ['青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県'],
  関東: ['茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県'],
  中部: ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県'],
  近畿: ['三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県'],
  中国: ['鳥取県', '島根県', '岡山県', '広島県', '山口県'],
  四国: ['徳島県', '香川県', '愛媛県', '高知県'],
  九州: ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'],
};
/** 北海道は1道だけなので、東北と合わせて誤りの選択肢を選ぶ */
export const NEAR: Record<string, string> = { 北海道: '東北' };

/** 誤りの選択肢を選ぶための地域（国コード）。属領や都市国家は出題しない */
export const AREAS: Record<string, string[]> = {
  西ヨーロッパ: ['ES', 'PT', 'FR', 'IT', 'CH', 'AT', 'DE', 'NL', 'BE', 'GB', 'IE'],
  北・東ヨーロッパ: [
    'DK',
    'SE',
    'NO',
    'FI',
    'IS',
    'LV',
    'GR',
    'TR',
    'RS',
    'HU',
    'RO',
    'CZ',
    'PL',
    'BG',
    'UA',
    'RU',
    'CY',
  ],
  中東: ['AE', 'BH', 'JO', 'LB', 'SA', 'QA', 'OM', 'IL'],
  アフリカ: ['ET', 'DZ', 'EG', 'MA', 'ZA', 'KE', 'TN'],
  'アジア・オセアニア': ['CN', 'TH', 'VN', 'MY', 'ID', 'PH', 'KH', 'KR', 'TW', 'IN', 'LK', 'BD', 'AU', 'NZ'],
  北・中米: ['US', 'CA', 'MX', 'GT', 'PA', 'SV', 'CR', 'JM', 'DO'],
  南米: ['CO', 'AR', 'PE', 'BR', 'CL'],
};

const q = (name: string) => (name.includes('「') ? `『${name}』` : `「${name}」`);
const jp = (ps: string[]) => ps.join('・');
const regionOf = (p: string) => {
  const r = Object.entries(REGIONS).find(([, ps]) => ps.includes(p));
  if (!r) throw new Error(`地方がない: ${p}`);
  return r[0];
};

export function bossGeo(): Draft[] {
  const rng = rngFrom(seedOf(NAME));
  const W = tables.whs();
  const P = tables.parks();
  const M = JSON.parse(readFileSync(join(outDir, 'tables/cities-major.json'), 'utf8')) as {
    sources: { name: string; url: string; retrievedAt: string }[];
    cities: { cityCode: string; ja: string; country: string; countryJa: string }[];
  };
  const practice = readFileSync(join(outDir, 'geo-first10.json'), 'utf8');
  const unused = (name: string) => !practice.includes(name);
  const wsrc = { url: W.source.url, retrievedAt: W.source.retrievedAt };
  const psrc = { url: P.source.url, retrievedAt: P.source.retrievedAt };
  const wref = `${W.source.name}（${W.source.url}）`;
  const pref = `${P.source.name}（${P.source.url}）`;
  const drafts: Draft[] = [];
  /** 同じ地方（北海道は東北も）の、ほかの都道府県から n 個 */
  const nearPrefs = (answer: string[], n: number, ok: (p: string) => boolean) => {
    const regions = new Set(answer.map(regionOf).flatMap((r) => [r, NEAR[r]].filter(Boolean) as string[]));
    if (answer.includes('青森県')) regions.add('北海道');
    const pool = [...regions].flatMap((r) => REGIONS[r] ?? []).filter((p) => !answer.includes(p) && ok(p));
    const picked = shuffled(pool, rng).slice(0, n);
    if (picked.length < n) throw new Error(`誤りの選択肢が足りない: ${jp(answer)}`);
    return picked;
  };

  // 1. 世界遺産 → 県（1県だけの資産）: 5問
  const sites = shuffled(
    W.sites.filter((s) => s.prefectures.length === 1 && unused(s.name)),
    rng,
  ).slice(0, 5);
  for (const s of sites) {
    const answer = s.prefectures[0] as string;
    const wrong = nearPrefs([answer], 3, (p) => !s.prefectures.includes(p));
    drafts.push({
      id: `geo-boss-whs-${s.no}-pref`,
      category: 'kokunai.geo',
      prompt: `世界遺産${q(s.name)}がある都道府県はどれか。`,
      choices: [answer, ...wrong].map((p, i) => {
        const here = W.sites.filter((x) => x.prefectures.includes(p)).map((x) => q(x.name));
        return {
          id: `c${i + 1}`,
          text: p,
          ok: s.prefectures.includes(p),
          why: s.prefectures.includes(p)
            ? `${q(s.name)}は${p}にあり、${s.year}年に世界${s.type}遺産に記載された。`
            : `${q(s.name)}は${answer}にある。${here.length ? `${p}の世界遺産は${here.slice(0, 2).join('、')}${here.length > 2 ? 'など' : ''}。` : `${p}に世界遺産はない。`}`,
        };
      }),
      keyPoint: `${q(s.name)}は${answer}（${s.year}年、${s.type}遺産）。`,
      reference: wref,
      source: wsrc,
    });
  }

  // 2. 国立公園 → 都道府県（1都道府県だけの公園）: 7問
  const parksOne = shuffled(
    P.parks.filter((p) => p.prefectures.length === 1 && unused(p.name)),
    rng,
  ).slice(0, 7);
  for (const k of parksOne) {
    const answer = k.prefectures[0] as string;
    const wrong = nearPrefs([answer], 3, (p) => !k.prefectures.includes(p));
    drafts.push({
      id: `geo-boss-np-${k.no}-pref`,
      category: 'kokunai.geo',
      prompt: `${k.name}がある都道府県はどれか。`,
      choices: [answer, ...wrong].map((p, i) => {
        const here = P.parks.filter((x) => x.prefectures.includes(p)).map((x) => x.name);
        return {
          id: `c${i + 1}`,
          text: p,
          ok: k.prefectures.includes(p),
          why: k.prefectures.includes(p)
            ? `${k.name}は${p}にある（${k.designated.slice(0, 4)}年指定）。`
            : `${k.name}は${answer}にある。${here.length ? `${p}の国立公園は${here.slice(0, 2).join('、')}${here.length > 2 ? 'など' : ''}。` : `${p}に国立公園はない。`}`,
        };
      }),
      keyPoint: `${k.name}は${answer}。`,
      reference: pref,
      source: psrc,
    });
  }

  // 3. 都道府県 → 国立公園（その都道府県にある公園がちょうど1つだけの選択肢）: 4問
  const used = new Set(drafts.map((d) => d.prompt));
  const prefs = shuffled(
    Object.values(REGIONS)
      .flat()
      .filter((p) => P.parks.some((k) => k.prefectures.includes(p))),
    rng,
  );
  let made = 0;
  for (const p of prefs) {
    if (made === 4) break;
    const inside = P.parks.filter(
      (k) => k.prefectures.includes(p) && unused(k.name) && ![...used].some((u) => u.includes(k.name)),
    );
    const right = inside[0];
    if (!right) continue;
    const region = regionOf(p);
    const outside = shuffled(
      P.parks.filter(
        (k) =>
          !k.prefectures.includes(p) &&
          k.prefectures.some((x) => [region, NEAR[region]].includes(regionOf(x))),
      ),
      rng,
    ).slice(0, 3);
    if (outside.length < 3) continue;
    const choices = [right, ...outside];
    if (choices.filter((k) => k.prefectures.includes(p)).length !== 1) throw new Error(`別解がある: ${p}`);
    choices.forEach((k) => used.add(k.name));
    drafts.push({
      id: `geo-boss-np-${right.no}-in-pref`,
      category: 'kokunai.geo',
      prompt: `${p}にある国立公園はどれか。`,
      choices: choices.map((k, i) => ({
        id: `n${i + 1}`,
        text: k.name,
        ok: k.prefectures.includes(p),
        why: `${k.name}は${jp(k.prefectures)}${k.prefectures.length === 1 ? 'にある' : 'にまたがる'}（${k.designated.slice(0, 4)}年指定）。`,
      })),
      keyPoint: `${p}には${inside.map((k) => k.name).join('、')}がある。`,
      reference: pref,
      source: psrc,
    });
    made += 1;
  }
  if (made !== 4) throw new Error(`都道府県 → 国立公園が4問にならない（${made}）`);

  // 4. 都市 → 国: 14問（地域ごとに2問）
  const [optd, wd, names] = M.sources;
  const csrc = { url: (wd ?? optd)?.url as string, retrievedAt: (wd ?? optd)?.retrievedAt as string };
  const cref = [optd, wd, names]
    .filter((s) => s !== undefined)
    .map((s) => `${s.name}（${s.url}）`)
    .join('、');
  const areaOf = (cc: string) => Object.entries(AREAS).find(([, cs]) => cs.includes(cc))?.[0];
  const sameName = (ja: string) => M.cities.filter((c) => c.ja === ja).length > 1;
  const countryJa = (cc: string) => M.cities.find((c) => c.country === cc)?.countryJa as string;
  const seen = new Set<string>();
  const cities = shuffled(
    M.cities.filter((c) => areaOf(c.country) && c.ja !== c.countryJa && !sameName(c.ja) && unused(c.ja)),
    rng,
  ).filter((c) => (seen.has(c.country) ? false : (seen.add(c.country), true)));
  const perArea = new Map<string, number>();
  let cityCount = 0;
  for (const c of cities) {
    if (cityCount === 14) break;
    const area = areaOf(c.country) as string;
    if ((perArea.get(area) ?? 0) >= 2) continue;
    const wrong = shuffled(
      (AREAS[area] ?? []).filter((cc) => cc !== c.country && M.cities.some((x) => x.country === cc)),
      rng,
    ).slice(0, 3);
    if (wrong.length < 3) continue;
    perArea.set(area, (perArea.get(area) ?? 0) + 1);
    cityCount += 1;
    drafts.push({
      id: `geo-boss-city-${c.cityCode.toLowerCase()}-country`,
      category: 'kaigai.geo',
      prompt: `${c.ja}がある国はどれか。`,
      choices: [c.country, ...wrong].map((cc) => {
        const ex = M.cities.filter((x) => x.country === cc).map((x) => x.ja);
        return {
          id: cc.toLowerCase(),
          text: countryJa(cc),
          ok: cc === c.country,
          why:
            cc === c.country
              ? `${c.ja}は${c.countryJa}の都市。`
              : `${c.ja}は${c.countryJa}にある。${countryJa(cc)}の主な都市は${ex.slice(0, 2).join('、')}。`,
        };
      }),
      keyPoint: `${c.ja}は${c.countryJa}。`,
      reference: cref,
      source: csrc,
    });
  }
  if (cityCount !== 14) throw new Error(`都市 → 国が14問にならない（${cityCount}）`);
  return drafts;
}

export function bossQuestion(d: Draft, target: number): Question {
  const base = finish(d, {}, target);
  return {
    ...base,
    pool: 'areaBoss',
    bossTarget: 'geo',
    status: 'active',
    source: { ...base.source, method: 'generator' },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const drafts = bossGeo();
  if (drafts.length !== 30) throw new Error(`30問にならない（${drafts.length}）`);
  const targets = shuffled(
    drafts.map((_, i) => i % 4),
    rngFrom(seedOf(NAME)),
  );
  const bank = withReadings(
    questionBankSchema.parse({
      version: 1,
      questions: drafts.map((d, i) => bossQuestion(d, targets[i] as number)),
    }),
    join(outDir, 'readings.json'),
  );
  writeFileSync(join(outDir, `${NAME}.json`), JSON.stringify(bank, null, 2) + '\n');
  const by = (k: string) => bank.questions.filter((x) => x.category === k).length;
  console.log(
    `${NAME}.json: ${bank.questions.length} 問（kokunai.geo ${by('kokunai.geo')}、kaigai.geo ${by('kaigai.geo')}）`,
  );
}
