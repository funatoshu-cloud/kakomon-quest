import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, restoreBackup } from '../../src/db/backup';
import { AppDB } from '../../src/db/db';
import { importJson, saveBattleFinish, saveBattleStart, setMeta } from '../../src/db/repo';
import {
  finishBattle,
  startBattle,
  toggleChoice,
  type BattleDraft,
  type BattleQuestion,
} from '../../src/domain/battle';
import { bossStatus } from '../../src/domain/progress';

const sampleJson = readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8');
const dbs: AppDB[] = [];
const fresh = () => {
  const d = new AppDB(`backup-${dbs.length}-${Math.random()}`);
  dbs.push(d);
  return d;
};
afterEach(async () => {
  await Promise.all(dbs.splice(0).map((d) => d.delete()));
});

const T0 = new Date('2027-02-01T01:00:00Z');
const qs: BattleQuestion[] = ['q0', 'q1', 'q2'].map((id) => ({
  id,
  answer: ['a'],
  points: 1,
  status: 'active',
  subject: 'g',
}));

async function playBattle(d: AppDB, id: string, right: number, at: Date) {
  const b = startBattle(id, 'midBoss', 'g', ['q0', 'q1', 'q2'], at, 15, id !== 'B1');
  let dr: BattleDraft = { battleId: id, selected: {}, marked: [], index: 0, orders: {} };
  await saveBattleStart(b, dr, d);
  for (const q of qs.slice(0, right)) dr = toggleChoice(dr, q.id, 'a', false);
  const r = finishBattle(b, dr, qs, new Date(at.getTime() + 60_000));
  await saveBattleFinish(r.battle, r.score, r.finishedAt, new Map(), d);
}

describe('バックアップと復元', () => {
  it('復元後の撃破状況が元と一致する', async () => {
    const a = fresh();
    await importJson(sampleJson, a);
    await playBattle(a, 'B1', 1, T0); // 負け
    await playBattle(a, 'B2', 3, new Date(T0.getTime() + 2 * 86_400_000)); // 勝ち
    await setMeta('dailyGoal', 4, a);
    const backup = JSON.stringify(await exportBackup(new Date(), a));

    const b = fresh();
    await importJson(sampleJson, b);
    const r = await restoreBackup(backup, b);
    expect(r).toMatchObject({ ok: true, added: { attempts: 6, battles: 2, lessonLog: 2 } });
    const status = async (d: AppDB) =>
      bossStatus('g', await d.battles.toArray(), await d.attempts.toArray(), '2027-02-05');
    expect(await status(b)).toEqual(await status(a));
    expect((await status(b)).kind).toBe('won');
    expect((await b.meta.get('dailyGoal'))?.value).toBe(4);
  });

  it('二度復元しても増えない。端末の記録は消さない', async () => {
    const a = fresh();
    await playBattle(a, 'B1', 1, T0);
    const backup = JSON.stringify(await exportBackup(new Date(), a));
    const b = fresh();
    await playBattle(b, 'X1', 2, T0);
    await restoreBackup(backup, b);
    const again = await restoreBackup(backup, b);
    expect(again.added).toEqual({ attempts: 0, battles: 0, lessonLog: 0 });
    expect(await b.battles.count()).toBe(2);
    expect(await b.attempts.count()).toBe(6);
  });

  it('端末で未終了の戦いは、終了済みの記録で上書きし、下書きを消す', async () => {
    const a = fresh();
    await playBattle(a, 'B1', 3, T0);
    const backup = JSON.stringify(await exportBackup(new Date(), a));
    const b = fresh();
    const open = startBattle('B1', 'midBoss', 'g', ['q0', 'q1', 'q2'], T0, 15, false);
    await saveBattleStart(open, { battleId: 'B1', selected: {}, marked: [], index: 0, orders: {} }, b);
    await restoreBackup(backup, b);
    expect((await b.battles.get('B1'))?.won).toBe(true);
    expect(await b.battleDrafts.count()).toBe(0);
  });

  it('壊れたファイルや別のアプリのファイルを拒否し、何も変えない', async () => {
    const b = fresh();
    expect((await restoreBackup('{', b)).ok).toBe(false);
    expect((await restoreBackup('{"app":"other","version":1}', b)).ok).toBe(false);
    expect(await b.attempts.count()).toBe(0);
  });
});
