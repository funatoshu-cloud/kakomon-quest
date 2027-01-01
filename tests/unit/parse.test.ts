// 抽出処理のテスト。データはすべてテスト用に作った架空のもの。
import { describe, expect, it } from 'vitest';
import { answerTableFromTokens } from '../../scripts/lib/answers';
import { parseQuestions, toHalfWidth } from '../../scripts/lib/parse';
import { impliedAnswer } from '../../scripts/assemble';

const paper = `=== page 1 ===
表紙
=== page 2 ===
第1問 以下の問 1.〜問 2.の各設問について、該当するものをそれぞれの選択肢から一つ選び、
問 3.〜問 3.の各設問について、該当するものをそれぞれの選択肢からすべて選び、解答
用紙にマークしなさい。 （配点 4点×3）
問1. 架空の設問その一について、誤っているものは
どれか。
a. 架空の記述
その続き
b. 記述 B
c. 記述 C
d. 記述 D
1
=== page 3 ===
問2. 架空の設問その二はどれか。
a. A
b. B
c. C
d. D
問3. 架空の設問その三をすべて選びなさい。
a. A
b. B
c. C
d. 100 万円
以上
2
`;

describe('parseQuestions', () => {
  const qs = parseQuestions(paper);
  it('設問を分け、指示文から形式と配点を読む', () => {
    expect(qs.map((q) => [q.no, q.format, q.points])).toEqual([
      [1, 'single', 4],
      [2, 'single', 4],
      [3, 'multi', 4],
    ]);
  });
  it('折り返しをつなぎ、ページ番号を除く', () => {
    expect(qs[0]!.prompt).toBe('架空の設問その一について、誤っているものはどれか。');
    expect(qs[0]!.choices[0]!.text).toBe('架空の記述その続き');
    expect(qs[0]!.choices[3]!.text).toBe('記述 D');
    expect(qs[2]!.choices[3]!.text).toBe('100 万円以上');
  });
  it('指示文の「問 3.〜」を設問と取り違えない', () => {
    expect(qs).toHaveLength(3);
  });
});

// 国内・海外の形（架空）: 1問だけの指示文、「と」で並べた指示文、選択肢が1行に並ぶ設問、「第 2問」の空白
const paper2 = `=== page 1 ===
第1問 以下の問 1.の設問について、該当するものを選択肢から一つ選び、解答用紙にマークしなさい。
（配点 3点×1）
問1. 架空の空欄の設問はどれか。
a. 甲 b. 乙 c. 丙 d. 丁
第 2問 以下の問 2.と問 4.の各設問について、該当するものをそれぞれの選択肢からすべて選び、
問 3.の設問について、該当するものを選択肢から一つ選び、解答用紙にマークしなさい。
（配点 2点×3）
問2. 架空の組合せをすべて選びなさい。
a. 甲 − 乙
b. 丙 − 丁
c. 戊 − 己
問3. 架空の設問はどれか。
a. 甲 b. 乙 c. 丙 d. 丁
問4. 架空の設問をすべて選びなさい。
a. A
b. B
c. C
d. D
`;

const paper3 = `=== page 1 ===
第1問 架空の約款に関する問 1.〜問 2.について、その内容が正しいものには a.
を、誤っているものには b. を選び、解答用紙にマークしなさい。 （配点 2点×2）
問1. 架空の記述その一である。
問2. 架空の記述その二である。
第 問 以下の問 3.の設問について、該当するものを選択肢から一つ選び、解答用紙にマークしなさい。（配点 5点×1）
問3. 架空の設問はどれか。
a. 甲 b. 乙 c. 丙 d. 丁
`;

describe('parseQuestions（正誤形式、番号の抜けた大問）', () => {
  it('正誤形式は a. 正しい / b. 誤り の選択肢を作り、「第 問」は前の大問の次にする', () => {
    const qs = parseQuestions(paper3);
    expect(
      qs.map((q) => [q.no, q.section, q.format, q.points, q.choices.map((c) => c.text).join('/')]),
    ).toEqual([
      [1, 1, 'single', 2, '正しい/誤り'],
      [2, 1, 'single', 2, '正しい/誤り'],
      [3, 2, 'single', 5, '甲/乙/丙/丁'],
    ]);
  });
});

describe('parseQuestions（国内・海外の形）', () => {
  it('指示文の形を読み分け、1行に並ぶ選択肢を分ける', () => {
    const qs = parseQuestions(paper2);
    expect(qs.map((q) => [q.no, q.section, q.format, q.points])).toEqual([
      [1, 1, 'single', 3],
      [2, 2, 'multi', 2],
      [3, 2, 'single', 2],
      [4, 2, 'multi', 2],
    ]);
    expect(qs[0]?.choices).toEqual([
      { id: 'a', text: '甲' },
      { id: 'b', text: '乙' },
      { id: 'c', text: '丙' },
      { id: 'd', text: '丁' },
    ]);
    expect(qs[1]?.choices.map((c) => c.id)).toEqual(['a', 'b', 'c']);
  });
  it('keep で指定した設問だけを読む（前の大問の配点を拾わない）', () => {
    const qs = parseQuestions(paper2, (no) => no >= 3);
    expect(qs.map((q) => [q.no, q.points])).toEqual([
      [3, 2],
      [4, 2],
    ]);
  });
});

describe('answerTableFromTokens', () => {
  // 5 列（業法・約款・国内・海外前半・海外後半）。業法は 2 問で終わる
  const tok = (x: number, y: number, s: string) => ({ x, y, s });
  const tokens = [
    tok(50, 700, '問 １．'),
    tok(80, 700, 'c.'),
    tok(150, 700, '問 １．'),
    tok(180, 700, 'b.'),
    tok(250, 700, '問 １．'),
    tok(280, 700, 'a.'),
    tok(350, 700, '問 １．'),
    tok(380, 700, 'a.b.'),
    tok(450, 700, '問 3．'),
    tok(480, 700, 'd.'),
    tok(50, 680, '問 2．'),
    tok(80, 680, 'ａ．ｄ．'),
    tok(150, 680, '問 2．'),
    tok(180, 680, 'c.'),
    tok(250, 680, '問 2．'),
    tok(280, 680, 'b.'),
    tok(350, 680, '問 2．'),
    tok(380, 680, 'c.'),
    // 業法の列は終わり、約款の 3 が左端に来る
    tok(150, 660, '問 3．'),
    tok(180, 660, 'd.'),
    tok(450, 660, '問 4．'),
    tok(480, 660, '全員正解'),
    tok(450, 640, '問 5．'),
    tok(480, 640, 'b.'),
  ];
  const t = answerTableFromTokens(tokens);
  it('位置で列を決める', () => {
    expect([...t.gyoho]).toEqual([
      [1, ['c']],
      [2, ['a', 'd']],
    ]);
    expect(t.yakkan.get(3)).toEqual(['d']);
    expect(t.kaigai.get(1)).toEqual(['a', 'b']);
    expect(t.kaigai.get(3)).toEqual(['d']);
  });
  it('記号のない設問（後ろに設問があるもの）は空の正解になる', () => {
    expect(t.kaigai.get(4)).toEqual([]);
  });
});

describe('impliedAnswer（解説と公式の正解の照合）', () => {
  const per = { a: '正しい。…', b: '誤り。…', c: '正しい。…', d: '誤り。…' };
  it('「正しいもの」を問う設問では正しい選択肢', () => {
    expect(impliedAnswer('次のうち、正しいものをすべて選びなさい。', per)).toEqual(['a', 'c']);
  });
  it('「誤っているもの」を問う設問では誤りの選択肢', () => {
    expect(impliedAnswer('次のうち、誤っているものはどれか。', per)).toEqual(['b', 'd']);
  });
  it('書き出しが判定できなければ null', () => {
    expect(impliedAnswer('正しいもの', { a: 'たぶん正しい', b: '誤り。' })).toBeNull();
  });
});

describe('toHalfWidth', () => {
  it('全角の英数字を半角にする', () => {
    expect(toHalfWidth('問１．ａ．ｄ．')).toBe('問1.a.d.');
  });
});

describe('parseQuestions（令和7年度の形）', () => {
  // 架空の文。「第 1 問」は数字の前後に空白があり見出しだけの行、範囲は「～」（全角チルダ）
  const paper7 = [
    '第 1 問',
    '次の問 1.～問 2.の各設問について、該当するものをそれぞれの選択肢から一つ選び、問 3.の設問について、該当するものを選択肢からすべて選びなさい。（配点 4 点× 3 ）',
    '問1. 甲に関する記述のうち、正しいものはどれか。',
    'a. 甲 b. 乙 c. 丙 d. 丁',
    '問2. 乙に関する記述のうち、正しいものはどれか。',
    'a. 甲 b. 乙 c. 丙 d. 丁',
    '問3. 丙に関する記述のうち、正しいものをすべて選びなさい。',
    'a. 甲 b. 乙 c. 丙',
  ].join('\n');
  it('空白のある見出しと「～」の範囲を読む', () => {
    const qs = parseQuestions(paper7);
    expect(qs.map((q) => [q.no, q.section, q.format, q.points, q.choices.length])).toEqual([
      [1, 1, 'single', 4, 4],
      [2, 1, 'single', 4, 4],
      [3, 1, 'multi', 4, 3],
    ]);
  });
});
