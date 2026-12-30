import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Question } from '../../src/content/schema';
import { AppDB } from '../../src/db/db';
import { commitStep, importJson, loadSession, practicePool, reviewStates } from '../../src/db/repo';
import { answer, next, startSession } from '../../src/domain/session';

const sampleJson = readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8');
let d: AppDB;
let n = 0;

beforeEach(() => {
  d = new AppDB(`test-${n++}`);
});
afterEach(async () => {
  await d.delete();
});

describe('問題の読み込み', () => {
  it('不正な JSON を拒否し、何も保存しない', async () => {
    const r = await importJson('{"version":1,"questions":[{"id":"x"}]}', d);
    expect(r.ok).toBe(false);
    expect(await d.questions.count()).toBe(0);
  });

  it('再読み込みで履歴を失わない', async () => {
    expect((await importJson(sampleJson, d)).added).toBe(12);
    const t0 = new Date('2027-01-10T00:00:00Z');
    let s = startSession('L', { kind: 'group', questionIds: ['sample-kokunai-geo-001'] }, {}, t0);
    s = answer(s, ['ritsurin'], true, new Date(t0.getTime() + 5000));
    const r = next(s, new Date(t0.getTime() + 6000));
    await commitStep(r.record, null, d);
    const again = await importJson(sampleJson, d);
    expect(again).toMatchObject({ ok: true, added: 0, updated: 12 });
    expect(await d.attempts.count()).toBe(1);
    expect((await reviewStates(d)).get('q:sample-kokunai-geo-001')?.box).toBe(1);
  });
});

describe('途中再開', () => {
  it('進行と回答を同時に保存し、終わったら消す', async () => {
    const t0 = new Date('2027-01-10T00:00:00Z');
    let s = startSession('L', { kind: 'group', questionIds: ['a', 'b'] }, {}, t0);
    s = answer(s, ['x'], true, t0);
    let r = next(s, t0);
    await commitStep(r.record, r.session, d);
    expect((await loadSession(d))?.done).toEqual(['a']);
    s = answer(r.session, ['x'], true, t0);
    r = next(s, t0);
    await commitStep(r.record, null, d);
    expect(await loadSession(d)).toBeUndefined();
    expect(await d.attempts.count()).toBe(2);
  });
});

describe('practicePool', () => {
  const sample = (JSON.parse(sampleJson) as { questions: Question[] }).questions;
  const past: Question = {
    ...sample[0]!,
    id: 'r5-gyoho-q1',
    source: { kind: 'past', exam: 'x', year: 5, questionNo: 1 },
  };
  it('過去問があるときはサンプルを出さない', () => {
    expect(practicePool(sample)).toHaveLength(12);
    expect(practicePool([...sample, past]).map((q) => q.id)).toEqual(['r5-gyoho-q1']);
  });
  it('サンプル以外の自作問題は、過去問と一緒に出す（サンプルは出さない）', () => {
    const own: Question = { ...sample[1]!, id: 'geo-whs-test-pref' };
    expect(practicePool([...sample, own]).map((q) => q.id)).toEqual(['geo-whs-test-pref']);
    expect(
      practicePool([...sample, own, past])
        .map((q) => q.id)
        .sort(),
    ).toEqual(['geo-whs-test-pref', 'r5-gyoho-q1']);
    expect(practicePool([...sample, { ...own, status: 'needs_review' }])).toHaveLength(12);
  });
  it('ボス用・needs_review・void は出さない', () => {
    const qs: Question[] = [
      { ...past, id: 'r5-gyoho-q2', pool: 'midBoss' },
      { ...past, id: 'r5-gyoho-q3', status: 'needs_review' },
      { ...past, id: 'r5-gyoho-q4', status: 'void' },
      past,
    ];
    expect(practicePool(qs).map((q) => q.id)).toEqual(['r5-gyoho-q1']);
  });
});
