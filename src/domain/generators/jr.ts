/**
 * JR の運賃・料金の計算ドリル（PLAN §6-4、決定23）。
 * - 正解はここで計算する（AI に計算させない）。同じ種なら同じ問題になる。
 * - 運賃表は架空（実際の構造に合わせた帯と、作った額）。問題文に「架空」と出す。
 * - 規則は確認できたものだけを使う。出典は JR 東海「きっぷのルール」（2027-01-02 取得）。
 *   幹線と地方交通線、往復割引は、JR 東日本の旅客営業規則が手元にそろってから加える。
 */
import type { Question } from '../../content/schema';
import { generatedId } from '../reviewKey';
import { rngFrom, shuffled, type Rng } from '../random';

export const JR_VERSION = 1;
const RETRIEVED = '2027-01-02';
const RULE_URL = 'https://railway.jr-central.co.jp/ticket-rule/';

export const JR_RULES = [
  'validity',
  'validity-date',
  'child',
  'student',
  'stopover',
  'fare',
  'express-season',
  'express-free',
  'express-green',
  'express-child',
  'express-transfer',
] as const;
export type JrRule = (typeof JR_RULES)[number];

const SOURCES: Record<JrRule, { page: string; title: string }> = {
  validity: { page: 'rule04.html', title: '乗車券の有効期間' },
  'validity-date': { page: 'rule04.html', title: '乗車券の有効期間' },
  child: { page: 'rule06.html', title: 'おとなとこども' },
  student: { page: 'rule08.html', title: '割引乗車券（学生割引乗車券）' },
  stopover: { page: 'rule05.html', title: '途中下車' },
  fare: { page: 'rule13.html', title: '運賃が異なる3社間を利用する場合（キロ程の通算と端数の切り上げの例）' },
  'express-season': { page: 'rule30.html', title: '特急券（シーズン別の指定席特急料金）' },
  'express-free': { page: 'rule28.html', title: '特急券' },
  'express-green': { page: 'rule41.html', title: 'グリーン券（特急・急行のグリーン料金）' },
  'express-child': { page: 'rule06.html', title: 'おとなとこども' },
  'express-transfer': { page: 'rule31.html', title: '特急券（新幹線の特急料金）' },
};

const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`;
const km1 = (n: number) => `${n.toFixed(1)}km`;
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
/** 10円未満を切り捨てる */
const floor10 = (n: number) => Math.floor(n / 10) * 10;

// ---------- 規則（出典のページに書かれた内容だけ） ----------

/** 片道乗車券の有効期間（日）。100kmまで1日、以降200kmごとに1日（rule04） */
export function validityDays(km: number): number {
  const k = Math.ceil(km);
  if (k <= 100) return 1;
  return Math.ceil(k / 200) + 1;
}

/** こどもの運賃: おとなの半額、5円のは数は切り捨て（rule06） */
export const childFare = (adult: number) => floor10(adult / 2);

/** 学生割引: 営業キロ100km超で2割引、10円未満切り捨て（rule08）。適用されなければ null */
export const studentFare = (adult: number, km: number): number | null =>
  Math.ceil(km) > 100 ? floor10((adult * 8) / 10) : null;

// ---------- 架空の幹線運賃表（帯は実際の表の構造に合わせる） ----------

export interface Band {
  from: number;
  to: number;
  fare: number;
}

/** 1〜3, 4〜6, 7〜10, 11〜15 … 46〜50, 51〜100 は10km, 101〜600 は20km, 601〜 は40km ごと */
export function fictionalBands(): Band[] {
  const edges: [number, number][] = [
    [1, 3],
    [4, 6],
    [7, 10],
  ];
  for (let a = 11; a <= 46; a += 5) edges.push([a, a + 4]);
  for (let a = 51; a <= 91; a += 10) edges.push([a, a + 9]);
  for (let a = 101; a <= 581; a += 20) edges.push([a, a + 19]);
  for (let a = 601; a <= 1961; a += 40) edges.push([a, a + 39]);
  // 架空の額: 帯の中央のキロに比例させて10円単位に丸める（実際の額ではない）
  return edges.map(([from, to]) => ({
    from,
    to,
    fare: Math.round((130 + ((from + to) / 2) * 16.5) / 10) * 10,
  }));
}

const BANDS = fictionalBands();
export const bandOf = (km: number): Band => {
  const k = Math.ceil(km);
  const b = BANDS.find((x) => x.from <= k && k <= x.to);
  if (!b) throw new Error(`運賃表にないキロ: ${km}`);
  return b;
};

// ---------- 問題の組み立て ----------

interface Option {
  text: string;
  why: string;
  correct?: boolean;
}

interface Built {
  prompt: string;
  options: Option[];
  keyPoint: string;
  steps: string[];
}

const LETTERS = ['a', 'b', 'c', 'd'];

function assemble(rule: JrRule, seed: number, b: Built, rng: Rng): Question {
  const texts = b.options.map((o) => o.text);
  if (new Set(texts).size !== texts.length) throw new Error(`選択肢が重複: ${rule} ${seed}`);
  if (b.options.filter((o) => o.correct).length !== 1) throw new Error(`正解が1つでない: ${rule} ${seed}`);
  const order = shuffled(b.options, rng);
  const src = SOURCES[rule];
  return {
    id: generatedId(`jr-${rule}`, JR_VERSION, seed),
    format: 'single',
    category: 'kokunai.fare',
    prompt: b.prompt,
    choices: order.map((o, i) => ({ id: LETTERS[i] as string, text: o.text })),
    answer: [LETTERS[order.findIndex((o) => o.correct)] as string],
    points: 5,
    explanation: {
      keyPoint: b.keyPoint,
      perOption: Object.fromEntries(
        order.map((o, i) => [LETTERS[i], `${o.correct ? '正しい。' : '誤り。'}${o.why}`]),
      ),
      steps: b.steps,
      reference: `JR東海「きっぷのルール」${src.title}（${RULE_URL}${src.page}、${RETRIEVED}取得）`,
      status: 'draft',
    },
    pool: 'practice',
    source: { kind: 'original', method: 'generator', url: `${RULE_URL}${src.page}`, retrievedAt: RETRIEVED },
    status: 'needs_review',
    shuffleable: true,
    reviewKey: `gen:jr-${rule}`,
  };
}

/** 帯の境目から1km以上離れたキロ（端数の扱いで答えが割れないように） */
function kmAwayFromEdges(rng: Rng, lo: number, hi: number, edges: number[]): number {
  for (;;) {
    const km = int(rng, lo * 10, hi * 10) / 10;
    if (edges.every((e) => Math.abs(km - e) >= 1.5)) return km;
  }
}

const VALIDITY_EDGES = [100, 200, 400, 600, 800, 1000, 1200, 1400, 1600];

function validity(rng: Rng): Built {
  const km = kmAwayFromEdges(rng, 110, 1500, VALIDITY_EDGES);
  const d = validityDays(km);
  const cands: Option[] = [
    {
      text: `${d}日`,
      why: `${km1(km)}は${d}日。100kmを超えると、200kmまで2日、以降200kmごとに1日を加える。`,
      correct: true,
    },
    {
      text: `${Math.ceil(Math.ceil(km) / 200)}日`,
      why: '「200kmごとに1日」だけで数え、最初の1日を足していない。',
    },
    { text: `${d + 1}日`, why: '1日多い。200kmまでが2日で、そこから200kmごとに1日を加える。' },
    { text: `${d - 1 >= 1 ? d - 1 : d + 2}日`, why: '1日少ない。有効期間には初日を含めて数える。' },
  ];
  return {
    prompt: `営業キロ ${km1(km)} の片道普通乗車券（大都市近郊区間内のみの利用ではない）の有効期間は何日か。`,
    options: uniq(cands, rng, () => `${d + 2}日`, '2日多い。'),
    keyPoint:
      '片道乗車券の有効期間は、100kmまで1日、200kmまで2日、以降200kmごとに1日を加える（初日を含む）。',
    steps: [
      `営業キロ ${km1(km)}（1km未満を切り上げて ${Math.ceil(km)}km）`,
      `${Math.ceil(km)} ÷ 200 を切り上げて ${Math.ceil(Math.ceil(km) / 200)}、これに1日を加えて ${d}日`,
    ],
  };
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const addDays = (m: number, d: number, n: number) => {
  let mm = m;
  let dd = d + n;
  while (dd > (MONTH_DAYS[mm - 1] as number)) {
    dd -= MONTH_DAYS[mm - 1] as number;
    mm = (mm % 12) + 1;
  }
  return `${mm}月${dd}日`;
};

function validityDate(rng: Rng): Built {
  const km = kmAwayFromEdges(rng, 210, 990, VALIDITY_EDGES);
  const d = validityDays(km);
  const m = int(rng, 4, 11);
  const day = int(rng, 20, MONTH_DAYS[m - 1] as number);
  const last = addDays(m, day, d - 1);
  return {
    prompt: `営業キロ ${km1(km)} の片道普通乗車券を、${m}月${day}日から使用開始する。この乗車券の有効期間の最終日はいつか（大都市近郊区間内のみの利用ではない）。`,
    options: [
      {
        text: last,
        why: `有効期間は${d}日で、初日の${m}月${day}日を含めて数えるので${last}まで。`,
        correct: true,
      },
      { text: addDays(m, day, d), why: `初日を含めずに${d}日を数えている。有効期間には初日を算入する。` },
      { text: addDays(m, day, d - 2), why: '有効期間を1日少なく数えている。' },
      { text: addDays(m, day, d + 1), why: '有効期間を1日多く数え、さらに初日を含めていない。' },
    ],
    keyPoint: '有効期間には初日を算入する。初日は時間の長短にかかわらず1日と数える。',
    steps: [`${km1(km)} → 有効期間 ${d}日`, `${m}月${day}日を1日目として数えると、${d}日目は${last}`],
  };
}

/** こどもの半額で5円が出る額（10円単位でも下二桁が奇数の10円） */
function adultFareWithOddTens(rng: Rng, lo: number, hi: number): number {
  for (;;) {
    const f = int(rng, lo / 10, hi / 10) * 10;
    if ((f / 10) % 2 === 1) return f;
  }
}

function child(rng: Rng): Built {
  const adult = adultFareWithOddTens(rng, 1500, 12000);
  const c = childFare(adult);
  return {
    prompt: `おとなの片道普通運賃が ${yen(adult)} の区間を、10歳の小学生1人が乗車する。こどもの片道普通運賃はいくらか。`,
    options: [
      {
        text: yen(c),
        why: `${yen(adult)}の半額は${yen(adult / 2)}。5円のは数を切り捨てて${yen(c)}。`,
        correct: true,
      },
      { text: yen(c + 10), why: '5円のは数を切り上げている。こどもの運賃は切り捨てる。' },
      { text: yen(adult / 2), why: '半額のまま。5円のは数は切り捨てる。' },
      {
        text: yen(floor10((adult * 8) / 10)),
        why: '2割引で計算している。こどもの運賃はおとなの半額（2割引は学生割引）。',
      },
    ],
    keyPoint:
      'こども（6歳以上12歳未満、12歳でも小学生はこども）の運賃はおとなの半額。5円のは数は切り捨てる。',
    steps: [`${yen(adult)} ÷ 2 = ${yen(adult / 2)}`, `5円のは数を切り捨てて ${yen(c)}`],
  };
}

function student(rng: Rng, boundary: boolean): Built {
  // 運賃は架空の表から取る。2割引で10円未満の端数が出る帯を選ぶ
  let km = 100;
  if (!boundary) {
    do km = kmAwayFromEdges(rng, 120, 900, [100]);
    while (((bandOf(km).fare * 8) / 10) % 10 === 0);
  }
  const adult = bandOf(km).fare;
  const s = studentFare(adult, km);
  const off = floor10((adult * 8) / 10);
  const prompt = `営業キロ ${km1(km)} の区間のおとなの片道普通運賃は ${yen(adult)}（架空の運賃）である。学生割引を受けられる学生が、学生割引乗車券を購入しようとする場合の運賃について正しいものはどれか。`;
  if (s === null) {
    return {
      prompt,
      options: [
        {
          text: `学生割引は適用されず ${yen(adult)}`,
          why: `営業キロが100kmを超えないので学生割引は適用されない（100.0kmは「超える」に当たらない）。`,
          correct: true,
        },
        {
          text: `2割引で ${yen(off)}`,
          why: '学生割引は営業キロが100kmを「超える」場合だけ。ちょうど100kmでは適用されない。',
        },
        {
          text: `2割引で ${yen(Math.ceil((adult * 8) / 10 / 10) * 10)}`,
          why: '適用されないうえ、10円未満を切り上げている。',
        },
        {
          text: `1割引で ${yen(floor10((adult * 9) / 10))}`,
          why: '学生割引は2割引。この区間ではそもそも適用されない。',
        },
      ],
      keyPoint: '学生割引は、営業キロが100kmを超える場合に、運賃を2割引（10円未満切り捨て）にする。',
      steps: [`営業キロ ${km1(km)} は100kmを超えない`, `学生割引は適用されず ${yen(adult)}`],
    };
  }
  return {
    prompt,
    options: [
      {
        text: yen(s),
        why: `${yen(adult)} × 0.8 = ${((adult * 8) / 10).toLocaleString('ja-JP')}円。10円未満を切り捨てて${yen(s)}。`,
        correct: true,
      },
      {
        text: yen(Math.ceil((adult * 8) / 10 / 10) * 10),
        why: '10円未満を切り上げている。学生割引は切り捨てる。',
      },
      { text: yen(floor10((adult * 9) / 10)), why: '1割引で計算している。学生割引は2割引。' },
      { text: yen(adult), why: `営業キロが100kmを超える（${km1(km)}）ので、学生割引が適用される。` },
    ],
    keyPoint: '学生割引は、営業キロが100kmを超える場合に、運賃を2割引（10円未満切り捨て）にする。',
    steps: [
      `営業キロ ${km1(km)} は100kmを超える → 学生割引を適用`,
      `${yen(adult)} × 0.8 = ${((adult * 8) / 10).toLocaleString('ja-JP')}円 → 10円未満を切り捨てて ${yen(s)}`,
    ],
  };
}

function stopover(rng: Rng): Built {
  const short = int(rng, 300, 990) / 10;
  const city = int(rng, 1100, 1900) / 10;
  const long = int(rng, 2100, 6800) / 10;
  return {
    prompt: '次の乗車券類のうち、途中下車ができるものはどれか。いずれも後戻りはしないものとする。',
    options: [
      {
        text: `営業キロ ${km1(long)} の片道普通乗車券（大都市近郊区間内のみの利用ではない）`,
        why: '営業キロが100kmを超える普通乗車券なので、後戻りしない限り途中下車できる。',
        correct: true,
      },
      {
        text: `営業キロ ${km1(short)} の片道普通乗車券`,
        why: '営業キロが100kmまでの普通乗車券は途中下車できない。',
      },
      {
        text: `大都市近郊区間内のみを利用する営業キロ ${km1(city)} の片道普通乗車券`,
        why: '大都市近郊区間内のみを利用する普通乗車券は、100kmを超えても途中下車できない。',
      },
      { text: '新幹線の自由席特急券', why: '特急券は途中下車できない（途中下車ができるのは乗車券）。' },
    ],
    keyPoint:
      '100kmまでの普通乗車券、大都市近郊区間内のみの普通乗車券、特急券などの料金券は途中下車できない。',
    steps: [
      '途中下車ができないもの: 100kmまで / 大都市近郊区間内のみ / 回数券 / 特急券・急行券・グリーン券・指定席券など',
    ],
  };
}

const bandText = (b: Band) => `${b.from}〜${b.to}km ${yen(b.fare)}`;

function fare(rng: Rng): Built {
  // 2区間の営業キロ。通算すると帯が変わり、区間ごとの端数切り上げとも結果が違うように選ぶ
  for (;;) {
    const a = int(rng, 300, 1400) / 10;
    const b = int(rng, 300, 1400) / 10;
    const total = Math.round((a + b) * 10) / 10;
    const right = bandOf(total);
    const perSection = bandOf(a).fare + bandOf(b).fare;
    const ceilEach = Math.ceil(a) + Math.ceil(b);
    const truncated = Math.floor(total);
    const wrongCeil = bandOf(ceilEach);
    const wrongFloor = truncated >= 1 ? bandOf(truncated) : right;
    if (a % 1 === 0 || b % 1 === 0) continue;
    if (wrongCeil.fare === right.fare && wrongFloor.fare === right.fare) continue;
    const opts: Option[] = [
      {
        text: yen(right.fare),
        why: `営業キロを通算して ${km1(total)}、1km未満を切り上げて ${Math.ceil(total)}km。運賃表の ${bandText(right)} を使う。`,
        correct: true,
      },
      {
        text: yen(perSection),
        why: `区間ごとに運賃を出して足している（${yen(bandOf(a).fare)} + ${yen(bandOf(b).fare)}）。同じ会社の幹線は営業キロを通算して1つの運賃にする。`,
      },
    ];
    if (wrongCeil.fare !== right.fare)
      opts.push({
        text: yen(wrongCeil.fare),
        why: `区間ごとに1km未満を切り上げてから足している（${Math.ceil(a)} + ${Math.ceil(b)} = ${ceilEach}km）。端数は通算した後に切り上げる。`,
      });
    if (wrongFloor.fare !== right.fare)
      opts.push({
        text: yen(wrongFloor.fare),
        why: `1km未満を切り捨てている（${truncated}km）。端数は切り上げる。`,
      });
    const options = uniqNumbers(opts, rng, right.fare);
    if (!options) continue;
    const used = new Set(options.map((o) => o.text));
    const shown = BANDS.filter((x) => [right, bandOf(a), bandOf(b)].includes(x) || used.has(yen(x.fare)));
    return {
      prompt: [
        `次の区間を、おとな1人が途中下車しないで乗車する。片道普通運賃はいくらか。いずれも同じ会社の幹線とする。`,
        `[行程] A駅 ―（営業キロ ${km1(a)}）― B駅 ―（営業キロ ${km1(b)}）― C駅`,
        `【架空の幹線の普通運賃表】（抜粋）`,
        ...shown.map(bandText),
      ].join('\n'),
      options,
      keyPoint:
        '同じ会社の幹線を続けて乗るときは、営業キロを通算し、1km未満の端数を切り上げてから運賃表を見る。',
      steps: [
        `${km1(a)} + ${km1(b)} = ${km1(total)}`,
        `1km未満を切り上げて ${Math.ceil(total)}km`,
        `運賃表 ${bandText(right)} → ${yen(right.fare)}`,
      ],
    };
  }
}

/** 選択肢が4つにそろうように、足りなければ別の誤りで埋める */
function uniq(cands: Option[], _rng: Rng, extra: () => string, why: string): Option[] {
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const c of cands)
    if (!seen.has(c.text)) {
      seen.add(c.text);
      out.push(c);
    }
  if (out.length < 4) out.push({ text: extra(), why });
  return out.slice(0, 4);
}

/** 金額の選択肢を4つにする。足りなければ近い帯の額を誤りとして足す */
function uniqNumbers(opts: Option[], _rng: Rng, right: number): Option[] | null {
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of opts)
    if (!seen.has(o.text)) {
      seen.add(o.text);
      out.push(o);
    }
  const i = BANDS.findIndex((x) => x.fare === right);
  for (const b of [BANDS[i + 1], BANDS[i - 1], BANDS[i + 2]]) {
    if (out.length >= 4) break;
    if (b && !seen.has(yen(b.fare))) {
      seen.add(yen(b.fare));
      out.push({ text: yen(b.fare), why: `運賃表の帯を読み違えている（${bandText(b)}）。` });
    }
  }
  return out.length === 4 ? out : null;
}

// ---------- 新幹線の特急料金とグリーン料金（rule28〜31、rule41、rule06） ----------

export type Season = '通常期' | '最繁忙期' | '繁忙期' | '閑散期';
export const SEASON_DELTA: Record<Season, number> = { 通常期: 0, 最繁忙期: 400, 繁忙期: 200, 閑散期: -200 };
/** 自由席特急料金は通常期の指定席特急料金から530円引き。グリーン車の特急料金は乗車日の指定席特急料金から530円引き */
export const FREE_SEAT_OFF = 530;

/** 指定席特急料金（シーズン別） */
export const reservedExpress = (normal: number, season: Season) => normal + SEASON_DELTA[season];
/** 自由席特急料金（乗車日にかかわらず） */
export const freeExpress = (normal: number) => normal - FREE_SEAT_OFF;
/** グリーン車を使うときの特急料金 */
export const greenCarExpress = (normal: number, season: Season) =>
  reservedExpress(normal, season) - FREE_SEAT_OFF;
/** こどもの特急料金: 半額、5円のは数は切り捨て */
export const childExpress = (adult: number) => floor10(adult / 2);

/** 架空の特急・急行のグリーン料金表（帯は実際の表に合わせる） */
export const GREEN_BANDS: { to: number; fare: number; label: string }[] = [
  { to: 100, fare: 1200, label: '100kmまで' },
  { to: 200, fare: 2600, label: '200kmまで' },
  { to: 400, fare: 3900, label: '400kmまで' },
  { to: 600, fare: 5100, label: '600kmまで' },
  { to: 800, fare: 6300, label: '800kmまで' },
  { to: Infinity, fare: 7400, label: '801km以上' },
];
export const greenFare = (km: number) => {
  const k = Math.ceil(km);
  return (GREEN_BANDS.find((b) => k <= b.to) as { fare: number }).fare;
};
const greenTable = () =>
  [
    '【架空の特急・急行のグリーン料金表】',
    GREEN_BANDS.map((b) => `${b.label} ${yen(b.fare)}`).join(' / '),
  ].join('\n');

const SEASONS: Season[] = ['最繁忙期', '繁忙期', '閑散期'];
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)] as T;
const normalFare = (rng: Rng) => int(rng, 200, 900) * 10 + 0;

function expressSeason(rng: Rng): Built {
  const n = normalFare(rng);
  const season = pick(rng, SEASONS);
  const right = reservedExpress(n, season);
  const others = SEASONS.filter((x) => x !== season).map((x) => reservedExpress(n, x));
  const cands: Option[] = [
    {
      text: yen(right),
      why: `${season}は通常期の指定席特急料金${SEASON_DELTA[season] > 0 ? `に${SEASON_DELTA[season]}円増し` : `から${-SEASON_DELTA[season]}円引き`}。${yen(n)} → ${yen(right)}。`,
      correct: true,
    },
    ...others.map((x, i) => ({
      text: yen(x),
      why: `${SEASONS.filter((y) => y !== season)[i]}の額。最繁忙期は400円増し、繁忙期は200円増し、閑散期は200円引き。`,
    })),
    { text: yen(n), why: '通常期の額のまま。指定席特急料金はシーズン別になる。' },
  ];
  return {
    prompt: `新幹線の、ある区間の通常期の指定席特急料金は ${yen(n)}（架空の料金）である。この区間を${season}に普通車指定席で乗車するときの、おとな1人の特急料金はいくらか。（シーズン別の指定席特急料金が適用される新幹線とする）`,
    options: uniq(cands, rng, () => yen(n - FREE_SEAT_OFF), '530円引きは自由席やグリーン車の場合。'),
    keyPoint:
      '指定席特急料金はシーズン別: 通常期を基準に、最繁忙期は400円増し、繁忙期は200円増し、閑散期は200円引き。',
    steps: [
      `通常期 ${yen(n)}`,
      `${season} ${SEASON_DELTA[season] >= 0 ? '+' : '−'}${Math.abs(SEASON_DELTA[season])}円 → ${yen(right)}`,
    ],
  };
}

function expressFree(rng: Rng): Built {
  const n = normalFare(rng);
  const season = pick(rng, SEASONS);
  const right = freeExpress(n);
  return {
    prompt: `新幹線の、ある区間の通常期の指定席特急料金は ${yen(n)}（架空の料金）である。この区間を${season}に全区間普通車自由席で乗車するときの、おとな1人の特急料金はいくらか。（シーズン別の指定席特急料金が適用される新幹線とする）`,
    options: [
      {
        text: yen(right),
        why: `自由席特急料金は、乗車日にかかわらず通常期の指定席特急料金から530円引き。${yen(n)} − 530円 = ${yen(right)}。`,
        correct: true,
      },
      {
        text: yen(reservedExpress(n, season) - FREE_SEAT_OFF),
        why: `${season}の増減を加えている。自由席特急料金はシーズンによって変わらない。`,
      },
      {
        text: yen(reservedExpress(n, season)),
        why: `${season}の指定席特急料金。自由席は通常期の指定席特急料金から530円引き。`,
      },
      { text: yen(n - 1000), why: '自由席の割引は530円。' },
    ],
    keyPoint: '自由席特急料金は、乗車日にかかわらず、通常期の指定席特急料金から530円引き。',
    steps: [`通常期の指定席特急料金 ${yen(n)}`, `自由席はシーズンに関係なく 530円引き → ${yen(right)}`],
  };
}

function expressGreen(rng: Rng): Built {
  const n = normalFare(rng);
  const season = pick(rng, SEASONS);
  const km = kmAwayFromEdges(rng, 60, 1000, [100, 200, 400, 600, 800]);
  const g = greenFare(km);
  const exp = greenCarExpress(n, season);
  const right = exp + g;
  return {
    prompt: [
      `新幹線の、ある区間（営業キロ ${km1(km)}）の通常期の指定席特急料金は ${yen(n)}（架空の料金）である。この区間を${season}にグリーン車で乗車するときの、おとな1人の特急料金とグリーン料金の合計額はいくらか。（シーズン別の指定席特急料金が適用される新幹線とする）`,
      greenTable(),
    ].join('\n'),
    options: [
      {
        text: yen(right),
        why: `特急料金は${season}の指定席特急料金 ${yen(reservedExpress(n, season))} から530円引きで ${yen(exp)}。グリーン料金 ${yen(g)} を足して ${yen(right)}。`,
        correct: true,
      },
      {
        text: yen(reservedExpress(n, season) + g),
        why: 'グリーン車を使うときは、特急料金が指定席特急料金から530円引きになる。',
      },
      {
        text: yen(freeExpress(n) + g),
        why: `シーズンの増減を入れていない。グリーン車の特急料金は、乗車日（${season}）の指定席特急料金から530円引き。`,
      },
      {
        text: yen(exp + (GREEN_BANDS.find((b) => b.fare > g)?.fare ?? g - 1000)),
        why: `グリーン料金の帯を読み違えている。${km1(km)}は${GREEN_BANDS.find((b) => b.fare === g)?.label}の ${yen(g)}。`,
      },
    ],
    keyPoint:
      'グリーン車の特急料金は、乗車日の普通車指定席特急料金から530円引き。これにグリーン料金（営業キロで決まる）を足す。',
    steps: [
      `指定席特急料金（${season}） ${yen(n)} ${SEASON_DELTA[season] >= 0 ? '+' : '−'} ${Math.abs(SEASON_DELTA[season])}円 = ${yen(reservedExpress(n, season))}`,
      `グリーン車なので 530円引き → ${yen(exp)}`,
      `グリーン料金（${km1(km)}） ${yen(g)}`,
      `合計 ${yen(right)}`,
    ],
  };
}

function expressChild(rng: Rng): Built {
  const n = normalFare(rng);
  const km = kmAwayFromEdges(rng, 60, 1000, [100, 200, 400, 600, 800]);
  const g = greenFare(km);
  const adultExp = greenCarExpress(n, '通常期');
  const cexp = childExpress(adultExp);
  const right = cexp + g;
  return {
    prompt: [
      `新幹線の、ある区間（営業キロ ${km1(km)}）の通常期の指定席特急料金は ${yen(n)}（架空の料金）である。この区間を通常期に10歳の小学生1人がグリーン車で乗車するときの、特急料金とグリーン料金の合計額はいくらか。`,
      greenTable(),
    ].join('\n'),
    options: [
      {
        text: yen(right),
        why: `特急料金はおとなの ${yen(adultExp)}（${yen(n)} − 530円）の半額で ${yen(cexp)}。グリーン料金はこどもも同額の ${yen(g)}。合計 ${yen(right)}。`,
        correct: true,
      },
      {
        text: yen(cexp + floor10(g / 2)),
        why: 'グリーン料金まで半額にしている。グリーン料金はおとなとこどもで同額。',
      },
      { text: yen(childExpress(n) + g), why: 'グリーン車の530円引きをしていない。' },
      { text: yen(adultExp + g), why: 'おとなの額。こどもの特急料金は半額になる。' },
    ],
    keyPoint: 'こどもの特急料金はおとなの半額（5円のは数は切り捨て）。グリーン料金はおとなと同額。',
    steps: [
      `おとなの特急料金（グリーン車） ${yen(n)} − 530円 = ${yen(adultExp)}`,
      `こどもは半額 → ${yen(cexp)}`,
      `グリーン料金（同額） ${yen(g)}`,
      `合計 ${yen(right)}`,
    ],
  };
}

function expressTransfer(rng: Rng): Built {
  const ab = int(rng, 150, 450) * 10;
  const bc = int(rng, 150, 450) * 10;
  const ac = Math.round(((ab + bc) * 0.72) / 10) * 10;
  const partFree = rng() < 0.5;
  const table = [
    '【架空の新幹線の通常期の指定席特急料金】',
    `A駅〜B駅 ${yen(ab)} / B駅〜C駅 ${yen(bc)} / A駅〜C駅 ${yen(ac)}`,
  ];
  if (partFree) {
    return {
      prompt: [
        'おとな1人が通常期に、A駅からB駅まで新幹線の普通車自由席、B駅で改札口を出ずに乗り継ぎ、B駅からC駅まで普通車指定席を利用する。特急料金はいくらか。',
        ...table,
      ].join('\n'),
      options: [
        {
          text: yen(ac),
          why: `改札口を出ずに乗り継ぐので全区間を通しで計算する。一部区間でも指定席を使うと全区間の指定席特急料金になる（A駅〜C駅 ${yen(ac)}）。`,
          correct: true,
        },
        {
          text: yen(ac - FREE_SEAT_OFF),
          why: '全区間を自由席として計算している。一部区間で指定席を使うと、全区間の指定席特急料金になる。',
        },
        {
          text: yen(ab - FREE_SEAT_OFF + bc),
          why: '区間ごとに分けて計算している。改札口を出なければ通しで計算する。',
        },
        {
          text: yen(ab + bc),
          why: '区間ごとの指定席特急料金を足している。改札口を出なければ通しで計算する。',
        },
      ],
      keyPoint:
        '新幹線の改札口を出ずに乗り継ぐと、特急料金は全乗車区間を通しで計算する。一部区間で指定席を使うと、全区間の指定席特急料金。',
      steps: [
        '改札口を出ずに乗り継ぐ → A駅〜C駅を通しで計算',
        `一部区間が指定席 → 全区間の指定席特急料金 ${yen(ac)}`,
      ],
    };
  }
  return {
    prompt: [
      'おとな1人が通常期に、A駅からB駅まで新幹線の普通車指定席、B駅で改札口を出ずに別の新幹線の列車に乗り継ぎ、B駅からC駅まで普通車指定席を利用する。特急料金はいくらか（乗り継ぎは通しで計算できない例外に当たらないものとする）。',
      ...table,
    ].join('\n'),
    options: [
      {
        text: yen(ac),
        why: `改札口を出ずに乗り継ぐので全区間を通しで計算し、A駅〜C駅の ${yen(ac)}。`,
        correct: true,
      },
      { text: yen(ab + bc), why: '列車ごとに分けて計算している。改札口を出なければ通しで計算する。' },
      { text: yen(ac - FREE_SEAT_OFF), why: '530円引きは自由席やグリーン車の場合。' },
      { text: yen(ac + 200), why: '通常期にシーズンの増額はない。' },
    ],
    keyPoint:
      '新幹線の改札口を出なければ、2つ以上の列車を乗り継いでも特急料金は全乗車区間を通しで計算する（東京駅での乗り継ぎなどの例外を除く）。',
    steps: ['改札口を出ずに乗り継ぐ → A駅〜C駅を通しで計算', `A駅〜C駅の指定席特急料金 ${yen(ac)}`],
  };
}

/** 規則と種から問題を作る。同じ種なら同じ問題 */
export function jrQuestion(rule: JrRule, seed: number): Question {
  const rng = rngFrom(seed);
  const built: Built =
    rule === 'validity'
      ? validity(rng)
      : rule === 'validity-date'
        ? validityDate(rng)
        : rule === 'child'
          ? child(rng)
          : rule === 'student'
            ? student(rng, seed % 3 === 0)
            : rule === 'stopover'
              ? stopover(rng)
              : rule === 'fare'
                ? fare(rng)
                : rule === 'express-season'
                  ? expressSeason(rng)
                  : rule === 'express-free'
                    ? expressFree(rng)
                    : rule === 'express-green'
                      ? expressGreen(rng)
                      : rule === 'express-child'
                        ? expressChild(rng)
                        : expressTransfer(rng);
  return assemble(rule, seed, built, rng);
}
