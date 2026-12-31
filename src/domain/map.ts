/**
 * 一本道の地図（PLAN.md §3、§3-1）。エリア順・ステージ順に、丸（3問ずつ）と中ボスを並べる。
 */
import { AREAS, type AreaId, type CategoryId } from '../config/areas';
import type { BattleRecord } from './battle';
import type { DayKey } from './day';
import type { LessonQuestion } from './lesson';
import {
  bossStatus,
  circlesOf,
  crownsOf,
  isUnlocked,
  toUnlock,
  type AttemptLite,
  type BossStatus,
} from './progress';
import type { ReviewState } from './srs';

export interface MapCircle {
  index: number;
  questionIds: string[];
  crowns: 0 | 1 | 2 | 3;
}

export interface MapBoss {
  /** 中ボスの問題数（0 なら準備中） */
  questionCount: number;
  unlocked: boolean;
  toUnlock: number;
  status: BossStatus;
}

export interface MapGroup {
  groupId: CategoryId;
  areaId: AreaId;
  circles: MapCircle[];
  boss: MapBoss;
}

export interface MapInput {
  /** 通常戦に出せる問題（撃破した中ボスの問題を含む） */
  pool: readonly LessonQuestion[];
  /** グループごとの中ボスの問題（active と void） */
  midBoss: ReadonlyMap<string, readonly string[]>;
  voidIds: ReadonlySet<string>;
  states: ReadonlyMap<string, ReviewState>;
  battles: readonly BattleRecord[];
  attempts: readonly AttemptLite[];
  today: DayKey;
}

export function buildMap(input: MapInput): MapGroup[] {
  const out: MapGroup[] = [];
  for (const area of AREAS) {
    for (const groupId of area.stages) {
      const bossIds = new Set(input.midBoss.get(groupId) ?? []);
      // 解放の判定は、練習用の問題だけで数える（撃破後に加わる中ボスの問題は除く）
      const practice = input.pool.filter((q) => q.category === groupId && !bossIds.has(q.id));
      const all = input.pool.filter((q) => q.category === groupId);
      out.push({
        groupId,
        areaId: area.id,
        circles: circlesOf(all).map((c) => ({
          index: c.index,
          questionIds: c.questions.map((q) => q.id),
          crowns: crownsOf(c, input.states),
        })),
        boss: {
          questionCount: bossIds.size,
          unlocked: isUnlocked(practice, input.states),
          toUnlock: toUnlock(practice, input.states),
          status: bossStatus(groupId, input.battles, input.attempts, input.today, input.voidIds),
        },
      });
    }
  }
  return out;
}

/** 今のレッスン: 王冠のない最初の丸。 */
export function currentCircle(map: readonly MapGroup[]): { groupId: CategoryId; index: number } | null {
  for (const g of map) {
    const c = g.circles.find((x) => x.crowns === 0);
    if (c) return { groupId: g.groupId, index: c.index };
  }
  return null;
}

/** 次の中ボス: 今のレッスンのグループから先で、撃破していない最初の中ボス。 */
export function nextBoss(map: readonly MapGroup[]): MapGroup | null {
  const cur = currentCircle(map);
  const start = cur ? map.findIndex((g) => g.groupId === cur.groupId) : 0;
  return (
    map.slice(Math.max(0, start)).find((g) => g.boss.questionCount > 0 && g.boss.status.kind !== 'won') ??
    null
  );
}
