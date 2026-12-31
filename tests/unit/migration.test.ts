// Phase 2.5 のデータモデル移行のテスト。データはすべて架空。
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { attemptSchema, type Attempt, type Question } from '../../src/content/schema';
import { AppDB } from '../../src/db/db';
import { importJson, keyResolver, metaOf, recordAttempt, reviewStates } from '../../src/db/repo';
import { groupLesson, reviewLesson, type LessonQuestion } from '../../src/domain/lesson';
import { generatedId, parseGeneratedId, reviewKeyOf } from '../../src/domain/reviewKey';
import { replay } from '../../src/domain/srs';
import golden from './fixtures/replay-golden.json';
import { legacyAttempts } from './fixtures/legacy-attempts';

const EXAM = '2027-10-24';
const sampleJson = readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8');
const sample = (JSON.parse(sampleJson) as { questions: Question[] }).questions;

/** 'q:' を外して、移行前（問題 ID で集計）の形にそろえる */
const withoutPrefix = (m: Map<string, unknown>) =>
  Object.fromEntries([...m].map(([k, v]) => [k.replace(/^q:/, ''), v]).sort());

const dbs: Dexie[] = [];
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await Dexie.delete(d.name);
  }
});

describe('旧形式の Attempt', () => {
  it('移行前に記録した復習状態と完全に一致する', () => {
    const states = replay(legacyAttempts(), EXAM);
    expect([...states.keys()].every((k) => k.startsWith('q:'))).toBe(true);
    expect(withoutPrefix(states)).toEqual(golden);
  });

  it('旧形式の記録は今のスキーマでもそのまま通る', () => {
    for (const a of legacyAttempts()) expect(attemptSchema.safeParse(a).success).toBe(true);
  });

  it('復習キーは Attempt → 問題 → q:<questionId> の順で決まる', () => {
    expect(reviewKeyOf({ questionId: 'x' })).toBe('q:x');
    expect(reviewKeyOf({ questionId: 'x' }, { reviewKey: 'law:a-1' })).toBe('law:a-1');
    expect(reviewKeyOf({ questionId: 'x', reviewKey: 'gen:jr' }, { reviewKey: 'law:a-1' })).toBe('gen:jr');
  });
});

describe('IndexedDB version 1 → 最新（4）', () => {
  it('記録の件数と中身が変わらず、復習状態も同じ', async () => {
    const name = 'migrate-v1';
    const v1 = new Dexie(name);
    v1.version(1).stores({
      questions: 'id, category, pool, status',
      contexts: 'id',
      attempts: 'id, questionId, answeredAt, battleId',
      sessions: 'id',
      reports: '++id, questionId',
      meta: 'key',
    });
    const before = legacyAttempts();
    await v1.table('attempts').bulkAdd(before);
    await v1.table('meta').put({ key: 'lessonSize', value: 5 });
    v1.close();

    const v2 = new AppDB(name);
    dbs.push(v2);
    await v2.open();
    expect(v2.verno).toBe(4);
    expect(await v2.battles.count()).toBe(0);
    expect(await v2.readings.count()).toBe(0);
    const after = await v2.attempts.orderBy('id').toArray();
    const sortById = (xs: Attempt[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    expect(after).toEqual(sortById(before));
    expect((await v2.meta.get('lessonSize'))?.value).toBe(5);
    expect(withoutPrefix(await reviewStates(v2))).toEqual(golden);
  });
});

describe('同じ復習キーの問題', () => {
  const base = sample[0]!;
  const a: Question = { ...base, id: 'sample-law-a', reviewKey: 'law:test-1-1' };
  const b: Question = { ...base, id: 'sample-law-b', reviewKey: 'law:test-1-1' };

  it('2つの問題が1つの復習状態を共有する', () => {
    const attempts = [
      { questionId: a.id, correct: true, confident: true, answeredAt: '2027-01-10T01:00:00Z' },
      { questionId: b.id, correct: true, confident: true, answeredAt: '2027-01-11T01:00:00Z' },
    ];
    const states = replay(attempts, EXAM, keyResolver(new Map([a, b].map((q) => [q.id, q]))));
    expect([...states.keys()]).toEqual(['law:test-1-1']);
    expect(states.get('law:test-1-1')).toMatchObject({ box: 2, attempts: 2 });
  });

  it('期限が来たら、同じキーの問題は1問だけ出す', () => {
    const pool: LessonQuestion[] = [
      { id: a.id, category: a.category, order: 0, reviewKey: 'law:test-1-1' },
      { id: b.id, category: a.category, order: 1, reviewKey: 'law:test-1-1' },
    ];
    const states = new Map([
      [
        'law:test-1-1',
        { box: 1, due: '2027-01-01', attempts: 1, correctCount: 1, lastAnswered: '2026-12-31' },
      ],
    ]);
    expect(reviewLesson(pool, states, '2027-01-10').questionIds).toEqual([a.id]);
    expect(groupLesson(a.category, pool, states, '2027-01-10').questionIds).toEqual([a.id]);
  });

  it('あとから問題に reviewKey を付けても、旧記録はそのキーに集まる', async () => {
    const d = new AppDB('later-key');
    dbs.push(d);
    await importJson(sampleJson, d);
    await d.attempts.add({ ...legacyAttempts()[1]!, questionId: base.id });
    await d.questions.put({ ...base, reviewKey: 'law:test-9' });
    const states = await reviewStates(d);
    expect([...states.keys()]).toEqual(['law:test-9']);
  });
});

describe('新しい Attempt の項目', () => {
  it('復習キー、過去問か自作か、生成問題の再現値を記録する', async () => {
    const d = new AppDB('new-fields');
    dbs.push(d);
    const id = generatedId('jr-fare', 1, 42);
    const p = {
      questionId: id,
      selected: ['b'],
      correct: false,
      confident: true,
      elapsedMs: 1200,
      answeredAt: '2027-01-10T01:00:00.000Z',
    };
    const saved = await recordAttempt(p, d, undefined, {
      reviewKey: 'gen:jr-fare:distance',
      sourceKind: 'original',
      generator: parseGeneratedId(id)!,
      mistakeType: 'round-before-sum',
    });
    expect(attemptSchema.safeParse(saved).success).toBe(true);
    expect(await d.attempts.get(saved.id)).toMatchObject({
      reviewKey: 'gen:jr-fare:distance',
      sourceKind: 'original',
      generator: { id: 'jr-fare', version: 1, seed: 42 },
    });
    expect([...(await reviewStates(d)).keys()]).toEqual(['gen:jr-fare:distance']);
  });

  it('metaOf: 問題の復習キーと、選んだ誤答のミスの種類', () => {
    const q: Question = {
      ...sample[0]!,
      choices: sample[0]!.choices.map((c, i) => (i === 0 ? { ...c, mistakeType: 'wrong-region' } : c)),
    };
    expect(metaOf(q, [q.choices[0]!.id])).toEqual({
      reviewKey: `q:${q.id}`,
      sourceKind: 'original',
      mistakeType: 'wrong-region',
    });
    expect(metaOf(q, q.answer)).toEqual({ reviewKey: `q:${q.id}`, sourceKind: 'original' });
  });
});

describe('生成問題の ID', () => {
  it('ID から生成器・版・種を復元できる', () => {
    const id = generatedId('time-diff', 3, 123456);
    expect(id).toBe('gen.time-diff.v3.123456');
    expect(parseGeneratedId(id)).toEqual({ id: 'time-diff', version: 3, seed: 123456 });
  });
  it('形式に合わないものは拒否する', () => {
    expect(() => generatedId('JR Fare', 1, 1)).toThrow();
    expect(parseGeneratedId('r5-gyoho-q1')).toBeNull();
  });
});
