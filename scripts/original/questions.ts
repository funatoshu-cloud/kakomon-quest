/**
 * 公開データから作る自作問題（PLAN.md §6-5、§6-7）。最初は各10問。
 * - 正解は照合表から計算する。誤りの選択肢が条件を満たさない（別解がない）ことも検査する
 * - 本人が確認するまで status は needs_review。確認したら content/original/checked.json に日付を書く
 * 使い方: npx tsx scripts/original/questions.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { withReadings } from '../readings';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { questionBankSchema, type Question } from '../../src/content/schema';
import { rngFrom, seedOf, shuffled } from '../../src/domain/random';
import { tables } from './tables';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const outDir = join(root, 'content/original');

const PREF_ID: Record<string, string> = {
  北海道: 'hokkaido',
  青森県: 'aomori',
  岩手県: 'iwate',
  宮城県: 'miyagi',
  秋田県: 'akita',
  山形県: 'yamagata',
  福島県: 'fukushima',
  栃木県: 'tochigi',
  群馬県: 'gunma',
  埼玉県: 'saitama',
  東京都: 'tokyo',
  長野県: 'nagano',
  愛知県: 'aichi',
  三重県: 'mie',
  奈良県: 'nara',
  和歌山県: 'wakayama',
  兵庫県: 'hyogo',
  鳥取県: 'tottori',
  島根県: 'shimane',
  広島県: 'hiroshima',
  山口県: 'yamaguchi',
  福岡県: 'fukuoka',
  佐賀県: 'saga',
  長崎県: 'nagasaki',
  熊本県: 'kumamoto',
  大分県: 'oita',
  宮崎県: 'miyazaki',
  鹿児島県: 'kagoshima',
  沖縄県: 'okinawa',
};
const pid = (p: string) => {
  const id = PREF_ID[p];
  if (!id) throw new Error(`都道府県 ID がない: ${p}`);
  return id;
};
/** 資産名をかぎかっこで囲む（名前に「」があれば『』） */
const q = (name: string) => (name.includes('「') ? `『${name}』` : `「${name}」`);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export interface Draft {
  id: string;
  category: Question['category'];
  prompt: string;
  choices: { id: string; text: string; ok: boolean; why: string }[];
  keyPoint: string;
  reference: string;
  source: { url: string; retrievedAt: string };
}

/** target: 正解を置く位置（問題集の中で正解の位置が偏らないように main で割り当てる） */
export function finish(d: Draft, checked: Record<string, string>, target?: number): Question {
  const okCount = d.choices.filter((c) => c.ok).length;
  if (okCount !== 1) throw new Error(`${d.id}: 正解がちょうど1つでない（${okCount}）`);
  // 初めて見るときは並びがそのまま出るので、作るときに並べ替える（問題 ID を種にして毎回同じ並び）。
  // 選択肢 ID は a〜d にして、ID から正解がわからないようにする。
  let order = shuffled(d.choices, rngFrom(seedOf(d.id)));
  if (target !== undefined) {
    const right = order.find((c) => c.ok) as (typeof order)[number];
    order = order.filter((c) => !c.ok);
    order.splice(Math.min(target, order.length), 0, right);
  }
  const choices = order.map((c, i) => ({ ...c, id: 'abcdefgh'[i] as string }));
  const answer = choices.filter((c) => c.ok).map((c) => c.id);
  const checkedAt = checked[d.id];
  return {
    id: d.id,
    format: 'single',
    category: d.category,
    prompt: d.prompt,
    choices: choices.map(({ id, text }) => ({ id, text })),
    answer,
    points: 2,
    explanation: {
      keyPoint: d.keyPoint,
      perOption: Object.fromEntries(choices.map((c) => [c.id, `${c.ok ? '該当する。' : '誤り。'}${c.why}`])),
      reference: d.reference,
      status: 'draft',
    },
    pool: 'practice',
    source: {
      kind: 'original',
      method: 'manual',
      url: d.source.url,
      retrievedAt: d.source.retrievedAt,
      ...(checkedAt ? { checkedAt } : {}),
    },
    status: checkedAt ? 'active' : 'needs_review',
    shuffleable: true,
  };
}

// ---------------- 地理（世界遺産・国立公園） ----------------
function geo(): Draft[] {
  const W = tables.whs();
  const P = tables.parks();
  const site = (name: string) => {
    const s = W.sites.find((x) => x.name.startsWith(name));
    if (!s) throw new Error(`世界遺産がない: ${name}`);
    return s;
  };
  const park = (name: string) => {
    const p = P.parks.find((x) => x.name === name);
    if (!p) throw new Error(`国立公園がない: ${name}`);
    return p;
  };
  const wsrc = { url: W.source.url, retrievedAt: W.source.retrievedAt };
  const psrc = { url: P.source.url, retrievedAt: P.source.retrievedAt };
  const wref = `${W.source.name}（${W.source.url}）`;
  const pref = `${P.source.name}（${P.source.url}）`;
  const jp = (ps: string[]) => ps.join('・');
  const drafts: Draft[] = [];
  const shortName = (n: string) =>
    q(
      n
        .replace(/[‐-].*$/, '')
        .replace(/（.*）$/, '')
        .replace(/[ \u3000].*$/, ''),
    );
  /** その県について覚えておくとよいこと（世界遺産と国立公園）。except は説明中の資産・公園 */
  const prefFacts = (p: string, except: string[] = []) => {
    const ws = W.sites
      .filter((x) => x.prefectures.includes(p) && !except.includes(x.name))
      .map((x) => shortName(x.name));
    const ps = P.parks
      .filter((x) => x.prefectures.includes(p) && !except.includes(x.name))
      .map((x) => x.name);
    const list = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join('、')}など` : xs.join('、'));
    if (!ws.length && !ps.length) return `${p}には世界遺産も国立公園もない。`;
    const w = ws.length ? `${p}の世界遺産は${list(ws)}。` : `${p}に世界遺産はない。`;
    const n = ps.length ? `国立公園は${list(ps)}。` : '国立公園はない。';
    return w + n;
  };
  /** 同じ県にあるほかの世界遺産 */
  const neighbours = (s: (typeof W.sites)[number]) => {
    const others = W.sites
      .filter((x) => x.name !== s.name && x.prefectures.some((p) => s.prefectures.includes(p)))
      .map((x) => shortName(x.name));
    return others.length
      ? `同じ都道府県にはほかに${others.slice(0, 3).join('、')}${others.length > 3 ? 'など' : ''}がある。`
      : '';
  };

  // 名所 → 県（世界遺産）
  const sitePref = (key: string, name: string, others: string[]) => {
    const s = site(name);
    const [answerPref] = s.prefectures;
    if (s.prefectures.length !== 1 || !answerPref) throw new Error(`${name}: 1県だけの資産を選ぶ`);
    const all = [answerPref, ...others];
    drafts.push({
      id: `geo-whs-${key}-pref`,
      category: 'kokunai.geo',
      prompt: `世界遺産${q(s.name)}がある県はどれか。`,
      choices: all.map((p) => ({
        id: pid(p),
        text: p,
        ok: s.prefectures.includes(p),
        why: s.prefectures.includes(p)
          ? `${q(s.name)}は${p}にあり、${s.year}年に世界${s.type}遺産に記載された。${neighbours(s)}`
          : `${q(s.name)}は${p}ではなく${answerPref}にある。${prefFacts(p)}`,
      })),
      keyPoint: `${q(s.name)}は${answerPref}（${s.year}年記載、${s.type}遺産）。`,
      reference: wref,
      source: wsrc,
    });
  };
  sitePref('iwami-ginzan', '石見銀山', ['鳥取県', '山口県', '広島県']);
  sitePref('tomioka', '富岡製糸場', ['栃木県', '埼玉県', '長野県']);
  sitePref('munakata', '「神宿る島」', ['佐賀県', '長崎県', '大分県']);

  // 説明 → 名所（世界自然遺産）
  const describe = (
    key: string,
    prompt: string,
    test: (s: (typeof W.sites)[number]) => boolean,
    names: string[],
    keyPoint: string,
  ) => {
    drafts.push({
      id: `geo-whs-${key}`,
      category: 'kokunai.geo',
      prompt,
      choices: names.map((n, i) => {
        const s = site(n);
        return {
          id: `s${i + 1}`,
          text: s.name,
          ok: test(s),
          why: `${q(s.name)}は${jp(s.prefectures)}にあり、${s.year}年に世界${s.type}遺産に記載された。${neighbours(s)}`,
        };
      }),
      keyPoint,
      reference: wref,
      source: wsrc,
    });
  };
  describe(
    'shirakami',
    '1993年に世界自然遺産に記載された資産のうち、青森県と秋田県にまたがるものはどれか。',
    (s) => s.year === 1993 && s.type === '自然' && same(s.prefectures, ['青森県', '秋田県']),
    ['白神山地', '屋久島', '知床', '小笠原諸島'],
    '白神山地は青森県・秋田県にまたがり、屋久島とともに1993年に日本初の世界自然遺産になった。',
  );
  describe(
    'shiretoko',
    '2005年に世界自然遺産に記載された、北海道にある資産はどれか。',
    (s) => s.year === 2005 && s.type === '自然' && s.prefectures.includes('北海道'),
    ['知床', '白神山地', '小笠原諸島', '屋久島'],
    '知床は北海道にあり、2005年に世界自然遺産に記載された。',
  );

  // 同じ県にある組合せ（世界遺産）
  const pairs: [string, string][] = [
    ['厳島神社', '原爆ドーム'],
    ['姫路城', '法隆寺地域'],
    ['日光の社寺', '富岡製糸場'],
    ['平泉', '白神山地'],
  ];
  drafts.push({
    id: 'geo-whs-same-pref-pair',
    category: 'kokunai.geo',
    prompt: '次の世界遺産の組合せのうち、2つとも同じ県にあるものはどれか。',
    choices: pairs.map(([a, b], i) => {
      const x = site(a);
      const y = site(b);
      const common = x.prefectures.filter((p) => y.prefectures.includes(p));
      return {
        id: `p${i + 1}`,
        text: `${x.name} と ${y.name}`,
        ok: common.length > 0,
        why: `${q(x.name)}は${jp(x.prefectures)}、${q(y.name)}は${jp(y.prefectures)}にある。`,
      };
    }),
    keyPoint: '広島県には世界遺産が2つある（原爆ドーム、厳島神社。ともに1996年記載）。',
    reference: wref,
    source: wsrc,
  });

  // 国立公園 → 都道府県
  const parkPrefs = (key: string, name: string, options: string[][], keyPoint: string) => {
    const p = park(name);
    drafts.push({
      id: `geo-np-${key}-prefs`,
      category: 'kokunai.geo',
      prompt:
        p.prefectures.length === 1
          ? `${p.name}がある県はどれか。`
          : `${p.name}がまたがる県の組合せはどれか。`,
      choices: options.map((ps, i) => {
        const owner = P.parks.find((x) => same(x.prefectures, ps));
        return {
          id: ps.length === 1 ? pid(ps[0] as string) : `c${i + 1}`,
          text: jp(ps),
          ok: same(p.prefectures, ps),
          why: same(p.prefectures, ps)
            ? `${p.name}は${jp(p.prefectures)}${p.prefectures.length === 1 ? 'にある' : 'にまたがる'}（${p.designated.slice(0, 4)}年指定）。`
            : `${p.name}は${jp(p.prefectures)}にある。${
                owner
                  ? `${jp(ps)}にまたがるのは${owner.name}。`
                  : ps.length === 1
                    ? prefFacts(ps[0] as string, [p.name])
                    : ''
              }`,
        };
      }),
      keyPoint,
      reference: pref,
      source: psrc,
    });
  };
  parkPrefs(
    'aso-kuju',
    '阿蘇くじゅう国立公園',
    [
      ['熊本県', '大分県'],
      ['熊本県', '宮崎県'],
      ['大分県', '宮崎県'],
      ['熊本県', '鹿児島県'],
    ],
    '阿蘇くじゅう国立公園は熊本県・大分県にまたがる。',
  );
  parkPrefs(
    'towada-hachimantai',
    '十和田八幡平国立公園',
    [
      ['青森県', '岩手県', '秋田県'],
      ['青森県', '岩手県', '宮城県'],
      ['岩手県', '秋田県', '山形県'],
      ['青森県', '秋田県', '山形県'],
    ],
    '十和田八幡平国立公園は青森県・岩手県・秋田県。青森県・岩手県・宮城県の沿岸は三陸復興国立公園。',
  );
  parkPrefs(
    'ise-shima',
    '伊勢志摩国立公園',
    [['三重県'], ['奈良県'], ['和歌山県'], ['愛知県']],
    '伊勢志摩国立公園は三重県だけにある。',
  );

  // 説明 → 国立公園
  const names = ['やんばる国立公園', '慶良間諸島国立公園', '西表石垣国立公園', '奄美群島国立公園'];
  drafts.push({
    id: 'geo-np-yanbaru',
    category: 'kokunai.geo',
    prompt: '沖縄県にある国立公園のうち、2016年に指定されたものはどれか。',
    choices: names.map((n, i) => {
      const p = park(n);
      return {
        id: `n${i + 1}`,
        text: p.name,
        ok: p.prefectures.includes('沖縄県') && p.designated.startsWith('2016'),
        why: `${p.name}は${jp(p.prefectures)}にあり、${p.designated.slice(0, 4)}年に指定された。`,
      };
    }),
    keyPoint: 'やんばる国立公園は沖縄島北部にあり、2016年に指定された。',
    reference: pref,
    source: psrc,
  });
  return drafts;
}

// ---------------- 都市・空港・航空会社コード ----------------
function codes(): Draft[] {
  const C = tables.codes();
  const [oa, optd, wdSrc] = C.sources as [
    (typeof C.sources)[0],
    (typeof C.sources)[0],
    (typeof C.sources)[0],
  ];
  const src = { url: optd.url, retrievedAt: optd.retrievedAt };
  const ref = `${oa.name}（${oa.url}）、${optd.name}（${optd.url}）、${wdSrc.name}`;
  const drafts: Draft[] = [];

  // 使うのは主要都市の表（content/original/tables/cities-major.json）にある都市と空港だけ
  const M = JSON.parse(readFileSync(join(root, 'content/original/tables/cities-major.json'), 'utf8')) as {
    cities: {
      cityCode: string;
      ja: string;
      country: string;
      countryJa: string;
      airports: { code: string; ja: string }[];
    }[];
  };
  const majorCity = (cc: string) => {
    const c = M.cities.find((x) => x.cityCode === cc);
    if (!c) throw new Error(`主要都市の表にない都市: ${cc}`);
    return c;
  };
  const airportsOfCity = (cc: string) => majorCity(cc).airports.map((a) => a.code);
  const airport = (code: string) => {
    const a = C.airport(code);
    if (!a.ourAirports?.scheduled) throw new Error(`${code}: 定期便のある空港でない`);
    const optdA = a.optd.find((p) => p.type.includes('A'));
    if (!optdA) throw new Error(`${code}: OpenTravelData に空港がない`);
    if (optdA.country !== a.ourAirports.country) throw new Error(`${code}: 国が食い違う`);
    const cityCodes = M.cities.filter((c) => c.airports.some((x) => x.code === code)).map((c) => c.cityCode);
    const home = cityCodes.includes(optdA.cities[0] as string) ? optdA.cities[0] : cityCodes[0];
    if (!home) throw new Error(`主要都市の表にない空港: ${code}`);
    const city = majorCity(home as string);
    return {
      code,
      ja: city.airports.find((x) => x.code === code)?.ja as string,
      country: a.ourAirports.country,
      city: city.ja,
      jaCountry: city.countryJa,
      cityCodes,
    };
  };
  const place = (code: string) => {
    const a = airport(code);
    return a.jaCountry !== a.city ? `${a.city}、${a.jaCountry}` : a.city;
  };
  const cityCodeNote = (code: string) => {
    const cs = airport(code).cityCodes;
    if (cs.length === 0) return '';
    return cs.length === 1 && cs[0] === code
      ? '都市コードは空港コードと同じ。'
      : `都市コードは ${cs.join('、')}。`;
  };
  const ALLIANCE: Record<string, string> = {
    'Star Alliance': 'スターアライアンス',
    OneWorld: 'ワンワールド',
    Skyteam: 'スカイチーム',
  };
  const cityName = (code: string) => airport(code).city;

  // 空港コード → 都市
  const codeToCity = (code: string, others: string[]) => {
    const all = [code, ...others];
    drafts.push({
      id: `code-airport-${code.toLowerCase()}-city`,
      category: 'kaigai.practice',
      prompt: `空港コード「${code}」の空港がある都市はどれか。`,
      choices: all.map((c) => ({
        id: c.toLowerCase(),
        text: cityName(c),
        ok: c === code,
        why: `${cityName(c)}（${airport(c).jaCountry}）の空港は ${c}（${airport(c).ja}）。`,
      })),
      keyPoint: `${code} は${airport(code).ja}（${cityName(code)}）。`,
      reference: ref,
      source: src,
    });
  };
  codeToCity('LIS', ['MAD', 'OPO', 'BCN']);
  codeToCity('YVR', ['YYC', 'YYZ', 'YUL']);

  // 空港コード → 国
  const COUNTRY: Record<string, string> = { CH: 'スイス', DE: 'ドイツ', AT: 'オーストリア', FR: 'フランス' };
  const EXAMPLE: Record<string, string> = { DE: 'FRA', AT: 'VIE', FR: 'CDG' };
  for (const [cc, code] of Object.entries(EXAMPLE)) {
    if (airport(code).country !== cc) throw new Error(`${code} は ${cc} の空港でない`);
  }
  const zrh = airport('ZRH');
  drafts.push({
    id: 'code-airport-zrh-country',
    category: 'kaigai.practice',
    prompt: '空港コード「ZRH」の空港がある国はどれか。',
    choices: ['CH', 'DE', 'AT', 'FR'].map((cc) => ({
      id: cc.toLowerCase(),
      text: COUNTRY[cc] as string,
      ok: zrh.country === cc,
      why:
        zrh.country === cc
          ? `ZRH は${zrh.ja}（${COUNTRY[cc]}）。スイスにはほかに GVA（${airport('GVA').ja}）がある。`
          : `ZRH は${COUNTRY[cc]}ではなく、スイスの${zrh.city}にある。${COUNTRY[cc]}の空港の例: ${EXAMPLE[cc]}（${airport(EXAMPLE[cc] as string).ja}）。`,
    })),
    keyPoint: `ZRH はスイスの${zrh.ja}。`,
    reference: ref,
    source: src,
  });

  // 都市 → 空港コード
  const cityToCode = (code: string, others: string[]) => {
    const name = cityName(code);
    drafts.push({
      id: `code-airport-${code.toLowerCase()}-code`,
      category: 'kaigai.practice',
      prompt: `${name}の空港の空港コードはどれか。`,
      choices: [code, ...others].map((c) => ({
        id: c.toLowerCase(),
        text: c,
        ok: c === code,
        why: `${c} は${airport(c).ja}（${place(c)}）。`,
      })),
      keyPoint: `${name}の空港は ${code}（${airport(code).ja}）。`,
      reference: ref,
      source: src,
    });
  };
  cityToCode('ATH', ['IST', 'SOF', 'BEG']);
  cityToCode('DOH', ['AUH', 'DXB', 'BAH']);

  // 都市コード CHI に属する空港の組合せ
  const chi = airportsOfCity('CHI');
  if (chi.includes('CHI')) throw new Error('CHI は空港コードと異なる都市コード');
  const combos: [string, string][] = [
    ['ORD', 'MDW'],
    ['ORD', 'IAH'],
    ['MDW', 'IAD'],
    ['IAH', 'HOU'],
  ];
  drafts.push({
    id: 'code-city-chi-airports',
    category: 'kaigai.practice',
    prompt: '都市コード「CHI」に属する空港の組合せはどれか。',
    choices: combos.map(([a, b], i) => ({
      id: `c${i + 1}`,
      text: `${a} と ${b}`,
      ok: chi.includes(a) && chi.includes(b),
      why: `${a} は${airport(a).ja}（${cityCodeNote(a)}）、${b} は${airport(b).ja}（${cityCodeNote(b)}）。`.replace(
        /。）/g,
        '）',
      ),
    })),
    keyPoint: `都市コード CHI（シカゴ）には ${chi.filter((c) => ['ORD', 'MDW'].includes(c)).join(' と ')} が属する。`,
    reference: ref,
    source: src,
  });

  // 都市コード WAS → 都市
  const was = airportsOfCity('WAS');
  if (was.includes('WAS')) throw new Error('WAS は空港コードと異なる都市コード');
  const cityOpts: [string, string, string][] = [
    ['dc', 'ワシントンD.C.', 'WAS'],
    ['bos', 'ボストン', 'BOS'],
    ['phl', 'フィラデルフィア', 'PHL'],
    ['nyc', 'ニューヨーク', 'NYC'],
  ];
  for (const [, name, cc] of cityOpts)
    if (majorCity(cc).ja !== name) throw new Error(`都市名が表と違う: ${cc} ${name}`);
  drafts.push({
    id: 'code-city-was-city',
    category: 'kaigai.practice',
    prompt: '都市コード「WAS」の都市はどれか。',
    choices: cityOpts.map(([id, name, cc]) => ({
      id,
      text: name,
      ok: cc === 'WAS',
      why:
        cc === 'WAS'
          ? `WAS はワシントンD.C. の都市コード（${was.join('、')} が属する）。`
          : (() => {
              const aps = airportsOfCity(cc);
              const alsoWas = aps.filter((x) => was.includes(x));
              return `${name}の都市コードは ${cc}（${
                aps.length === 1 && aps[0] === cc ? '空港コードと同じ' : `${aps.join('、')} が属する`
              }）。${alsoWas.length ? `${alsoWas.join('、')} は WAS にも属する。` : ''}`;
            })(),
    })),
    keyPoint: 'WAS はワシントンD.C. の都市コード。IAD（ダレス）と DCA（レーガン・ナショナル）が属する。',
    reference: ref,
    source: src,
  });

  // 空港名（コードを想像しにくい空港）
  const names = ['IAD', 'DCA', 'BWI', 'IAH'];
  drafts.push({
    id: 'code-airport-iad-name',
    category: 'kaigai.practice',
    prompt: '空港コード「IAD」の空港はどれか。',
    choices: names.map((c) => ({
      id: c.toLowerCase(),
      text: airport(c).ja as string,
      ok: c === 'IAD',
      why: `${airport(c).ja}の空港コードは ${c}。${cityCodeNote(c)}`,
    })),
    keyPoint: 'IAD はワシントン・ダレス国際空港。DCA はレーガン・ナショナル空港。',
    reference: ref,
    source: src,
  });

  // 航空会社の2文字コード
  const airline = (code: string, en: string) => {
    const a = C.airline(code);
    if (!a.active.some((x) => x.name === en))
      throw new Error(`${code}: OpenTravelData の現行の航空会社に ${en} がない`);
    const w = a.wikidata.find((x) => x.en === en || x.en.startsWith(en));
    if (!w) throw new Error(`${code}: Wikidata に ${en} がない`);
    return w.ja;
  };
  /** 航空会社の国とアライアンス */
  const airlineNote = (code: string, en: string) => {
    const a = C.airline(code);
    const w = a.wikidata.find((x) => x.en === en || x.en.startsWith(en));
    const al = a.active.find((x) => x.name === en)?.alliance ?? '';
    return `${w?.country ?? ''}、${al ? (ALLIANCE[al] ?? al) : 'アライアンス非加盟'}`;
  };
  const AIRLINES: Record<string, string> = {
    LH: 'Lufthansa',
    LX: 'Swiss International Air Lines',
    OS: 'Austrian Airlines',
    SK: 'Scandinavian Airlines',
    QR: 'Qatar Airways',
    EK: 'Emirates',
    EY: 'Etihad Airways',
    GF: 'Gulf Air',
  };
  drafts.push({
    id: 'code-airline-lh-name',
    category: 'kaigai.practice',
    prompt: '航空会社コード「LH」の航空会社はどれか。',
    choices: ['LH', 'LX', 'OS', 'SK'].map((c) => ({
      id: c.toLowerCase(),
      text: airline(c, AIRLINES[c] as string),
      ok: c === 'LH',
      why: `${airline(c, AIRLINES[c] as string)}（${airlineNote(c, AIRLINES[c] as string)}）のコードは ${c}。`,
    })),
    keyPoint: `LH は${airline('LH', 'Lufthansa')}。`,
    reference: ref,
    source: src,
  });
  drafts.push({
    id: 'code-airline-qr-code',
    category: 'kaigai.practice',
    prompt: `${airline('QR', 'Qatar Airways')}の航空会社コードはどれか。`,
    choices: ['QR', 'EK', 'EY', 'GF'].map((c) => ({
      id: c.toLowerCase(),
      text: c,
      ok: c === 'QR',
      why: `${c} は${airline(c, AIRLINES[c] as string)}（${airlineNote(c, AIRLINES[c] as string)}）。`,
    })),
    keyPoint: `QR は${airline('QR', 'Qatar Airways')}。EK はエミレーツ航空、EY はエティハド航空。`,
    reference: ref,
    source: src,
  });
  return drafts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkedPath = join(outDir, 'checked.json');
  const checked = existsSync(checkedPath)
    ? (JSON.parse(readFileSync(checkedPath, 'utf8')) as Record<string, string>)
    : {};
  for (const [name, drafts] of [
    ['geo-first10', geo()],
    ['codes-first10', codes()],
  ] as const) {
    // 正解の位置を a〜d に均等に割り振る（並びは問題集の名前を種にして毎回同じ）
    const targets = shuffled(
      drafts.map((_, i) => i % 4),
      rngFrom(seedOf(name)),
    );
    const bank = withReadings(
      questionBankSchema.parse({
        version: 1,
        questions: drafts.map((d, i) => finish(d, checked, targets[i])),
      }),
      join(outDir, 'readings.json'),
    );
    writeFileSync(join(outDir, `${name}.json`), JSON.stringify(bank, null, 2) + '\n');
    const active = bank.questions.filter((q) => q.status === 'active').length;
    console.log(
      `${name}.json: ${bank.questions.length} 問（active ${active}、確認待ち ${bank.questions.length - active}）`,
    );
  }
}
