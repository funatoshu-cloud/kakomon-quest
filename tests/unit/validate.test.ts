import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question } from '../../src/content/schema';
import { lintPastQuestion, lintSource, validateBank } from '../../scripts/validate';

// 自作サンプルを過去問の形に変えた架空データ。実際の過去問は使わない。
const sample = JSON.parse(
  readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8'),
) as { questions: Question[] };
const fake = (): Question => ({
  ...structuredClone(sample.questions.find((q) => q.id === 'sample-gyoho-registration-001')!),
  id: 'r5-gyoho-q3',
  source: { kind: 'past', exam: '総合', year: 5, questionNo: 3, retrievedAt: '2026-12-28' },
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

  it('運賃の未確認問題が active なら違反。法令基準日があれば出題してよい（決定15）', () => {
    const q = { ...fake(), category: 'kokunai.fare' as const };
    expect(lintPastQuestion(q)).toContain(
      '運賃・料金・出入国は、法令基準日を付けるか確認するまで needs_review',
    );
    expect(lintPastQuestion({ ...q, status: 'needs_review' })).toEqual([]);
    expect(lintPastQuestion({ ...q, lawBasisDate: '2024-08-01' })).toEqual([]);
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

describe('lintSource（出典の検査）', () => {
  const base = JSON.parse(
    readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8'),
  ) as { questions: Question[] };
  const q0 = base.questions[0]!;
  const past = (src: Partial<Question['source']>): Question => ({
    ...q0,
    id: 'r5-gyoho-q1',
    source: { kind: 'past', exam: 'x', year: 5, questionNo: 1, ...src },
  });
  const own = (src: Partial<Question['source']>, status: Question['status'] = 'active'): Question => ({
    ...q0,
    status,
    source: { kind: 'original', ...src },
  });
  const law = new Map([['test-law-1-1', '旅行業を営もうとする者は、登録を受けなければならない。']]);

  it('過去問は取得日が必須。確認日がなければ照合待ちに数える', () => {
    expect(lintSource(past({})).errors).toContain('過去問は source.retrievedAt（取得日）が必須');
    expect(lintSource(past({ retrievedAt: '2026-12-28' }))).toEqual({ errors: [], unchecked: true });
    expect(lintSource(past({ retrievedAt: '2026-12-28', checkedAt: '2026-12-29' })).unchecked).toBe(false);
  });

  it('出題する自作問題は出典 URL・取得日・確認日が必須。needs_review なら不要', () => {
    expect(lintSource(own({ url: 'https://example.com/', retrievedAt: '2027-01-01' })).errors).toEqual([
      '出題する自作問題は source.checkedAt が必須',
    ]);
    expect(lintSource(own({}, 'needs_review')).errors).toEqual([]);
  });

  it('ボス用で生成器が作った自作問題は、確認日がなくても出題できる（自動検査だけ）', () => {
    const src = { url: 'https://example.com/', retrievedAt: '2027-01-01', method: 'generator' as const };
    const boss: Question = { ...own(src), pool: 'areaBoss', bossTarget: 'geo' };
    expect(lintSource(boss).errors).toEqual([]);
    expect(lintSource(own(src)).errors).toEqual(['出題する自作問題は source.checkedAt が必須']);
    expect(lintSource({ ...boss, source: { ...boss.source, method: 'manual' } }).errors).toEqual([
      '出題する自作問題は source.checkedAt が必須',
    ]);
  });

  it('原文から作った問題は、引用が条項の本文にそのまま含まれること', () => {
    const ok = { url: 'https://example.com/', retrievedAt: '2027-01-01', checkedAt: '2027-01-02' };
    const cite = (quote: string, clauseId = 'test-law-1-1') =>
      own({ ...ok, method: 'fromText', citations: [{ clauseId, quote }] });
    expect(lintSource(cite('登録を受けなければならない'), law).errors).toEqual([]);
    expect(lintSource(cite('登録を受けることができる'), law).errors).toEqual([
      '引用が原文と一致しない: test-law-1-1',
    ]);
    expect(lintSource(cite('登録', 'test-law-9-9'), law).errors).toEqual(['原文がない条項: test-law-9-9']);
    expect(lintSource(own({ ...ok, method: 'fromText' }), law).errors).toEqual([
      '原文から作った問題は source.citations が必須',
    ]);
  });
});
