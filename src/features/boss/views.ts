/** ボスの入口に渡す情報を、中ボスと大ボスで同じ形にする。 */
import { CATEGORY_LABELS } from '../../config/areas';
import { areaTargetId, type AreaBoss } from '../../domain/areaBoss';
import { MID_BOSS_MINUTES, type BattleKind } from '../../domain/battle';
import type { MapGroup } from '../../domain/map';
import type { BossStatus } from '../../domain/progress';
import type { Library } from '../data';

/** 中ボスと大ボスの入口に共通の情報 */
export interface BossView {
  kind: BattleKind;
  targetId: string;
  title: string;
  questionIds: string[];
  minutes: number;
  unlocked: boolean;
  /** 解放前の説明 */
  lockText: string;
  /** 飛び級できるか（中ボスだけ） */
  canSkip: boolean;
  status: BossStatus;
}

export const midBossView = (g: MapGroup, lib: Library): BossView => ({
  kind: 'midBoss',
  targetId: g.groupId,
  title: `中ボス: ${CATEGORY_LABELS[g.groupId]}`,
  questionIds: lib.midBoss.get(g.groupId) ?? [],
  minutes: MID_BOSS_MINUTES,
  unlocked: g.boss.unlocked,
  lockText: `練習用の問題の8割に答えると解放されます（あと ${g.boss.toUnlock} 問）。`,
  canSkip: true,
  status: g.boss.status,
});

export const areaBossView = (b: AreaBoss): BossView => ({
  kind: 'areaBoss',
  targetId: areaTargetId(b.areaId),
  title: `大ボス: ${b.name}`,
  questionIds: b.questionIds,
  minutes: b.minutes,
  unlocked: b.unlocked,
  lockText: `このエリアの中ボスを全て撃破すると解放されます（あと ${b.midBossesLeft} 体）。`,
  canSkip: false,
  status: b.status,
});
