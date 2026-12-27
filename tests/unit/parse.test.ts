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
