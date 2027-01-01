/**
 * 観光資源の基本リスト（content/original/tables/kanko-base.json）から地理の問題を作る（PLAN §6-7）。
 * - 問題集は BATCHES の順に作る（最初は kanko-first10 の10問）。本人が確認するまで needs_review
 * - 正解は基本リストから計算し、誤りの選択肢が条件を満たさない（別解がない）ことを検査する
 * - 大ボス（geo-boss.json）は公的な表（文化庁の世界遺産、環境省の国立公園）と主要都市の表から作っているので、
 *   ここでは Wikidata から入れた名所だけを使い、主要都市の表の都市名と同じ名前の名所も使わない
 *   （通常戦で大ボスと同じ問題を作らない）
 * - 苦手リスト（content/private/geo/weak.txt）があれば、基本リストと照合して結果だけを表示する
 * 使い方: npx tsx scripts/original/kanko-questions.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionBankSchema } from '../../src/content/schema';
import { rngFrom, seedOf, shuffled } from '../../src/domain/random';
import { withReadings } from '../readings';
import { AREAS, NEAR, REGIONS } from './boss-geo';
import { loadKanko, type Place } from './kanko';
import { finish, type Draft } from './questions';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const outDir = join(root, 'content/original');

const q = (name: string) => (name.includes('「') ? `『${name}』` : `「${name}」`);
const kindText = (p: Place) => p.kinds.join('・');
const regionOf = (pref: string) => Object.entries(REGIONS).find(([, ps]) => ps.includes(pref))?.[0] as string;
const areaOf = (iso: string) => Object.entries(AREAS).find(([, cs]) => cs.includes(iso))?.[0];
/** 誤りの選択肢を選ぶ都道府県（同じ地方。北海道は東北も） */
const nearPrefs = (pref: string) => {
  const r = regionOf(pref);
  return [...(REGIONS[r] ?? []), ...(NEAR[r] ? (REGIONS[NEAR[r] as string] ?? []) : [])];
};

export interface KankoContext {
  places: Place[];
  /** 問題に使える名所（Wikidata から入れたもの、名前が1つだけのもの、都市名と同じでないもの） */
  usable: Place[];
  countryJa: Map<string, string>;
  ref: (p: Place) => string;
}

export function context(): KankoContext {
  const base = loadKanko();
  const cities = JSON.parse(readFileSync(join(outDir, 'tables/cities-major.json'), 'utf8')) as {
    cities: { ja: string; country: string; countryJa: string }[];
  };
  const cityNames = new Set(cities.cities.map((c) => c.ja));
  const nameCount = new Map<string, number>();
  for (const p of base.places) nameCount.set(p.ja, (nameCount.get(p.ja) ?? 0) + 1);
  const usable = base.places.filter(
    (p) =>
      /^Q\d+$/.test(p.id) &&
      nameCount.get(p.ja) === 1 &&
      !cityNames.has(p.ja) &&
      (p.area === 'jp' ? p.prefectures?.length === 1 : !!p.country && !!areaOf(p.country)),
  );
  const wdName = base.sources.find((s) => s.name === 'Wikidata');
  return {
    places: base.places,
    usable,
    countryJa: new Map(cities.cities.map((c) => [c.country, c.countryJa])),
    ref: (p) => `Wikidata「${p.ja}」（${p.sources[0]}、${wdName?.retrievedAt ?? ''}取得、CC0）`,
  };
}

/** 名所 → 都道府県 */
function placeToPref(ctx: KankoContext, p: Place, rng: () => number): Draft {
  const pref = p.prefectures?.[0] as string;
  const others = shuffled(
    nearPrefs(pref).filter((x) => x !== pref),
    rng,
  ).slice(0, 3);
  if (others.length !== 3) throw new Error(`${p.ja}: 誤りの選択肢が足りない`);
  // その県の代表的な名所（知名度の高い順）。誤りの選択肢の説明に使う
  const famous = (x: string) =>
    ctx.places.find((y) => y.area === 'jp' && y.ja !== p.ja && y.prefectures?.includes(x) && /^Q/.test(y.id));
  return {
    id: `geo-kanko-${p.id.toLowerCase()}-pref`,
    category: 'kokunai.geo',
    prompt: `${q(p.ja)}がある都道府県はどれか。`,
    choices: [pref, ...others].map((x) => {
      const f = famous(x);
      return {
        id: x,
        text: x,
        ok: x === pref,
        why:
          x === pref
            ? `${q(p.ja)}は${pref}にある（${kindText(p)}）。`
            : `${q(p.ja)}は${x}ではなく${pref}にある。${f ? `${x}には${q(f.ja)}（${kindText(f)}）がある。` : ''}`,
      };
    }),
    keyPoint: `${q(p.ja)}は${pref}（${kindText(p)}）。`,
    reference: ctx.ref(p),
    source: { url: p.sources[0] as string, retrievedAt: retrieved() },
  };
}

/** 都道府県 → 名所（その県にあるものを選ぶ） */
function prefToPlace(ctx: KankoContext, p: Place, used: Set<string>, rng: () => number): Draft {
  const pref = p.prefectures?.[0] as string;
  const near = new Set(nearPrefs(pref).filter((x) => x !== pref));
  const pool = ctx.usable.filter(
    (y) =>
      y.area === 'jp' &&
      !used.has(y.id) &&
      !y.prefectures?.includes(pref) &&
      near.has(y.prefectures?.[0] as string),
  );
  // 同じ分類を優先し、県が重ならないように選ぶ
  const picked: Place[] = [];
  for (const y of [
    ...shuffled(pool.filter((y) => y.kinds.some((k) => p.kinds.includes(k))).slice(0, 30), rng),
    ...shuffled(pool.slice(0, 60), rng),
  ]) {
    if (picked.length >= 3) break;
    if (!picked.some((z) => z.id === y.id || z.prefectures?.[0] === y.prefectures?.[0])) picked.push(y);
  }
  if (picked.length !== 3) throw new Error(`${pref}: 誤りの選択肢が足りない`);
  for (const y of picked) used.add(y.id);
  return {
    id: `geo-kanko-${p.id.toLowerCase()}-in-pref`,
    category: 'kokunai.geo',
    prompt: `次のうち、${pref}にあるものはどれか。`,
    choices: [p, ...picked].map((y) => ({
      id: y.id,
      text: y.ja,
      ok: y.id === p.id,
      why:
        y.id === p.id
          ? `${q(y.ja)}は${pref}にある（${kindText(y)}）。`
          : `${q(y.ja)}は${pref}ではなく${y.prefectures?.[0]}にある（${kindText(y)}）。`,
    })),
    keyPoint: `${pref}にあるのは${q(p.ja)}（${kindText(p)}）。`,
    reference: [p, ...picked].map(ctx.ref).join('、'),
    source: { url: p.sources[0] as string, retrievedAt: retrieved() },
  };
}

/** 名所（海外の世界遺産）→ 国 */
function placeToCountry(ctx: KankoContext, p: Place, rng: () => number): Draft {
  const iso = p.country as string;
  const others = shuffled(
    (AREAS[areaOf(iso) as string] ?? []).filter((c) => c !== iso && ctx.countryJa.has(c)),
    rng,
  ).slice(0, 3);
  if (others.length !== 3) throw new Error(`${p.ja}: 誤りの選択肢が足りない`);
  const name = (c: string) => ctx.countryJa.get(c) as string;
  return {
    id: `geo-kanko-${p.id.toLowerCase()}-country`,
    category: 'kaigai.geo',
    prompt: `世界遺産${q(p.ja)}がある国はどれか。`,
    choices: [iso, ...others].map((c) => ({
      id: c.toLowerCase(),
      text: name(c),
      ok: c === iso,
      why:
        c === iso
          ? `${q(p.ja)}は${name(c)}にある世界遺産。`
          : `${q(p.ja)}は${name(c)}ではなく${name(iso)}にある。`,
    })),
    keyPoint: `${q(p.ja)}は${name(iso)}の世界遺産。`,
    reference: ctx.ref(p),
    source: { url: p.sources[0] as string, retrievedAt: retrieved() },
  };
}

/** 国 → 名所（その国にある世界遺産を選ぶ） */
function countryToPlace(ctx: KankoContext, p: Place, used: Set<string>, rng: () => number): Draft {
  const iso = p.country as string;
  const area = new Set((AREAS[areaOf(iso) as string] ?? []).filter((c) => c !== iso));
  const pool = ctx.usable.filter(
    (y) => y.area === 'world' && !used.has(y.id) && area.has(y.country as string),
  );
  const picked: Place[] = [];
  for (const y of shuffled(pool.slice(0, 40), rng)) {
    if (picked.length >= 3) break;
    if (!picked.some((z) => z.country === y.country)) picked.push(y);
  }
  if (picked.length !== 3) throw new Error(`${p.ja}: 誤りの選択肢が足りない`);
  for (const y of picked) used.add(y.id);
  const name = (c: string) => ctx.countryJa.get(c) as string;
  return {
    id: `geo-kanko-${p.id.toLowerCase()}-in-country`,
    category: 'kaigai.geo',
    prompt: `次の世界遺産のうち、${name(iso)}にあるものはどれか。`,
    choices: [p, ...picked].map((y) => ({
      id: y.id,
      text: y.ja,
      ok: y.id === p.id,
      why:
        y.id === p.id
          ? `${q(y.ja)}は${name(iso)}にある。`
          : `${q(y.ja)}は${name(iso)}ではなく${name(y.country as string)}にある。`,
    })),
    keyPoint: `${name(iso)}にあるのは${q(p.ja)}。`,
    reference: [p, ...picked].map(ctx.ref).join('、'),
    source: { url: p.sources[0] as string, retrievedAt: retrieved() },
  };
}

let retrievedAt = '';
const retrieved = () => retrievedAt;

/**
 * 問題集1つ分。名所→県・県→名所・名所→国・国→名所を、知名度の高い順に選ぶ。
 * 地方（国内）・国（海外）は一巡するまで重ならないようにする。exclude は前の問題集で主題にした名所。
 */
export interface Batch {
  name: string;
  /** 名所→県、県→名所、名所→国、国→名所 の問題数 */
  counts: [number, number, number, number];
}
export const BATCHES: Batch[] = [
  { name: 'kanko-first10', counts: [3, 2, 3, 2] },
  { name: 'kanko-batch2', counts: [9, 9, 6, 6] },
  { name: 'kanko-batch3', counts: [9, 9, 6, 6] },
];

export function batch(b: Batch, exclude: ReadonlySet<string>): Draft[] {
  const ctx = context();
  retrievedAt = loadKanko().sources.find((s) => s.name === 'Wikidata')?.retrievedAt ?? '';
  const rng = rngFrom(seedOf(b.name));
  const used = new Set<string>(exclude);
  const take = (area: 'jp' | 'world', n: number) => {
    const out: Place[] = [];
    const areasUsed = new Set<string>();
    while (out.length < n) {
      const p = ctx.usable.find(
        (x) =>
          x.area === area &&
          !used.has(x.id) &&
          !areasUsed.has(x.area === 'jp' ? regionOf(x.prefectures?.[0] as string) : (x.country as string)),
      );
      if (!p) {
        if (!areasUsed.size) break;
        areasUsed.clear(); // 一巡した
        continue;
      }
      used.add(p.id);
      areasUsed.add(p.area === 'jp' ? regionOf(p.prefectures?.[0] as string) : (p.country as string));
      out.push(p);
    }
    if (out.length < n) throw new Error(`${b.name}: 名所が足りない`);
    return out;
  };
  const [a1, a2, a3, a4] = b.counts;
  const jp = take('jp', a1 + a2);
  const world = take('world', a3 + a4);
  return [
    ...jp.slice(0, a1).map((p) => placeToPref(ctx, p, rng)),
    ...jp.slice(a1).map((p) => prefToPlace(ctx, p, used, rng)),
    ...world.slice(0, a3).map((p) => placeToCountry(ctx, p, rng)),
    ...world.slice(a3).map((p) => countryToPlace(ctx, p, used, rng)),
  ];
}

/** 問題 ID から主題の名所（Wikidata ID）を取り出す */
export const subjectOf = (id: string) => /^geo-kanko-(q\d+)-/.exec(id)?.[1]?.toUpperCase();

/** 正解を基本リストから計算し直し、別解がないことを確かめる */
export function checkDraft(ctx: KankoContext, d: Draft): void {
  const byName = new Map(ctx.places.map((p) => [p.ja, p]));
  const subject = /「(.+?)」/.exec(d.prompt)?.[1];
  for (const c of d.choices) {
    let truth: boolean;
    if (d.id.endsWith('-in-pref')) {
      const pref = /、(.+?)にあるもの/.exec(d.prompt)?.[1] as string;
      truth = !!byName.get(c.text)?.prefectures?.includes(pref);
    } else if (d.id.endsWith('-in-country')) {
      const country = /うち、(.+?)にあるもの/.exec(d.prompt)?.[1] as string;
      truth = ctx.countryJa.get(byName.get(c.text)?.country ?? '') === country;
    } else if (d.id.endsWith('-pref')) truth = !!byName.get(subject as string)?.prefectures?.includes(c.text);
    else truth = ctx.countryJa.get(byName.get(subject as string)?.country ?? '') === c.text;
    if (truth !== c.ok) throw new Error(`${d.id}: ${c.text} の正誤が基本リストと合わない`);
  }
}

// ---------------- 苦手リスト ----------------
export interface WeakEntry {
  heading: string;
  name: string;
  star: boolean;
}
export function parseWeak(text: string): WeakEntry[] {
  const out: WeakEntry[] = [];
  let heading = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      heading = line.replace(/^#+/, '').trim();
      continue;
    }
    if (!heading) throw new Error(`見出しの前に名称がある: ${line}`);
    const star = line.startsWith('*');
    out.push({ heading, name: line.replace(/^\*/, '').trim(), star });
  }
  return out;
}
/** 見出しの中で基本リストと照合する。0件・2件以上は本人に聞く */
export function matchWeak(entries: WeakEntry[], places: Place[]) {
  const prefs = new Set(Object.values(REGIONS).flat());
  const countries = new Set(places.map((p) => p.countryJa).filter(Boolean));
  const result = {
    matched: [] as { entry: WeakEntry; place: Place }[],
    missing: [] as WeakEntry[],
    ambiguous: [] as WeakEntry[],
    badHeading: [] as string[],
  };
  for (const h of new Set(entries.map((e) => e.heading)))
    if (!prefs.has(h) && !countries.has(h)) result.badHeading.push(h);
  for (const e of entries) {
    const inArea = places.filter((p) => p.prefectures?.includes(e.heading) || p.countryJa === e.heading);
    const hits = inArea.filter((p) => p.ja === e.name);
    const loose = hits.length ? hits : inArea.filter((p) => p.ja.includes(e.name));
    if (loose.length === 1) result.matched.push({ entry: e, place: loose[0] as Place });
    else if (loose.length === 0) result.missing.push(e);
    else result.ambiguous.push(e);
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ctx = context();
  const checkedPath = join(outDir, 'checked.json');
  const checked = existsSync(checkedPath)
    ? (JSON.parse(readFileSync(checkedPath, 'utf8')) as Record<string, string>)
    : {};
  const exclude = new Set<string>();
  for (const b of BATCHES) {
    const drafts = batch(b, exclude);
    const total = b.counts.reduce((x, y) => x + y, 0);
    if (drafts.length !== total) throw new Error(`${b.name}: ${total}問にならない（${drafts.length}）`);
    for (const d of drafts) checkDraft(ctx, d);
    const targets = shuffled(
      drafts.map((_, i) => i % 4),
      rngFrom(seedOf(b.name)),
    );
    const bank = withReadings(
      questionBankSchema.parse({
        version: 1,
        questions: drafts.map((d, i) => finish(d, checked, targets[i])),
      }),
      join(outDir, 'readings.json'),
    );
    writeFileSync(join(outDir, `${b.name}.json`), JSON.stringify(bank, null, 2) + '\n');
    for (const q of bank.questions) exclude.add(subjectOf(q.id) as string);
    const active = bank.questions.filter((x) => x.status === 'active').length;
    console.log(
      `${b.name}.json: ${bank.questions.length} 問（active ${active}、確認待ち ${bank.questions.length - active}）`,
    );
  }

  const weakPath = join(root, 'content/private/geo/weak.txt');
  if (existsSync(weakPath)) {
    const m = matchWeak(parseWeak(readFileSync(weakPath, 'utf8')), ctx.places);
    console.log(
      `苦手リスト: 照合 ${m.matched.length}、基本リストにない ${m.missing.length}、候補が複数 ${m.ambiguous.length}、見出しの誤り ${m.badHeading.length}`,
    );
  } else console.log('苦手リスト: まだない（content/private/geo/weak.txt）');
}
