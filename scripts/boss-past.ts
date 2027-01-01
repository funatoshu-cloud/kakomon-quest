/**
 * 科目の大ボス（令和7年度、PLAN §4・§15 決定17）の解説ファイルを、問題を読まずに作る。
 * - 本人は戦う前に問題を見ないので、作る側も問題文を表示しない。出力は件数と問題番号だけ
 * - 解説は公式の正解だけ（撃破後に下書きを書く）。グループは問題文のキーワードで推定する
 * - 文字だけでは出せない・確かめられない問題（JR・国内航空、図・地図・下線、資料編の国際運賃、時差）は outdated
 * 使い方: npx tsx scripts/boss-past.ts （続けて assemble.ts r7-<科目>-all を実行する）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { impliedAnswer } from './assemble';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const YEAR = 7;
const LAW_BASIS = '2025-08-01';

interface RawQ {
  id: string;
  no: number;
  prompt: string;
  choices: { id: string; text: string }[];
  answer: string[];
}

/** 文字だけでは出せない・確かめられない問題（問題番号は件数の報告に出してよい） */
const OUTDATED: Record<string, Record<number, string>> = {
  kokunai: {
    ...Object.fromEntries(
      [3, 4, 5, 10, 11, 12, 13, 14, 23].map((n) => [
        n,
        '図・地図・下線などが要る可能性があり、文字だけでは出せない',
      ]),
    ),
    ...Object.fromEntries(
      [26, 27].map((n) => [n, '国内航空は規則の改定が多く、現在の規則で確かめていない（決定15）']),
    ),
    ...Object.fromEntries(
      [28, 29, 30, 31, 32].map((n) => [
        n,
        'JR は2026年3月の運賃改定などで答えが変わる可能性がある（決定14）',
      ]),
    ),
  },
  kaigai: {
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [
        n,
        '国際航空運賃は資料編の表が要るので、運賃の生成器（6月）で差し替える',
      ]),
    ),
    ...Object.fromEntries(
      [11, 12, 20, 34, 35, 36, 40].map((n) => [
        n,
        '図・地図・下線などが要る可能性があり、文字だけでは出せない',
      ]),
    ),
    ...Object.fromEntries(
      [45, 46].map((n) => [n, '時差は時差表が要るので、時差の生成器（6月）で差し替える']),
    ),
  },
};

const has = (t: string, re: RegExp) => (t.match(new RegExp(re.source, 'g')) ?? []).length;
function pick(t: string, groups: [string, RegExp][], fallback: string): string {
  let best = fallback;
  let score = 0;
  for (const [g, re] of groups) {
    const n = has(t, re);
    if (n > score) [best, score] = [g, n];
  }
  return best;
}

function category(subject: string, q: RawQ): string {
  const t = q.prompt + q.choices.map((c) => c.text).join('');
  if (subject === 'gyoho')
    return pick(
      q.prompt.repeat(3) + t,
      [
        ['gyoho.registration', /目的|定義|登録|更新|営業保証金|供託|旅行業務取扱管理者|選任/],
        ['gyoho.transaction', /料金|旅行業約款|取引条件|書面|広告|標識|外務員|旅程管理|証明書/],
        [
          'gyoho.conduct',
          /禁止|業務改善命令|取消|取り消|受託契約|旅行業者代理業|旅行サービス手配業|旅行業協会|弁済業務|苦情/,
        ],
      ],
      'gyoho.conduct',
    );
  if (subject === 'yakkan') {
    if (q.no > 20) return 'yakkan.other';
    return pick(
      q.prompt.repeat(3) + t,
      [
        ['yakkan.package', /募集型|受注型|契約の変更|旅行代金|契約書面|確定書面|契約責任者|団体/],
        [
          'yakkan.compensation',
          /特別補償|補償金|見舞金|旅程保証|変更補償金|損害|責任|取消料|払戻|払い戻|解除/,
        ],
        ['yakkan.other', /手配旅行|渡航手続|旅行相談|宿泊|運送約款|貸切|フェリー|航空|鉄道/],
      ],
      'yakkan.package',
    );
  }
  if (subject === 'kokunai') return q.no <= 20 ? 'kokunai.geo' : 'kokunai.fare';
  // 海外: 1〜8 運賃、9〜16 出入国、17〜24 英語、25〜44 地理、45〜52 は内容で分ける
  if (q.no <= 8) return 'kaigai.fare';
  if (q.no <= 16) return 'kaigai.immigration';
  if (q.no <= 24) return 'kaigai.english';
  if (q.no <= 44) return 'kaigai.geo';
  if (/出入国|入国|出国|査証|ビザ|ESTA|ETA|シェンゲン|検疫|持ち込|旅券|税関/.test(t))
    return 'kaigai.immigration';
  if (/クルーズ|ホテル|客室|料理|鉄道/.test(t)) return 'kaigai.geo';
  return 'kaigai.practice';
}

function perOption(q: RawQ): Record<string, string> {
  const pos = Object.fromEntries(
    q.choices.map((c) => [
      c.id,
      q.answer.includes(c.id) ? '該当する。公式の正解。' : '該当しない。公式の正解ではない。',
    ]),
  );
  const imp = impliedAnswer(q.prompt, pos);
  if (imp && imp.join() === [...q.answer].sort().join()) return pos;
  const neg = Object.fromEntries(
    q.choices.map((c) => [
      c.id,
      q.answer.includes(c.id)
        ? '誤り。公式の正解（誤っている記述）。'
        : '正しい。公式の正解ではないので、正しい記述として扱う。',
    ]),
  );
  const imp2 = impliedAnswer(q.prompt, neg);
  if (imp2 && imp2.join() === [...q.answer].sort().join()) return neg;
  throw new Error(`${q.id}: 解説の書き出しで公式の正解を表せない`);
}

/** outdated の問題は出さないので、書き出しの検査ができなくても（選択肢が取れないなど）止めない */
function safePerOption(q: RawQ): Record<string, string> {
  try {
    return perOption(q);
  } catch {
    return Object.fromEntries(
      q.choices.map((c) => [
        c.id,
        q.answer.includes(c.id) ? '該当する。公式の正解。' : '該当しない。公式の正解ではない。',
      ]),
    );
  }
}

const SUBJECT_JA: Record<string, string> = {
  gyoho: '旅行業法及びこれに基づく命令',
  yakkan: '旅行業約款、運送約款及び宿泊約款',
  kokunai: '国内旅行実務',
  kaigai: '海外旅行実務',
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const subject of ['gyoho', 'yakkan', 'kokunai', 'kaigai']) {
    const name = `r${YEAR}-${subject}-all`;
    const raw = JSON.parse(readFileSync(join(root, 'content/private/raw', `${name}.json`), 'utf8')) as {
      questions: RawQ[];
    };
    const explanations: Record<string, unknown> = {};
    const count = new Map<string, number>();
    for (const q of raw.questions) {
      const cat = category(subject, q);
      count.set(cat, (count.get(cat) ?? 0) + 1);
      const why = OUTDATED[subject]?.[q.no];
      explanations[q.id] = {
        category: cat,
        keyPoint: `公式の正解は ${q.answer.join('・')}。解説は、この大ボスを撃破した後に書く（令和${YEAR}年度の問題は、戦う前に本人が見ないため）。`,
        perOption: why ? safePerOption(q) : perOption(q),
        reference: `公式の正解表（令和${YEAR}年度 ${SUBJECT_JA[subject]} 問${q.no}）`,
        ...(why ? { outdated: why } : {}),
      };
    }
    writeFileSync(
      join(root, 'content/private/explanations', `${name}.json`),
      JSON.stringify(
        { lawBasisDate: LAW_BASIS, pool: 'areaBoss', bossTarget: subject, explanations },
        null,
        2,
      ) + '\n',
    );
    const out = Object.keys(OUTDATED[subject] ?? {}).length;
    console.log(`${name}: ${raw.questions.length} 問（outdated ${out}）`, Object.fromEntries(count));
  }
}
