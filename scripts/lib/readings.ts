/**
 * 読み仮名の台帳（§6-9）。
 * - 語ごとに1件。from: wikidata（地名の仮名表記）/ dict（形態素解析。推測）/ manual（本人の指示で直した読み）
 * - manual と checkedAt のある読みは、作り直しても変えない
 * - 同じ語に別の読みが出たら alt に残し、照合用ページで知らせる
 */
import type { QuestionBank, Reading } from '../../src/content/schema';

export type ReadingFrom = 'wikidata' | 'dict' | 'manual';

export interface StoredReading {
  kana: string;
  from: ReadingFrom;
  checkedAt?: string;
  alt?: string[];
}

export interface ReadingStore {
  version: 1;
  words: Record<string, StoredReading>;
}

/** 形態素解析の結果（kuromoji の必要な部分だけ） */
export interface Token {
  surface_form: string;
  pos: string;
  pos_detail_1: string;
  reading?: string;
}

const HAN = /\p{Script=Han}/u;
const KANA = /^[\u3041-\u309f\u30fc]+$/;

export const hasKanji = (s: string) => HAN.test(s);

/** カタカナをひらがなに。中黒と空白は除く。 */
export function toHiragana(s: string): string {
  return s
    .replace(/[・\s]/g, '')
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** 問題集の中の文（問題文、記述、選択肢、解説、資料）。 */
export function bankTexts(bank: QuestionBank): { questionId: string | null; text: string }[] {
  const out: { questionId: string | null; text: string }[] = [];
  for (const q of bank.questions) {
    const add = (text: string) => out.push({ questionId: q.id, text });
    add(q.prompt);
    q.statements?.forEach((s) => add(s.text));
    q.choices.forEach((c) => add(c.text));
    add(q.explanation.keyPoint);
    Object.values(q.explanation.perOption).forEach(add);
    q.explanation.steps?.forEach(add);
    add(q.explanation.reference);
  }
  for (const c of bank.contexts) {
    out.push({ questionId: null, text: c.title }, { questionId: null, text: c.body });
  }
  return out;
}

/**
 * 形態素を語にまとめる。
 * - 接頭詞は次の語に、接尾（県・者・金など）は前の語につなげる
 * - 漢字1字の形態素が2つ以上続いたら1語にする（辞書にない固有名詞: 兼/六/園 → 兼六園）
 * - 数の後の漢字（助数詞: 3日、三日など）は読みが変わるので除く。漢数字だけの語も除く
 * - 漢字を含み、読みが取れた語だけを返す
 */
export function wordsFromTokens(input: Token[]): { word: string; kana: string }[] {
  const tokens = joinSingleKanji(input);
  const merged: { surface: string; reading: string | null; numeric: boolean }[] = [];
  let prefix: { surface: string; reading: string | null } | null = null;
  for (const t of tokens) {
    const reading = t.reading && t.reading !== '*' ? t.reading : null;
    const numeric = t.pos_detail_1 === '数';
    if (t.pos === '接頭詞') {
      prefix = { surface: t.surface_form, reading };
      continue;
    }
    let cur = { surface: t.surface_form, reading, numeric };
    if (prefix) {
      cur = {
        surface: prefix.surface + cur.surface,
        reading: prefix.reading && cur.reading ? prefix.reading + cur.reading : null,
        numeric: false,
      };
      prefix = null;
    }
    const prev = merged[merged.length - 1];
    if (t.pos === '名詞' && t.pos_detail_1 === '接尾' && prev) {
      if (prev.numeric) {
        prev.surface += cur.surface;
        prev.reading = null; // 助数詞は除く
        continue;
      }
      if (hasKanji(prev.surface) || hasKanji(cur.surface)) {
        prev.surface += cur.surface;
        prev.reading = prev.reading && cur.reading ? prev.reading + cur.reading : null;
        continue;
      }
    }
    merged.push(cur);
  }
  return merged
    .filter((m) => hasKanji(m.surface) && m.reading)
    .map((m) => ({ word: m.surface, kana: toHiragana(m.reading as string) }))
    .filter((w) => KANA.test(w.kana) && !/[0-9０-９]/.test(w.word));
}

const isOneKanji = (t: Token) => [...t.surface_form].length === 1 && hasKanji(t.surface_form);

function joinSingleKanji(tokens: Token[]): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    let j = i;
    while (j < tokens.length && isOneKanji(tokens[j] as Token)) j++;
    if (j - i >= 2) {
      const run = tokens.slice(i, j);
      const first = run[0] as Token;
      const readings = run.map((t) => (t.reading && t.reading !== '*' ? t.reading : null));
      out.push({
        surface_form: run.map((t) => t.surface_form).join(''),
        // 数で始まる並び（三日など）は助数詞なので読みを付けない
        reading: first.pos_detail_1 === '数' || readings.includes(null) ? undefined : readings.join(''),
        pos: '名詞',
        pos_detail_1: '一般',
      });
      i = j;
    } else {
      const t = tokens[i] as Token;
      // 漢数字だけの語（三、六など）は読みが文で変わるので付けない
      out.push(t.pos_detail_1 === '数' && hasKanji(t.surface_form) ? { ...t, reading: undefined } : t);
      i++;
    }
  }
  return out;
}

/** 台帳に読みを加える。確定した読み（manual・確認済み）は変えない。 */
export function addReading(store: ReadingStore, word: string, kana: string, from: ReadingFrom): void {
  const cur = store.words[word];
  if (!cur) {
    store.words[word] = { kana, from };
    return;
  }
  if (cur.kana === kana) return;
  const fixed = cur.from === 'manual' || cur.checkedAt !== undefined;
  if (!fixed && from === 'wikidata' && cur.from === 'dict') {
    store.words[word] = { kana, from, alt: [...new Set([...(cur.alt ?? []), cur.kana])] };
    return;
  }
  cur.alt = [...new Set([...(cur.alt ?? []), kana])].filter((k) => k !== cur.kana);
}

/** 問題集に出てくる語の読みを入れる。 */
export function attachReadings(bank: QuestionBank, store: ReadingStore): QuestionBank {
  const all = bankTexts(bank)
    .map((t) => t.text)
    .join('\n');
  const readings: Reading[] = Object.entries(store.words)
    .filter(([word]) => all.includes(word))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([word, r]) => ({ word, kana: r.kana, draft: r.checkedAt === undefined }));
  return { ...bank, readings };
}

export const emptyStore = (): ReadingStore => ({ version: 1, words: {} });

/** 台帳を語の順に並べる（差分を見やすくする）。 */
export function sortStore(store: ReadingStore): ReadingStore {
  const words: Record<string, StoredReading> = {};
  for (const k of Object.keys(store.words).sort()) words[k] = store.words[k] as StoredReading;
  return { version: 1, words };
}

/** Wikidata の読みを広げる: 「〇〇国立公園」の読みから「〇〇」の読みも作る（出典は同じ）。 */
export function expandWikidata(words: Record<string, string>): Record<string, string> {
  const out = { ...words };
  for (const [word, kana] of Object.entries(words)) {
    const base = word.replace(/国立公園$/, '');
    if (base !== word && kana.endsWith('こくりつこうえん') && hasKanji(base) && !(base in out)) {
      out[base] = kana.slice(0, -'こくりつこうえん'.length);
    }
  }
  return out;
}
