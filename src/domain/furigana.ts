/** 読み仮名（§6-9）: 文を、読みのある語とそれ以外に分ける。 */

export interface Yomi {
  kana: string;
  draft: boolean;
}

export interface Segment {
  text: string;
  yomi?: Yomi;
}

export interface Dictionary {
  words: Map<string, Yomi>;
  /** 語の先頭の字 → その字で始まる語の長さ（長い順） */
  lengthsByHead: Map<string, number[]>;
}

export function makeDictionary(
  entries: Iterable<{ word: string; kana: string; draft: boolean }>,
): Dictionary {
  const words = new Map<string, Yomi>();
  const lengthsByHead = new Map<string, number[]>();
  for (const e of entries) {
    words.set(e.word, { kana: e.kana, draft: e.draft });
    const head = e.word[0];
    if (head === undefined) continue;
    const ls = lengthsByHead.get(head) ?? [];
    if (!ls.includes(e.word.length)) ls.push(e.word.length);
    ls.sort((a, b) => b - a);
    lengthsByHead.set(head, ls);
  }
  return { words, lengthsByHead };
}

/** 左から最長一致で語を探す。読みのない部分はまとめて1つにする。 */
export function segment(text: string, dict: Dictionary): Segment[] {
  const out: Segment[] = [];
  let plain = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i] as string;
    let hit: { word: string; yomi: Yomi } | undefined;
    for (const len of dict.lengthsByHead.get(ch) ?? []) {
      const word = text.slice(i, i + len);
      const yomi = dict.words.get(word);
      if (yomi) {
        hit = { word, yomi };
        break;
      }
    }
    if (hit) {
      if (plain) out.push({ text: plain });
      plain = '';
      out.push({ text: hit.word, yomi: hit.yomi });
      i += hit.word.length;
    } else {
      plain += ch;
      i += 1;
    }
  }
  if (plain) out.push({ text: plain });
  return out;
}
