/**
 * 大ボス（PLAN.md §3「戦闘の種類」）。純粋な関数だけ。
 * - 問題は pool: areaBoss で bossTarget がそのエリアのもの（active と void）
 * - 制限時間: 本番の時間を配点で按分する。業法・約款は80分/200点、国内・海外は120分/300点で、どちらも1点0.4分
 *   地理総合だけは45分
 * - 解放: エリアの中ボスを全て撃破
 */
import { AREAS, type AreaId } from '../config/areas';
import type { BattleRecord } from './battle';
import type { DayKey } from './day';
import type { MapGroup } from './map';
import { bossStatus, type AttemptLite, type BossStatus } from './progress';

export const MINUTES_PER_POINT = 0.4;
export const GEO_BOSS_MINUTES = 45;

export const areaTargetId = (areaId: AreaId) => `area:${areaId}`;
export const areaOfTarget = (targetId: string): AreaId | null =>
  targetId.startsWith('area:') ? (targetId.slice(5) as AreaId) : null;

export function areaBossMinutes(areaId: AreaId, points: number): number {
  if (areaId === 'geo') return GEO_BOSS_MINUTES;
  return Math.max(1, Math.ceil(points * MINUTES_PER_POINT - 1e-9));
}

export interface AreaBoss {
  areaId: AreaId;
  name: string;
  questionIds: string[];
  points: number;
  minutes: number;
  unlocked: boolean;
  /** まだ撃破していない中ボスの数 */
  midBossesLeft: number;
  status: BossStatus;
}

export interface AreaBossInput {
  map: readonly MapGroup[];
  /** エリアごとの大ボスの問題 */
  areaBoss: ReadonlyMap<AreaId, readonly string[]>;
  pointsOf: (questionId: string) => number;
  battles: readonly BattleRecord[];
  attempts: readonly AttemptLite[];
  today: DayKey;
  voidIds: ReadonlySet<string>;
}

export function buildAreaBosses(input: AreaBossInput): AreaBoss[] {
  return AREAS.map((area) => {
    const ids = [...(input.areaBoss.get(area.id) ?? [])];
    const points = ids.reduce((s, id) => s + input.pointsOf(id), 0);
    const groups = input.map.filter((g) => g.areaId === area.id);
    const left = groups.filter((g) => g.boss.status.kind !== 'won').length;
    return {
      areaId: area.id,
      name: area.areaBossName,
      questionIds: ids,
      points,
      minutes: areaBossMinutes(area.id, points),
      unlocked: groups.length > 0 && left === 0,
      midBossesLeft: left,
      status: bossStatus(areaTargetId(area.id), input.battles, input.attempts, input.today, input.voidIds),
    };
  });
}
