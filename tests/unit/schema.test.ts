import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseQuestionBank } from '../../src/content/load';
import { questionSchema, type Question } from '../../src/content/schema';

const sampleJson = readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8');
const sample = JSON.parse(sampleJson) as { version: 1; contexts: unknown[]; questions: Question[] };
const byId = (id: string) => structuredClone(sample.questions.find((q) => q.id === id)!);

const single = () => byId('sample-kaigai-geo-001');
const multi = () => byId('sample-kokunai-geo-002');
const combination = () => byId('sample-kokunai-geo-003');

const errorsOf = (q: unknown) => {
  const r = questionSchema.safeParse(q);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('サンプル問題', () => {
  it('12問すべてがスキーマを通り、3形式を含む', () => {
    const r = parseQuestionBank(sampleJson);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.bank.questions).toHaveLength(12);
    expect(new Set(r.bank.questions.map((q) => q.format))).toEqual(
      new Set(['single', 'multi', 'combination']),
    );
  });

  it('すべて自作で、解説は draft', () => {
    for (const q of sample.questions) {
      expect(q.source.kind).toBe('original');
      expect(q.explanation.status).toBe('draft');
    }
  });
});

describe('questionSchema の整合チェック', () => {
  it('正解が choices にない設問を拒否する', () => {
    const q = single();
    q.answer = ['nowhere'];
    expect(errorsOf(q)).toContain('正解 nowhere が choices にない');
  });

  it('single で正解が2件なら拒否する', () => {
    const q = single();
    q.answer = ['cambodia', 'laos'];
    expect(errorsOf(q)).toContain('single の正解はちょうど1件');
  });

  it('multi で正解が0件なら拒否する', () => {
    const q = multi();
    q.answer = [];
    expect(errorsOf(q)).toContain('multi の正解は1件以上');
  });

  it('single / multi は全選択肢の理由が必須', () => {
    const q = multi();
    delete q.explanation.perOption['nara'];
    expect(errorsOf(q)).toContain('理由が欠けている: nara');
  });

  it('combination は全記述の理由が必須で、選択肢（組合せ）の理由は不要', () => {
    expect(errorsOf(combination())).toEqual([]);
    const q = combination();
    delete q.explanation.perOption['c'];
    expect(errorsOf(q)).toContain('理由が欠けている: c');
  });

  it('対応する選択肢がない理由を拒否する', () => {
    const q = single();
    q.explanation.perOption['ghost'] = '存在しない選択肢の理由';
    expect(errorsOf(q)).toContain('対応する選択肢がない: ghost');
  });

  it('combination は statements 必須、shuffleable: false 必須', () => {
    const q = combination();
    delete q.statements;
    q.shuffleable = true;
    const errors = errorsOf(q);
    expect(errors).toContain('combination は statements が必須');
    expect(errors).toContain('combination は shuffleable: false');
  });

  it('combination 以外に statements があれば拒否する', () => {
    const q = single() as Question;
    q.statements = [
      { id: 'a', text: 'x' },
      { id: 'b', text: 'y' },
    ];
    expect(errorsOf(q)).toContain('statements は combination だけ');
  });

  it('選択肢 ID の重複を拒否する', () => {
    const q = single();
    q.choices[1]!.id = q.choices[0]!.id;
    expect(errorsOf(q).some((m) => m.startsWith('選択肢 ID が重複'))).toBe(true);
  });

  it('過去問は出典の年度と設問番号が必須', () => {
    const q = single();
    q.source = { kind: 'past' };
    const errors = errorsOf(q);
    expect(errors).toContain('過去問は source.year が必須');
    expect(errors).toContain('過去問は source.questionNo が必須');
  });

  it('status: void（全員正解）を受け付ける', () => {
    const q = single();
    q.status = 'void';
    expect(errorsOf(q)).toEqual([]);
  });

  it('未知のグループを拒否する', () => {
    const q = single() as unknown as Record<string, unknown>;
    q.category = 'kaigai.unknown';
    expect(errorsOf(q).length).toBeGreaterThan(0);
  });
});

describe('parseQuestionBank', () => {
  it('壊れた JSON を拒否する', () => {
    const r = parseQuestionBank('{ "version": 1, ');
    expect(r.ok).toBe(false);
  });

  it('問題 ID の重複を拒否する', () => {
    const bank = structuredClone(sample);
    bank.questions.push(structuredClone(bank.questions[0]!));
    const r = parseQuestionBank(JSON.stringify(bank));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('問題 ID が重複'))).toBe(true);
  });

  it('存在しない資料を参照する設問を拒否する', () => {
    const bank = structuredClone(sample);
    bank.contexts = [];
    const r = parseQuestionBank(JSON.stringify(bank));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.includes('資料 sample-ctx-tz がない'))).toBe(true);
  });

  it('未対応の version を拒否する', () => {
    const r = parseQuestionBank(JSON.stringify({ ...sample, version: 2 }));
    expect(r.ok).toBe(false);
  });
});
