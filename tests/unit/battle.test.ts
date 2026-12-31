import { describe, expect, it } from 'vitest';
import {
  finishBattle,
  hpOf,
  isExpired,
  remainingMs,
  scoreBattle,
  startBattle,
  toggleChoice,
  toggleMark,
  unanswered,
  type BattleDraft,
  type BattleQuestion,
} from '../../src/domain/battle';
import type { LessonQuestion } from '../../src/domain/lesson';
import {
  answeredRatio,
  bossStatus,
  circlesOf,
  crownsOf,
  isUnlocked,
  streakOf,
  toUnlock,
} from '../../src/domain/progress';
import type { ReviewState } from '../../src/domain/srs';

const T0 = new Date('2027-02-01T01:00:00Z'); // 日本時間 10時
const qs: BattleQuestion[] = Array.from({ length: 10 }, (_, i) => ({
  id: `q${i}`,
  answer: ['a'],
  points: 2,
  status: 'active',
  subject: 'kokunai.geo',
}));
const draft = (b: { id: string }, right: number): BattleDraft => ({
  battleId: b.id,
  selected: Object.fromEntries(qs.map((q, i) => [q.id, i < right ? ['a'] : ['b']])),
  marked: [],
  index: 0,
  orders: {},
});
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

describe('ボス戦の採点', () => {
  it('ボスHP は配点の7割を切り上げ', () => {
    expect(hpOf(20)).toBe(14);
    expect(hpOf(10)).toBe(7);
    expect(hpOf(15)).toBe(11);
  });
  it('7割ちょうどで勝ち、それ未満は負け', () => {
    expect(scoreBattle(qs, draft({ id: 'x' }, 7).selected)).toMatchObject({
      got: 14,
      max: 20,
      hp: 14,
      won: true,
    });
    expect(scoreBattle(qs, draft({ id: 'x' }, 6).selected).won).toBe(false);
  });
  it('void は回答に関係なく配点を加える。未回答は不正解', () => {
    const withVoid = qs.map((q, i) => (i === 9 ? { ...q, status: 'void' } : q));
    const s = scoreBattle(withVoid, { q0: ['a'] });
    expect(s.got).toBe(4);
    expect(s.results.find((r) => r.questionId === 'q9')).toMatchObject({
      selected: [],
      correct: false,
      got: 2,
    });
    expect(s.scoreBySubject['kokunai.geo']).toEqual({ got: 4, max: 20 });
  });
});

describe('ボス戦の4通り', () => {
  const b = startBattle(
    'B1',
    'midBoss',
    'kokunai.geo',
    qs.map((q) => q.id),
    T0,
    15,
    false,
  );
  it('勝ち', () => {
    const r = finishBattle(b, draft(b, 8), qs, at(10));
    expect(r.battle).toMatchObject({ won: true, finishedAt: at(10).toISOString() });
    expect(r.battle.timedOut).toBeUndefined();
  });
  it('負け', () => {
    expect(finishBattle(b, draft(b, 3), qs, at(10)).battle.won).toBe(false);
  });
  it('中断: 期限は開始から15分で、中断中も進む', () => {
    expect(remainingMs(b, at(5))).toBe(10 * 60_000);
    expect(isExpired(b, at(14.9))).toBe(false);
    expect(isExpired(b, at(15))).toBe(true);
  });
  it('時間切れ: 期限後に提出すると期限で締め、timedOut', () => {
    const r = finishBattle(b, draft(b, 9), qs, at(60));
    expect(r.battle).toMatchObject({ timedOut: true, finishedAt: b.deadlineAt, won: true });
  });
  it('終了済みはもう一度提出できない', () => {
    const done = finishBattle(b, draft(b, 9), qs, at(5)).battle;
    expect(() => finishBattle(done, draft(b, 9), qs, at(6))).toThrow();
  });
});

describe('下書き', () => {
  const b = startBattle('B1', 'midBoss', 'g', ['q0', 'q1'], T0, 15, false);
  const d0: BattleDraft = { battleId: 'B1', selected: {}, marked: [], index: 0, orders: {} };
  it('1つ選ぶ・すべて選ぶ・見直しの印・未回答', () => {
    let d = toggleChoice(d0, 'q0', 'a', false);
    d = toggleChoice(d, 'q0', 'b', false);
    expect(d.selected.q0).toEqual(['b']);
    d = toggleChoice(d, 'q1', 'a', true);
    d = toggleChoice(d, 'q1', 'c', true);
    expect(d.selected.q1).toEqual(['a', 'c']);
    d = toggleChoice(d, 'q1', 'a', true);
    expect(d.selected.q1).toEqual(['c']);
    expect(toggleMark(toggleMark(d, 'q0'), 'q0').marked).toEqual([]);
    expect(unanswered(b, toggleChoice(d0, 'q0', 'a', false))).toEqual(['q1']);
  });
});

describe('修行リストと再戦', () => {
  const b = startBattle('B1', 'midBoss', 'g', ['q0', 'q1', 'q2'], T0, 15, false);
  const lost = { ...b, finishedAt: at(10).toISOString(), won: false };
  const battleAttempts = [
    { questionId: 'q0', correct: true, answeredAt: at(10).toISOString(), battleId: 'B1' },
    { questionId: 'q1', correct: false, answeredAt: at(10).toISOString(), battleId: 'B1' },
    { questionId: 'q2', correct: false, answeredAt: at(10).toISOString(), battleId: 'B1' },
  ];
  it('間違えた問題が修行リストになり、戦いの後の通常戦の正解で消える', () => {
    const s = bossStatus('g', [lost], battleAttempts, '2027-02-01');
    expect(s).toMatchObject({ kind: 'lost', training: ['q1', 'q2'], canRematch: false });
    const before = { questionId: 'q1', correct: true, answeredAt: at(-1).toISOString() };
    const wrongAfter = { questionId: 'q2', correct: false, answeredAt: at(20).toISOString() };
    const okAfter = { questionId: 'q1', correct: true, answeredAt: at(20).toISOString() };
    expect(
      bossStatus('g', [lost], [...battleAttempts, before, wrongAfter, okAfter], '2027-02-01'),
    ).toMatchObject({
      training: ['q2'],
      cleared: ['q1'],
    });
  });
  it('全問正解しても、負けた日のうちは再戦できない。翌学習日からできる', () => {
    const all = [
      ...battleAttempts,
      { questionId: 'q1', correct: true, answeredAt: at(20).toISOString() },
      { questionId: 'q2', correct: true, answeredAt: at(21).toISOString() },
    ];
    expect(bossStatus('g', [lost], all, '2027-02-01')).toMatchObject({ training: [], canRematch: false });
    expect(bossStatus('g', [lost], all, '2027-02-02')).toMatchObject({ canRematch: true });
  });
  it('void は修行リストに入れない。一度勝てば撃破', () => {
    expect(bossStatus('g', [lost], battleAttempts, '2027-02-01', new Set(['q2']))).toMatchObject({
      training: ['q1'],
    });
    const won = { ...lost, id: 'B2', finishedAt: at(2000).toISOString(), won: true };
    expect(bossStatus('g', [lost, won], battleAttempts, '2027-02-03').kind).toBe('won');
    expect(bossStatus('g', [{ ...b }], [], '2027-02-01').kind).toBe('none');
  });
});

const lq = (n: number): LessonQuestion[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    category: 'kokunai.geo',
    order: 10 - i,
    reviewKey: `q:p${i}`,
  }));
const st = (box: number): ReviewState => ({
  box,
  due: '2027-03-01',
  attempts: 1,
  correctCount: 1,
  lastAnswered: '2027-02-01',
});

describe('丸・王冠・解放', () => {
  it('出題順に3問ずつ。端数は最後の丸', () => {
    const c = circlesOf(lq(7));
    expect(c.map((x) => x.questions.length)).toEqual([3, 3, 1]);
    expect(c[0]?.questions[0]?.id).toBe('p6');
  });
  it('王冠は一番弱い問題で決める', () => {
    const [c] = circlesOf(lq(3));
    const m = (boxes: (number | undefined)[]) =>
      new Map(boxes.flatMap((b, i) => (b === undefined ? [] : [[`q:p${i}`, st(b)] as const])));
    expect(crownsOf(c!, m([5, 5, undefined]))).toBe(0);
    expect(crownsOf(c!, m([0, 5, 5]))).toBe(1);
    expect(crownsOf(c!, m([3, 4, 5]))).toBe(2);
    expect(crownsOf(c!, m([5, 5, 5]))).toBe(3);
  });
  it('8割に回答したら解放', () => {
    const q = lq(10);
    const s = new Map(q.slice(0, 7).map((x) => [x.reviewKey, st(0)]));
    expect(answeredRatio(q, s)).toBeCloseTo(0.7);
    expect(isUnlocked(q, s)).toBe(false);
    expect(toUnlock(q, s)).toBe(1);
    s.set('q:p7', st(0));
    expect(isUnlocked(q, s)).toBe(true);
    expect(isUnlocked([], s)).toBe(false);
  });
});

describe('連続記録', () => {
  it('毎日なら日数分。今日がまだでも途切れない', () => {
    expect(streakOf(['2027-02-01', '2027-02-02', '2027-02-03'], '2027-02-04')).toMatchObject({
      current: 3,
      best: 3,
      doneToday: false,
    });
  });
  it('同じ週（月曜始まり）で2日まで休み、3日目で途切れる', () => {
    // 2027-02-01 は月曜
    expect(streakOf(['2027-02-01', '2027-02-04'], '2027-02-04')).toMatchObject({
      current: 2,
      restUsedThisWeek: 2,
    });
    expect(streakOf(['2027-02-01', '2027-02-05'], '2027-02-05')).toMatchObject({ current: 1, best: 1 });
  });
  it('休みは週ごとに戻る。最長記録は残る', () => {
    const days = ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-11', '2027-02-12'];
    expect(streakOf(days, '2027-02-12')).toMatchObject({ current: 2, best: 4 });
    expect(streakOf([], '2027-02-12')).toMatchObject({ current: 0, best: 0 });
  });
});
