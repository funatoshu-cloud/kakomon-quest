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

export const JR_RULES = ['validity', 'validity-date', 'child', 'student', 'stopover', 'fare'] as const;
export type JrRule = (typeof JR_RULES)[number];

const SOURCES: Record<JrRule, { page: string; title: string }> = {
  validity: { page: 'rule04.html', title: '乗車券の有効期間' },
  'validity-date': { page: 'rule04.html', title: '乗車券の有効期間' },
  child: { page: 'rule06.html', title: 'おとなとこども' },
  student: { page: 'rule08.html', title: '割引乗車券（学生割引乗車券）' },
  stopover: { page: 'rule05.html', title: '途中下車' },
  fare: { page: 'rule13.html', title: '運賃が異なる3社間を利用する場合（キロ程の通算と端数の切り上げの例）' },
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
              : fare(rng);
  return assemble(rule, seed, built, rng);
}
