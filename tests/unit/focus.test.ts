import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { questionBankSchema } from '../../src/content/schema';
import { AppDB } from '../../src/db/db';
import { importBank, loadFocus, toLessonQuestions } from '../../src/db/repo';
import { addDays, daysBetween } from '../../src/domain/day';
import { groupLesson, type LessonQuestion } from '../../src/domain/lesson';
import { nextState, replay, type ReviewState } from '../../src/domain/srs';

// 苦手リスト（PLAN §6-7、§8）
const EXAM = '2027-10-03';
const T = '2027-01-10';
const ok = { correct: true, confident: true };

describe('focus の復習間隔', () => {
  it('`*` の名称は 1,2,4,7,14 日で、14 日で止まる', () => {
    let s: ReviewState | undefined;
    let today = T;
    const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = nextState(s, ok, today, EXAM, true);
      gaps.push(daysBetween(today, s.due));
      today = s.due;
    }
    expect(gaps).toEqual([1, 2, 4, 7, 14, 14]);
  });
  it('不正解で当日に戻るのは通常と同じ', () => {
    const s = nextState(
      { box: 4, due: T, attempts: 4, correctCount: 4, lastAnswered: T },
      { correct: false, confident: true },
      T,
      EXAM,
      true,
    );
    expect([s.box, s.due]).toEqual([0, T]);
  });
  it('replay は focus の復習キーだけ短い間隔にする', () => {
    const at = (key: string, day: string) => ({
      questionId: key,
      reviewKey: key,
      correct: true,
      confident: true,
      answeredAt: `${day}T03:00:00Z`,
    });
    const days = [T, addDays(T, 1), addDays(T, 4)];
    const attempts = days.flatMap((d) => [at('q:a', d), at('q:b', d)]);
    const states = replay(attempts, EXAM, undefined, new Set(['q:a']));
    expect(states.get('q:a')?.due).toBe(addDays(days[2] as string, 4));
    expect(states.get('q:b')?.due).toBe(addDays(days[2] as string, 7));
  });
});

describe('focus の出題順', () => {
  const q = (id: string, order: number, focus?: 1 | 2): LessonQuestion => ({
    id,
    reviewKey: `q:${id}`,
    category: 'kokunai.geo',
    order,
    ...(focus ? { focus } : {}),
  });
  it('新しい問題は `*`、その他の苦手リスト、基本リストの順', () => {
    const pool = [q('base0', 0), q('base1', 1), q('weak', 5, 1), q('star', 9, 2)];
    expect(groupLesson('kokunai.geo', pool, new Map(), T).questionIds).toEqual(['star', 'weak', 'base0']);
  });
});

describe('focus の読み込み', () => {
  let d: AppDB;
  let n = 0;
  beforeEach(() => {
    d = new AppDB(`focus-${n++}`);
  });
  afterEach(async () => {
    await d.delete();
  });
  const bank = (keys: string[], next: string[] = []) =>
    questionBankSchema.parse({ version: 1, questions: [], focus: { id: 'weak', keys, next } });

  it('id ごとに保存し、同じ id を読み込み直すと置き換える', async () => {
    await importBank(bank(['q:a'], ['q:b']), d);
    expect(await loadFocus(d)).toEqual({ keys: new Set(['q:a']), next: new Set(['q:b']) });
    await importBank(bank(['q:c']), d);
    expect(await loadFocus(d)).toEqual({ keys: new Set(['q:c']), next: new Set() });
  });
  it('問題集に focus がなければ何も変えない', async () => {
    await importBank(bank(['q:a']), d);
    await importBank(questionBankSchema.parse({ version: 1, questions: [] }), d);
    expect((await loadFocus(d)).keys).toEqual(new Set(['q:a']));
  });
  it('toLessonQuestions が段を付ける', () => {
    const base = {
      format: 'single',
      category: 'kokunai.geo',
      prompt: 'p',
      points: 2,
      pool: 'practice',
      status: 'active',
      shuffleable: true,
    } as const;
    const mk = (id: string) => ({
      ...base,
      id,
      choices: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      answer: ['a'],
      explanation: {
        keyPoint: 'k',
        perOption: { a: '該当する。A', b: '誤り。B' },
        reference: 'r',
        status: 'draft' as const,
      },
      source: {
        kind: 'original' as const,
        method: 'manual' as const,
        url: 'https://example.com',
        retrievedAt: '2027-01-01',
      },
    });
    const lq = toLessonQuestions([mk('a'), mk('b'), mk('c')] as never, {
      keys: new Set(['q:a']),
      next: new Set(['q:b']),
    });
    expect(lq.map((x) => x.focus)).toEqual([2, 1, undefined]);
  });
});
