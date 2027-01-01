/**
 * 報酬（PLAN.md §3「報酬」「マイルストーン」）。Attempt と Battle から計算する。純粋な関数だけ。
 * - 経験値: 初めて正解した問題と、期限が来た復習の正解だけ。同じ日の周回やボス戦の回答では増えない
 * - レベル: 100 経験値ごとに1つ上がる。減らない
 * - 称号: ボス撃破時。大ボスは9割以上で金
 */
import { AREAS, CATEGORY_LABELS, type AreaId, type CategoryId } from '../config/areas';
import { areaOfTarget, areaTargetId } from './areaBoss';
import type { BattleRecord } from './battle';
import { dayKey, type DayKey } from './day';
import { nextState, type AttemptLike, type ReviewState } from './srs';
import { reviewKeyOf } from './reviewKey';

export const XP_FIRST_CORRECT = 10;
export const XP_DUE_REVIEW = 10;
export const XP_PER_LEVEL = 100;
export const GOLD_RATIO = 0.9;

export interface Xp {
  total: number;
  today: number;
  level: number;
  /** 次のレベルまで */
  toNext: number;
}

export function xpOf(
  attempts: readonly AttemptLike[],
  examDay: DayKey,
  today: DayKey,
  keyOf: (a: AttemptLike) => string = (a) => reviewKeyOf(a),
  focus: ReadonlySet<string> = new Set(),
): Xp {
  const states = new Map<string, ReviewState>();
  const everCorrect = new Set<string>();
  let total = 0;
  let todayXp = 0;
  const sorted = [...attempts]
    .filter((a) => !a.battleId)
    .sort((x, y) => x.answeredAt.localeCompare(y.answeredAt));
  for (const a of sorted) {
    const day = dayKey(new Date(a.answeredAt));
    const key = keyOf(a);
    const prev = states.get(key);
    let gain = 0;
    if (a.correct) {
      if (!everCorrect.has(key)) gain = XP_FIRST_CORRECT;
      // 期限が来た復習: 前の日までに答えていて、期限が今日以前
      else if (prev && prev.lastAnswered < day && prev.due <= day) gain = XP_DUE_REVIEW;
      everCorrect.add(key);
    }
    total += gain;
    if (day === today) todayXp += gain;
    states.set(key, nextState(prev, a, day, examDay, focus.has(key)));
  }
  const level = 1 + Math.floor(total / XP_PER_LEVEL);
  return { total, today: todayXp, level, toNext: level * XP_PER_LEVEL - total };
}

export interface Title {
  targetId: string;
  kind: BattleRecord['kind'];
  name: string;
  gold: boolean;
  /** 一番良かった点の割合 */
  best: number;
  wonAt: string;
}

export function bossName(kind: BattleRecord['kind'], targetId: string): string {
  const area = areaOfTarget(targetId);
  if (area) return `大ボス ${AREAS.find((a) => a.id === area)?.areaBossName ?? area}`;
  if (kind === 'finalBoss') return 'ラスボス';
  return `中ボス ${CATEGORY_LABELS[targetId as CategoryId] ?? targetId}`;
}

const ratioOf = (b: BattleRecord) => {
  const s = Object.values(b.scoreBySubject).reduce((a, x) => ({ got: a.got + x.got, max: a.max + x.max }), {
    got: 0,
    max: 0,
  });
  return s.max > 0 ? s.got / s.max : 0;
};

/** 撃破したボスごとの称号。 */
export function titlesOf(battles: readonly BattleRecord[]): Title[] {
  const byTarget = new Map<string, BattleRecord[]>();
  for (const b of battles) {
    if (!b.finishedAt || !b.won) continue;
    byTarget.set(b.targetId, [...(byTarget.get(b.targetId) ?? []), b]);
  }
  return [...byTarget.entries()]
    .flatMap(([targetId, wins]) => {
      const first = [...wins].sort((a, b) =>
        (a.finishedAt as string).localeCompare(b.finishedAt as string),
      )[0];
      if (!first) return [];
      const best = Math.max(...wins.map(ratioOf));
      return {
        targetId,
        kind: first.kind,
        name: bossName(first.kind, targetId),
        gold: first.kind !== 'midBoss' && best >= GOLD_RATIO - 1e-9,
        best,
        wonAt: first.finishedAt as string,
      } satisfies Title;
    })
    .sort((a, b) => a.wonAt.localeCompare(b.wonAt));
}

export interface Milestone {
  due: DayKey;
  label: string;
  /** 大ボスのエリア。ラスボスは Phase 6 */
  areaId?: AreaId;
}

export const MILESTONES: readonly Milestone[] = [
  { due: '2027-03-31', label: '地理の大ボス', areaId: 'geo' },
  { due: '2027-04-30', label: '業法の大ボス', areaId: 'gyoho' },
  { due: '2027-06-15', label: '約款の大ボス', areaId: 'yakkan' },
  { due: '2027-06-30', label: '国内実務の大ボス', areaId: 'kokunai' },
  { due: '2027-08-31', label: '海外実務の大ボス', areaId: 'kaigai' },
  { due: '2027-09-15', label: 'ラスボス1戦目' },
  { due: '2027-10-10', label: 'ラスボス2戦目（試験2週間前）' },
];

export interface MilestoneState extends Milestone {
  done: boolean;
  doneAt?: string;
  overdue: boolean;
}

export function milestonesOf(battles: readonly BattleRecord[], today: DayKey): MilestoneState[] {
  const titles = titlesOf(battles);
  return MILESTONES.map((m) => {
    const t = m.areaId ? titles.find((x) => x.targetId === areaTargetId(m.areaId as AreaId)) : undefined;
    return {
      ...m,
      done: !!t,
      ...(t ? { doneAt: t.wonAt } : {}),
      overdue: !t && today > m.due,
    };
  });
}
