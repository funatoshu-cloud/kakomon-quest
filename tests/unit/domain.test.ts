import { describe, expect, it } from 'vitest';
import { addDays, dayKey, daysBetween } from '../../src/domain/day';
import { groupLesson, recommend, reviewLesson, type LessonQuestion } from '../../src/domain/lesson';
import { choiceOrder, rngFrom, seedOf } from '../../src/domain/random';
import { grade } from '../../src/domain/scoring';
import { answer, isFinished, next, progress, setConfident, startSession } from '../../src/domain/session';
import { clampToExam, nextState, replay, type ReviewState } from '../../src/domain/srs';

const EXAM = '2027-10-24';

describe('grade', () => {
  it('single: 一致で正解', () => {
    expect(grade(['b'], ['b']).correct).toBe(true);
    expect(grade(['b'], ['a'])).toEqual({ correct: false, missed: ['b'], extra: ['a'] });
  });
  it('multi: 完全一致だけ正解。選び漏れと選び過ぎを分ける', () => {
    expect(grade(['a', 'c'], ['c', 'a']).correct).toBe(true);
    expect(grade(['a', 'c'], ['a'])).toEqual({ correct: false, missed: ['c'], extra: [] });
    expect(grade(['a', 'c'], ['a', 'b', 'c'])).toEqual({ correct: false, missed: [], extra: ['b'] });
    expect(grade(['a', 'c'], [])).toEqual({ correct: false, missed: ['a', 'c'], extra: [] });
  });
});

describe('dayKey（日本時間の午前4時で切り替え）', () => {
  it('JST 3:59 は前日、4:00 は当日', () => {
    // JST 2027-01-10 03:59 = UTC 2027-01-09 18:59
    expect(dayKey(new Date('2027-01-09T18:59:59Z'))).toBe('2027-01-09');
    expect(dayKey(new Date('2027-01-09T19:00:00Z'))).toBe('2027-01-10');
  });
  it('日付の加算と差', () => {
    expect(addDays('2027-02-27', 2)).toBe('2027-03-01');
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(daysBetween('2027-01-01', '2027-01-31')).toBe(30);
  });
});

describe('nextState（復習の box）', () => {
  const T = '2027-01-10';
  const ok = { correct: true, confident: true };
  const guess = { correct: true, confident: false };
  const ng = { correct: false, confident: true };

  it('自信ありの正解で 0→1→2→3→4→5、5 で止まる。間隔は 1,3,7,14,30 日', () => {
    let s: ReviewState | undefined;
    const dues: [number, string][] = [];
    let today = T;
    for (let i = 0; i < 6; i++) {
      s = nextState(s, ok, today, EXAM);
      dues.push([s.box, s.due]);
      today = s.due;
    }
    expect(dues.map(([b]) => b)).toEqual([1, 2, 3, 4, 5, 5]);
    expect(daysBetween(T, dues[0]![1])).toBe(1);
    expect(daysBetween(dues[0]![1], dues[1]![1])).toBe(3);
    expect(daysBetween(dues[1]![1], dues[2]![1])).toBe(7);
    expect(daysBetween(dues[2]![1], dues[3]![1])).toBe(14);
    expect(daysBetween(dues[3]![1], dues[4]![1])).toBe(30);
    expect(daysBetween(dues[4]![1], dues[5]![1])).toBe(30);
  });

  it('不正解は box 0、当日が期限', () => {
    const s = nextState(
      { box: 4, due: T, attempts: 3, correctCount: 3, lastAnswered: '2027-01-01' },
      ng,
      T,
      EXAM,
    );
    expect(s).toMatchObject({ box: 0, due: T, lastWrong: T });
  });

  it('当日の再出題で正解したら box 1（勘でも）', () => {
    const wrong = nextState(undefined, ng, T, EXAM);
    expect(nextState(wrong, ok, T, EXAM)).toMatchObject({ box: 1, due: '2027-01-11' });
    expect(nextState(wrong, guess, T, EXAM)).toMatchObject({ box: 1, due: '2027-01-11' });
  });

  it('翌日以降の正解は通常どおり 1 つ上がる', () => {
    const wrong = nextState(undefined, ng, T, EXAM);
    const retried = nextState(wrong, ok, T, EXAM); // box 1
    expect(nextState(retried, ok, '2027-01-11', EXAM)).toMatchObject({ box: 2, due: '2027-01-14' });
  });

  it('勘の正解は据え置きで翌日', () => {
    const s3 = { box: 3, due: T, attempts: 3, correctCount: 3, lastAnswered: '2027-01-03' };
    expect(nextState(s3, guess, T, EXAM)).toMatchObject({ box: 3, due: '2027-01-11' });
  });

  it('試験7日前より後の期限は7日前に繰り上げ、過ぎていれば翌日', () => {
    expect(clampToExam('2027-10-20', '2027-10-01', EXAM)).toBe('2027-10-17');
    expect(clampToExam('2027-10-10', '2027-10-01', EXAM)).toBe('2027-10-10');
    expect(clampToExam('2027-10-30', '2027-10-18', EXAM)).toBe('2027-10-19');
    const s4 = { box: 4, due: '2027-10-01', attempts: 4, correctCount: 4, lastAnswered: '2027-09-17' };
    expect(nextState(s4, ok, '2027-10-01', EXAM).due).toBe('2027-10-17');
  });

  it('replay はボス戦の回答を除き、時刻順に適用する', () => {
    const states = replay(
      [
        { questionId: 'q', correct: true, confident: true, answeredAt: '2027-01-11T01:00:00Z' },
        { questionId: 'q', correct: false, confident: true, answeredAt: '2027-01-10T01:00:00Z' },
        {
          questionId: 'q',
          correct: false,
          confident: true,
          answeredAt: '2027-01-12T01:00:00Z',
          battleId: 'b1',
        },
      ],
      EXAM,
    );
    // 1/10 不正解 → 1/11（翌日）自信ありの正解で box 1
    expect(states.get('q:q')).toMatchObject({ box: 1, attempts: 2 });
  });
});

describe('choiceOrder（並べ替え）', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('初回は元の順、並べ替え不可の設問は常に元の順', () => {
    expect(choiceOrder(ids, true, 0, rngFrom(1))).toEqual(ids);
    expect(choiceOrder(ids, false, 3, rngFrom(1))).toEqual(ids);
  });
  it('2回目以降は並べ替える。ID の集合は変わらない', () => {
    for (let seed = 0; seed < 50; seed++) {
      const o = choiceOrder(ids, true, 1, rngFrom(seed));
      expect([...o].sort()).toEqual(ids);
    }
    const varied = new Set(
      Array.from({ length: 50 }, (_, s) => choiceOrder(ids, true, 1, rngFrom(s)).join('')),
    );
    expect(varied.size).toBeGreaterThan(5);
  });
  it('同じ種なら同じ順（中断後の再開で順が変わらない）', () => {
    const seed = seedOf('lesson-1:q1');
    expect(choiceOrder(ids, true, 2, rngFrom(seed))).toEqual(choiceOrder(ids, true, 2, rngFrom(seed)));
  });
});

describe('レッスンの組み立て', () => {
  const T = '2027-01-10';
  const pool: LessonQuestion[] = [
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `g${i}`,
      reviewKey: `g${i}`,
      category: 'gyoho.registration' as const,
      order: i,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: `t${i}`,
      reviewKey: `t${i}`,
      category: 'gyoho.transaction' as const,
      order: 10 + i,
    })),
  ];
  const st = (due: string): ReviewState => ({
    box: 1,
    due,
    attempts: 1,
    correctCount: 1,
    lastAnswered: '2027-01-01',
  });

  it('復習がなければ3問とも新しい問題', () => {
    expect(groupLesson('gyoho.registration', pool, new Map(), T).questionIds).toEqual(['g0', 'g1', 'g2']);
  });
  it('新しい問題2問と期限が来た復習1問（期限の古い順）', () => {
    const states = new Map([
      ['g0', st('2027-01-09')],
      ['g1', st('2027-01-05')],
      ['g2', st('2027-02-01')],
    ]);
    expect(groupLesson('gyoho.registration', pool, states, T).questionIds).toEqual(['g1', 'g3', 'g4']);
  });
  it('新しい問題が足りなければ、復習と期限前の問題で埋める', () => {
    const states = new Map(['g0', 'g1', 'g2', 'g3', 'g4'].map((id) => [id, st('2027-02-01')] as const));
    states.set('g0', st('2027-01-01'));
    expect(groupLesson('gyoho.registration', pool, states, T).questionIds).toEqual(['g0', 'g5', 'g1']);
  });
  it('復習レッスンは期限の来た問題だけ', () => {
    const states = new Map([
      ['g0', st('2027-01-09')],
      ['t1', st('2027-01-08')],
      ['g2', st('2027-02-01')],
    ]);
    expect(reviewLesson(pool, states, T).questionIds).toEqual(['t1', 'g0']);
  });
  it('「続ける」: 期限切れが15問以上なら復習、それ以外は最初の未完了グループ', () => {
    const big: LessonQuestion[] = Array.from({ length: 20 }, (_, i) => ({
      id: `k${i}`,
      reviewKey: `k${i}`,
      category: 'kokunai.geo',
      order: i,
    }));
    const states = new Map(big.slice(0, 15).map((q) => [q.id, st('2027-01-01')] as const));
    expect(recommend(big, states, T)?.kind).toBe('review');
    states.delete('k0');
    expect(recommend(big, states, T)).toMatchObject({ kind: 'group', groupId: 'kokunai.geo' });
  });
  it('出せる問題がなければ null', () => {
    expect(recommend([], new Map(), T)).toBeNull();
  });
});

describe('レッスンの進行', () => {
  const t0 = new Date('2027-01-10T00:00:00Z');
  const later = (s: number) => new Date(t0.getTime() + s * 1000);

  it('間違えた問題は最後にもう一度出し、正解したら完了', () => {
    let s = startSession('L1', { kind: 'group', questionIds: ['q1', 'q2', 'q3'] }, {}, t0);
    s = answer(s, ['a'], false, later(10));
    expect(s.pending?.elapsedMs).toBe(10_000);
    let r = next(s, later(12));
    s = r.session;
    expect(r.record?.correct).toBe(false);
    expect(s.queue).toEqual(['q2', 'q3', 'q1']);
    expect(progress(s)).toBe(0);
    for (const ok of [true, true, false, true]) {
      s = answer(s, ['x'], ok, later(20));
      r = next(s, later(21));
      s = r.session;
    }
    expect(s.done).toEqual(['q2', 'q3', 'q1']);
    expect(isFinished(s)).toBe(true);
    expect(s.wrongCount).toBe(2);
  });
  it('「勘だった」は記録する回答に反映される', () => {
    let s = startSession('L2', { kind: 'group', questionIds: ['q1'] }, {}, t0);
    s = setConfident(answer(s, ['a'], true, later(5)), false);
    expect(next(s, later(6)).record?.confident).toBe(false);
  });
  it('結果シートの表示中は二重に回答できない', () => {
    let s = startSession('L3', { kind: 'group', questionIds: ['q1'] }, {}, t0);
    s = answer(s, ['a'], true, later(5));
    expect(answer(s, ['b'], false, later(6)).pending?.selected).toEqual(['a']);
  });
});
