/**
 * 令和4〜8年度の設問数、形式、配点、グループ別の数（推定）を集計する。
 * 画面と content/private/stats.json には数だけを出す。問題文は出さない。
 * グループはキーワードによる推定で、Phase 5 で問題ごとに確定する。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CategoryId } from '../src/config/areas';
import { readAnswerPdf } from './lib/answers';
import type { SubjectKey } from './lib/parse';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const text = (f: string) => readFileSync(join(root, 'content/private/text', f), 'utf8');

const YEARS: Record<number, { papers: Record<SubjectKey, string>; answers?: string }> = {
  4: {
    papers: {
      gyoho: '2022_eqq01.txt',
      yakkan: '2022_eqq02.txt',
      kokunai: '2022_eqq03.txt',
      kaigai: '2022_eqq04.txt',
    },
    answers: '2022_examsogo_correctan.pdf',
  },
  5: {
    papers: {
      gyoho: '2023_eqq01.txt',
      yakkan: '2023_eqq02.txt',
      kokunai: '2023_eqq03.txt',
      kaigai: '2023_eqq04.txt',
    },
    answers: '2023_examsogo_correctan.pdf',
  },
  6: {
    papers: {
      gyoho: '2024_eqqbis01bis.txt',
      yakkan: '2024_eqqbis02bis.txt',
      kokunai: '2024_eqqbis03bis.txt',
      kaigai: '2024_eqqbis04bis.txt',
    },
    answers: '2024_examsogo_correctan.pdf',
  },
  7: {
    papers: {
      gyoho: '2025_eqqbis01.txt',
      yakkan: '2025_eqqbis02.txt',
      kokunai: '2025-eqqbis03.txt',
      kaigai: '2025_eqqbis04.txt',
    },
    answers: '2025_examsogo_correctan.pdf',
  },
  8: {
    papers: {
      gyoho: 'r8-exam-questions-01.txt',
      yakkan: 'r8-exam-questions-02.txt',
      kokunai: 'r8-exam-questions-03.txt',
      kaigai: 'r8-exam-questions-04.txt',
    },
    answers: 'r8-exam-answers.pdf',
  },
};

/** 正解表の欄外にある配点（全年度で共通だった）。問題用紙の「配点 N点×M」と照合済み */
const POINTS: Record<SubjectKey, [from: number, to: number, pts: number][]> = {
  gyoho: [[1, 25, 4]],
  yakkan: [
    [1, 20, 4],
    [21, 30, 2],
  ],
  kokunai: [
    [1, 20, 2],
    [21, 32, 5],
  ],
  kaigai: [
    [1, 24, 5],
    [25, 44, 2],
    [45, 52, 5],
  ],
};
const pointsOf = (s: SubjectKey, n: number) => POINTS[s].find(([a, b]) => n >= a && n <= b)?.[2] ?? 0;

interface Q {
  no: number;
  header: string;
  prompt: string;
}

/** 問題用紙を、大問の見出しと各設問の冒頭（選択肢の前まで）に分ける。 */
function splitPaper(t: string): Q[] {
  const lines = t.split('\n').map((l) => l.trim());
  const out: Q[] = [];
  let header = '';
  let inHeader = false;
  let cur: Q | null = null;
  let inChoices = false;
  for (const l of lines) {
    if (/^=== page/.test(l)) continue;
    const sec = /^第.{0,2}問\s/.test(l);
    const q = /^問\s*(\d+)\s*[.．]\s*(?![〜～、,])/.exec(l);
    if (sec) {
      header = l;
      inHeader = true;
      continue;
    }
    if (q && Number(q[1]) === (cur?.no ?? 0) + 1) {
      if (cur) out.push(cur);
      cur = { no: Number(q[1]), header, prompt: l };
      inHeader = false;
      inChoices = false;
      continue;
    }
    if (inHeader) header += l;
    else if (cur && !inChoices) {
      if (/^[a-dａ-ｄ]\s*[.．]/.test(l)) inChoices = true;
      else cur.prompt += l;
    }
  }
  if (cur) out.push(cur);
  return out;
}

type Fmt = 'single' | 'multi' | 'truefalse';
function formatOf(q: Q): Fmt {
  if (/正しいものには\s*a/.test(q.header) || /正しい場合には\s*a/.test(q.header)) return 'truefalse';
  if (/すべて選/.test(q.prompt)) return 'multi';
  return 'single';
}

function categoryOf(s: SubjectKey, q: Q): CategoryId {
  const t = q.header + q.prompt;
  switch (s) {
    case 'gyoho':
      if (/禁止|業務改善|取消|受託|代理業|手配業|協会|苦情|弁済業務|社員/.test(q.prompt))
        return 'gyoho.conduct';
      if (/料金|約款|取引条件|書面|広告|標識|外務員|旅程管理|円滑な実施|誇大/.test(q.prompt))
        return 'gyoho.transaction';
      return 'gyoho.registration';
    case 'yakkan':
      if (!/標準旅行業約款/.test(q.header)) return 'yakkan.other';
      if (/手配旅行|渡航手続|旅行相談/.test(q.prompt)) return 'yakkan.other';
      if (/取消料|補償|旅程保証|変更補償金|損害|払い戻|払戻|違約料|責任/.test(q.prompt))
        return 'yakkan.compensation';
      return 'yakkan.package';
    case 'kokunai':
      if (/運賃|料金|ＪＲ|JR|航空|フェリー|貸切バス|宿泊|乗車券|特急|指定|鉄道/.test(t))
        return 'kokunai.fare';
      return 'kokunai.geo';
    case 'kaigai':
      if (/英文|英語/.test(q.header)) return 'kaigai.english';
      if (/旅券|査証|出入国|通関|検疫|免税|入国|出国|ESTA|ビザ|外国人/.test(t)) return 'kaigai.immigration';
      if (/運賃|航空券|適用条件|資料編/.test(t)) return 'kaigai.fare';
      if (/時差|所要時間|飛行時間|コード|時刻|為替|乗継|乗り継/.test(t)) return 'kaigai.practice';
      return 'kaigai.geo';
  }
}

async function main(): Promise<void> {
  const result: Record<string, unknown> = {};
  const rows: string[] = [];
  for (const [y, conf] of Object.entries(YEARS)) {
    const year = Number(y);
    const answers =
      conf.answers && existsSync(join(root, 'content/private/pdf', conf.answers))
        ? await readAnswerPdf(new Uint8Array(readFileSync(join(root, 'content/private/pdf', conf.answers))))
        : null;
    for (const s of Object.keys(conf.papers) as SubjectKey[]) {
      const qs = splitPaper(text(conf.papers[s]));
      const fmt: Record<Fmt, number> = { single: 0, multi: 0, truefalse: 0 };
      const cat: Partial<Record<CategoryId, number>> = {};
      let points = 0;
      let combo = 0;
      let blankAnswers = 0;
      let multiAnswer = 0;
      let mismatch = 0;
      for (const q of qs) {
        const f = formatOf(q);
        fmt[f]++;
        const c = categoryOf(s, q);
        cat[c] = (cat[c] ?? 0) + 1;
        points += pointsOf(s, q.no);
        if (/組合せ/.test(q.prompt)) combo++;
        const a = answers?.[s].get(q.no);
        if (answers && (!a || a.length === 0)) blankAnswers++;
        if (a && a.length > 1) multiAnswer++;
        // 形式と正解の数の矛盾（記号なしの設問は除く）
        if (a && a.length > 0) {
          if ((f === 'single' || f === 'truefalse') && a.length !== 1) mismatch++;
          if (f === 'truefalse' && !['a', 'b'].includes(a[0] ?? '')) mismatch++;
        }
      }
      const answerCount = answers ? answers[s].size : null;
      result[`r${year}-${s}`] = {
        questions: qs.length,
        answerCount,
        points,
        format: fmt,
        combo,
        blankAnswers,
        multiAnswer,
        category: cat,
      };
      rows.push(
        [
          `R${year}`,
          s.padEnd(7),
          String(qs.length).padStart(3),
          answerCount === null ? ' - ' : String(answerCount).padStart(3),
          String(points).padStart(4),
          `一 ${fmt.single} / 全 ${fmt.multi} / 正誤 ${fmt.truefalse}`.padEnd(22),
          `組合せ ${combo}`,
          `記号なし ${blankAnswers}`,
          `矛盾 ${mismatch}`,
          Object.entries(cat)
            .map(([k, v]) => `${k.split('.')[1]} ${v}`)
            .join(', '),
        ].join(' | '),
      );
    }
  }
  writeFileSync(join(root, 'content/private/stats.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    '年度 | 科目    | 問 | 正解表 | 配点 | 形式（一つ／すべて／正誤）| 組合せ | 正解の記号なし | グループ（推定）',
  );
  for (const r of rows) console.log(r);
}

await main();
