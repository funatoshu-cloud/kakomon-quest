import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question } from '../../src/content/schema';
import { lintPastQuestion, validateBank } from '../../scripts/validate';

// 自作サンプルを過去問の形に変えた架空データ。実際の過去問は使わない。
const sample = JSON.parse(
  readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8'),
) as { questions: Question[] };
const fake = (): Question => ({
  ...structuredClone(sample.questions.find((q) => q.id === 'sample-gyoho-registration-001')!),
  id: 'r5-gyoho-q3',
  source: { kind: 'past', exam: '総合', year: 5, questionNo: 3 },
});

describe('lintPastQuestion', () => {
  it('規則どおりなら違反なし', () => {
    expect(lintPastQuestion(fake())).toEqual([]);
  });

  it('ID と出典の食い違いを見つける', () => {
    const q = fake();
    q.source.questionNo = 4;
    expect(lintPastQuestion(q)).toContain('ID の番号と source.questionNo が違う');
  });

  it('運賃の未確認問題が active なら違反', () => {
    const q = { ...fake(), category: 'kokunai.fare' as const };
    expect(lintPastQuestion(q)).toContain('運賃・料金・出入国は確認するまで needs_review');
    expect(lintPastQuestion({ ...q, status: 'needs_review' })).toEqual([]);
  });

  it('解説で記号を使うと違反', () => {
    const q = fake();
    q.explanation.keyPoint = '選択肢ウが正しい。';
    expect(lintPastQuestion(q)).toContain('解説で記号（ア、1 など）を使っている');
  });

  it('言い換えだけの理由は違反', () => {
    const q = fake();
    q.explanation.perOption['y3'] = '誤り。';
    expect(lintPastQuestion(q)).toContain('理由が言い換えだけ: y3');
  });

  it('参照先が未確認のまま verified は違反', () => {
    const q = fake();
    q.explanation.status = 'verified';
    expect(lintPastQuestion(q)).toContain('参照先が未確認のまま verified');
  });
});

describe('validateBank', () => {
  it('通ったものだけ bank を返す', () => {
    expect(validateBank(JSON.stringify({ version: 1, questions: [fake()] })).bank).toBeDefined();
    const bad = { ...fake(), source: { kind: 'original' } };
    expect(validateBank(JSON.stringify({ version: 1, questions: [bad] })).bank).toBeUndefined();
  });
});
