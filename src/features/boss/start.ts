/** ボス戦を始める（ID と選択肢の並びはここで作る）。 */
import { MID_BOSS_MINUTES, startBattle, type BattleDraft, type BattleRecord } from '../../domain/battle';
import { choiceOrder, rngFrom, seedOf } from '../../domain/random';
import { saveBattleStart } from '../../db/repo';
import type { Library } from '../data';

const orderOf = (lib: Library, id: string) => {
  const s = lib.byId.get(id)?.source;
  return s?.kind === 'past' ? (s.year ?? 0) * 1000 + (s.questionNo ?? 0) : 100_000;
};

export async function beginMidBoss(
  groupId: string,
  lib: Library,
  battles: readonly BattleRecord[],
  now: Date,
): Promise<BattleRecord> {
  const ids = [...(lib.midBoss.get(groupId) ?? [])].sort(
    (a, b) => orderOf(lib, a) - orderOf(lib, b) || a.localeCompare(b),
  );
  if (ids.length === 0) throw new Error('中ボスの問題がない');
  const id = crypto.randomUUID();
  const isRematch = battles.some((b) => b.targetId === groupId && b.finishedAt);
  const battle = startBattle(id, 'midBoss', groupId, ids, now, MID_BOSS_MINUTES, isRematch);
  const orders: Record<string, string[]> = {};
  for (const qid of ids) {
    const q = lib.byId.get(qid);
    if (q)
      orders[qid] = choiceOrder(
        q.choices.map((c) => c.id),
        q.shuffleable,
        0,
        rngFrom(seedOf(`${id}:${qid}`)),
      );
  }
  const draft: BattleDraft = { battleId: id, selected: {}, marked: [], index: 0, orders };
  await saveBattleStart(battle, draft);
  return battle;
}
