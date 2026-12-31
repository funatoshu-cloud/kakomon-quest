/** ボス戦を始める（ID と選択肢の並びはここで作る）。 */
import { areaTargetId, type AreaBoss } from '../../domain/areaBoss';
import {
  MID_BOSS_MINUTES,
  startBattle,
  type BattleDraft,
  type BattleKind,
  type BattleRecord,
} from '../../domain/battle';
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
  return beginBoss('midBoss', groupId, lib.midBoss.get(groupId) ?? [], MID_BOSS_MINUTES, lib, battles, now);
}

export async function beginAreaBoss(
  boss: AreaBoss,
  lib: Library,
  battles: readonly BattleRecord[],
  now: Date,
): Promise<BattleRecord> {
  return beginBoss('areaBoss', areaTargetId(boss.areaId), boss.questionIds, boss.minutes, lib, battles, now);
}

async function beginBoss(
  kind: BattleKind,
  targetId: string,
  questionIds: readonly string[],
  minutes: number,
  lib: Library,
  battles: readonly BattleRecord[],
  now: Date,
): Promise<BattleRecord> {
  // 本番と同じ順（年度・問題番号）。自作の問題は後ろに ID 順
  const ids = [...questionIds].sort((a, b) => orderOf(lib, a) - orderOf(lib, b) || a.localeCompare(b));
  if (ids.length === 0) throw new Error('ボスの問題がない');
  const id = crypto.randomUUID();
  const isRematch = battles.some((b) => b.targetId === targetId && b.finishedAt);
  const battle = startBattle(id, kind, targetId, ids, now, minutes, isRematch);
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
