import { AREAS, type CategoryId } from '../config/areas';
import { areaOfTarget } from '../domain/areaBoss';
import type { BattleKind } from '../domain/battle';

/**
 * ボスの絵（決定21）。行き先ごとの名所をキャラクターにした。飾りなので読み上げない。
 * - ready: 待ち構える（太い眉）
 * - beaten: 撃破された（目が ×、星が回る）
 */
export type BossMood = 'ready' | 'beaten';
export type BossArt =
  'inspector' | 'scroll' | 'fuji' | 'globe' | 'machine' | 'clock' | 'passport' | 'tower' | 'jet';

const ART_OF_GROUP: Record<CategoryId, BossArt> = {
  'gyoho.registration': 'inspector',
  'gyoho.transaction': 'inspector',
  'gyoho.conduct': 'inspector',
  'yakkan.package': 'scroll',
  'yakkan.compensation': 'scroll',
  'yakkan.other': 'scroll',
  'kokunai.geo': 'fuji',
  'kaigai.geo': 'globe',
  'kokunai.fare': 'machine',
  'kaigai.fare': 'machine',
  'kaigai.practice': 'clock',
  'kaigai.immigration': 'passport',
  'kaigai.english': 'globe',
};

/** 中ボスはグループ、大ボスは管制塔、ラスボスはジャンボ機 */
export function bossArtOf(kind: BattleKind, targetId: string): BossArt {
  if (kind === 'finalBoss') return 'jet';
  if (areaOfTarget(targetId)) return 'tower';
  return ART_OF_GROUP[targetId as CategoryId] ?? 'tower';
}

/** 搭乗口の番号: エリアの順 + ステージの順（大ボスは 0、ラスボスは 99） */
export function gateOf(kind: BattleKind, targetId: string): number {
  if (kind === 'finalBoss') return 99;
  const areaId = areaOfTarget(targetId);
  if (areaId) return (AREAS.find((a) => a.id === areaId)?.order ?? 0) * 10;
  for (const a of AREAS) {
    const i = a.stages.indexOf(targetId as CategoryId);
    if (i >= 0) return a.order * 10 + i + 1;
  }
  return 0;
}
