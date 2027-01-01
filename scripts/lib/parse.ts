/**
 * 抽出テキスト（scripts/pdf-text.ts の出力）を設問と正解に分ける。純粋関数。
 * 問題文は書き換えない。行の折り返しをつなぎ、ページ番号とページ区切りを除くだけ。
 */

export type SubjectKey = 'gyoho' | 'yakkan' | 'kokunai' | 'kaigai';

export const SUBJECT_LABEL: Record<SubjectKey, string> = {
  gyoho: '旅行業法令',
  yakkan: '約款',
  kokunai: '国内旅行実務',
  kaigai: '海外旅行実務',
};

/** 全角の英数字と記号を半角にする（正解表の読み取り用）。 */
export const toHalfWidth = (s: string) =>
  s.replace(/[０-９ａ-ｚＡ-Ｚ．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

export type AnswerTable = Record<SubjectKey, Map<number, string[]>>;

/**
 * 正解表を読む。列は 業法・約款・国内・海外（前半）・海外（後半）の順。
 * 各行の「問N． x.」を、列の順を保ったまま、次に期待する番号が一致する列へ割り当てる。
 */
export function parseAnswerTable(text: string): AnswerTable {
  const streams: { subject: SubjectKey; next: number }[] = [
    { subject: 'gyoho', next: 1 },
    { subject: 'yakkan', next: 1 },
    { subject: 'kokunai', next: 1 },
    { subject: 'kaigai', next: 1 },
  ];
  const table: AnswerTable = { gyoho: new Map(), yakkan: new Map(), kokunai: new Map(), kaigai: new Map() };
  const token = /問\s*(\d+)\s*[.．]\s*((?:[a-dａ-ｄ]\s*[.．]\s*)+)/g;
  let secondKaigai = false;
  for (const raw of text.split('\n')) {
    const line = toHalfWidth(raw);
    const tokens = [...line.matchAll(token)].map((m) => ({
      n: Number(m[1]),
      ans: [...(m[2] ?? '').matchAll(/[a-d]/g)].map((x) => x[0]),
    }));
    if (tokens.length === 0) continue;
    // 1行目で海外の後半列の開始番号が分かる
    if (!secondKaigai && tokens.length === 5 && tokens.every((t, i) => i === 4 || t.n === 1)) {
      streams.push({ subject: 'kaigai', next: tokens[4]?.n ?? 0 });
      secondKaigai = true;
    }
    let col = 0;
    for (const t of tokens) {
      while (col < streams.length && streams[col]?.next !== t.n) col++;
      const s = streams[col];
      if (!s)
        throw new Error(`正解表の読み取りに失敗: 問${t.n} の列が決まらない（行: ${raw.slice(0, 20)}…）`);
      if (table[s.subject].has(t.n)) throw new Error(`正解表で ${s.subject} 問${t.n} が重複`);
      table[s.subject].set(t.n, t.ans);
      s.next++;
      col++;
    }
  }
  return table;
}

export interface RawChoice {
  id: string;
  text: string;
}

export interface RawQuestion {
  no: number;
  section: number;
  prompt: string;
  choices: RawChoice[];
  format: 'single' | 'multi';
  points: number;
}

const isNoise = (line: string) => /^=== page \d+ ===$/.test(line) || /^\d{1,2}$/.test(line.trim());

/** 折り返した行をつなぐ。日本語どうしは詰め、英数字どうしは空白を残す。 */
const joinLines = (lines: string[]) =>
  lines
    .map((l) => l.trim())
    .filter(Boolean)
    .reduce(
      (acc, l) => (acc && /[A-Za-z0-9,]$/.test(acc) && /^[A-Za-z0-9]/.test(l) ? `${acc} ${l}` : acc + l),
      '',
    );

/**
 * 「第N問」の指示文から、範囲ごとの形式と配点を読み、設問と選択肢 a〜d に分ける。
 * 業法の形式（選択肢が a〜d の記述）に対応。
 */
export function parseQuestions(text: string, keep?: (no: number) => boolean): RawQuestion[] {
  const lines = text.split('\n').filter((l) => !isNoise(l));
  // 令和7年度は「第 1 問」と数字の前後に空白があり、見出しだけの行もある
  const start = lines.findIndex((l) => /^第\s*\d+\s*問(\s|$)/.test(l.trim()));
  if (start < 0) throw new Error('「第N問」が見つからない');

  /** trueFalse: 約款の正誤形式（正しいものは a、誤っているものは b）。選択肢は印刷されていない */
  const ranges: { from: number; to: number; format: 'single' | 'multi'; trueFalse?: boolean }[] = [];
  const points: { from: number; to: number; points: number }[] = [];
  const questions: RawQuestion[] = [];
  let section = 0;
  let cur: { no: number; prompt: string[]; choices: { id: string; lines: string[] }[] } | null = null;
  let header: string[] = [];

  const flushHeader = () => {
    const h = joinLines(header);
    const before = ranges.length;
    // 「問 5.〜問 18.の各設問」（令和7年度は「～」）「問 21.の設問」「問 17.と問 20.の各設問」（国内・海外の形）
    for (const m of h.matchAll(
      /問\s*(\d+)\s*[.．]\s*(?:(〜|～|から|と)\s*問\s*(\d+)\s*[.．]\s*)?の(?:各)?設問について、該当するものを(?:それぞれの)?選択肢から(一つ|すべて)選/g,
    )) {
      const from = Number(m[1]);
      const to = m[3] ? Number(m[3]) : from;
      const format = m[4] === '一つ' ? 'single' : 'multi';
      if (m[2] === 'と') ranges.push({ from, to: from, format }, { from: to, to, format });
      else ranges.push({ from, to, format });
    }
    // 「問 21.〜問 25.について、その内容が正しいものには a. を、誤っているものには b. を選び」
    for (const m of h.matchAll(
      /問\s*(\d+)\s*[.．]\s*(?:[〜～]\s*問\s*(\d+)\s*[.．]\s*)?について、その内容が正しい(?:もの|場合)には\s*a\s*[.．]\s*を、誤っている(?:もの|場合)には\s*b\s*[.．]\s*を選/g,
    )) {
      const from = Number(m[1]);
      ranges.push({ from, to: m[2] ? Number(m[2]) : from, format: 'single', trueFalse: true });
    }
    // 「配点 4点×25」: この大問の先頭から25問が各4点
    const p = /配点\s*(\d+)\s*点\s*×\s*(\d+)/.exec(h);
    // この指示文で読んだ範囲の先頭（飛ばした設問があっても、前の大問の範囲を拾わない）
    const first = Math.min(...ranges.slice(before).map((r) => r.from));
    if (p && Number.isFinite(first)) {
      points.push({ from: first, to: first + Number(p[2]) - 1, points: Number(p[1]) });
    }
    header = [];
  };
  const flushQuestion = () => {
    if (!cur) return;
    const no = cur.no;
    // keep を渡したら、対象外の設問は読まずに飛ばす（国内・海外の運賃問題など、形の違う大問）
    if (keep && !keep(no)) {
      cur = null;
      return;
    }
    // 後の指示文を優先する（前の大問の配点の範囲が、読めなかった設問の分だけずれることがある）
    const range = ranges.findLast((r) => no >= r.from && no <= r.to);
    const pt = points.findLast((r) => no >= r.from && no <= r.to);
    if (!range) throw new Error(`問${no} の形式（一つ／すべて）が指示文にない`);
    if (!pt) throw new Error(`問${no} の配点が指示文にない`);
    questions.push({
      no,
      section,
      prompt: joinLines(cur.prompt),
      choices:
        range.trueFalse && cur.choices.length === 0
          ? [
              { id: 'a', text: '正しい' },
              { id: 'b', text: '誤り' },
            ]
          : cur.choices.map((c) => ({ id: c.id, text: joinLines(c.lines) })),
      format: range.format,
      points: pt.points,
    });
    cur = null;
  };

  for (const line of lines.slice(start)) {
    const t = line.trim();
    // 数字の字が抜けた「第 問」は、前の大問の次とする
    const sec = /^第\s*(\d*)\s*問(?:\s+(.*))?$/.exec(t);
    // 指示文の「問 3.〜」「問 3.の設問」「問 3.と問 5.」は設問の始まりではない
    const q = /^問\s*(\d+)\s*[.．]\s*(?![〜～のと])(.*)$/.exec(t);
    const c = /^([a-d])\s*[.．]\s*(.*)$/.exec(t);
    if (sec) {
      flushQuestion();
      section = sec[1] ? Number(sec[1]) : section + 1;
      header = [sec[2] ?? ''];
    } else if (q && (!cur || Number(q[1]) === cur.no + 1 || questions.length === 0)) {
      if (header.length) flushHeader();
      flushQuestion();
      cur = { no: Number(q[1]), prompt: [q[2] ?? ''], choices: [] };
    } else if (c && cur) {
      // 「a. 甲 b. 乙 c. 丙 d. 丁」のように1行に並ぶ選択肢は分ける
      for (const part of t.split(/\s+(?=[b-d]\s*[.．]\s)/)) {
        const m = /^([a-d])\s*[.．]\s*(.*)$/.exec(part);
        if (m) cur.choices.push({ id: m[1] ?? '', lines: [m[2] ?? ''] });
        else cur.choices.at(-1)?.lines.push(part);
      }
    } else if (cur) {
      const last = cur.choices.at(-1);
      if (last) last.lines.push(t);
      else cur.prompt.push(t);
    } else {
      header.push(t);
    }
  }
  flushQuestion();
  return questions;
}
