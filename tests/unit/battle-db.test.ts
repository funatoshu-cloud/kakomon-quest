import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB } from '../../src/db/db';
import { commitStep, saveBattleFinish, saveBattleStart, saveDraft } from '../../src/db/repo';
import {
  finishBattle,
  startBattle,
  toggleChoice,
  type BattleDraft,
  type BattleQuestion,
} from '../../src/domain/battle';

let d: AppDB;
let n = 0;
beforeEach(() => {
  d = new AppDB(`battle-${n++}`);
});
afterEach(async () => {
  await d.delete();
});

const T0 = new Date('2027-02-01T01:00:00Z');
const qs: BattleQuestion[] = ['q0', 'q1'].map((id) => ({
  id,
  answer: ['a'],
  points: 5,
  status: 'active',
  subject: 'g',
}));

describe('ボス戦の保存', () => {
  it('提出で全問の Attempt・終了した戦い・レッスンの記録を保存し、下書きを消す', async () => {
    const b = startBattle('B1', 'midBoss', 'g', ['q0', 'q1'], T0, 15, false);
    let draft: BattleDraft = { battleId: 'B1', selected: {}, marked: [], index: 0, orders: {} };
    await saveBattleStart(b, draft, d);
    await expect(saveBattleStart({ ...b, id: 'B2' }, { ...draft, battleId: 'B2' }, d)).rejects.toThrow();
    draft = toggleChoice(draft, 'q0', 'a', false);
    await saveDraft(draft, d);
    expect((await d.battleDrafts.get('B1'))?.selected).toEqual({ q0: ['a'] });

    const r = finishBattle(b, draft, qs, new Date(T0.getTime() + 60_000));
    await saveBattleFinish(r.battle, r.score, r.finishedAt, new Map(), d);
    const atts = await d.attempts.toArray();
    expect(atts.map((a) => [a.questionId, a.correct, a.battleId, a.selected])).toEqual(
      expect.arrayContaining([
        ['q0', true, 'B1', ['a']],
        ['q1', false, 'B1', []],
      ]),
    );
    expect(await d.battles.get('B1')).toMatchObject({
      won: false,
      scoreBySubject: { g: { got: 5, max: 10 } },
    });
    expect(await d.battleDrafts.count()).toBe(0);
    expect(await d.lessonLog.toArray()).toEqual([
      { id: 'battle:B1', finishedAt: r.finishedAt.toISOString(), kind: 'battle', groupId: 'g' },
    ]);
    // 二度目の提出は拒否し、Attempt を増やさない
    await expect(saveBattleFinish(r.battle, r.score, r.finishedAt, new Map(), d)).rejects.toThrow();
    expect(await d.attempts.count()).toBe(2);
  });

  it('レッスンが終わったときだけレッスンの記録を追記する', async () => {
    const entry = { id: 'L1', finishedAt: T0.toISOString(), kind: 'group' as const, groupId: 'g' };
    await commitStep(undefined, null, d, undefined, entry);
    expect(await d.lessonLog.count()).toBe(1);
  });
});
