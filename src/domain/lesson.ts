/**
 * レッスンの組み立て。PLAN.md §3, §8。
 * - 地図のレッスン: 同じグループの新しい問題2問と期限が来た復習1問。復習がなければ3問とも新しい問題
 * - 復習レッスン: 範囲を混ぜて、期限が来た問題だけ
 * - 「続ける」: 期限切れの復習が15問以上なら復習レッスン、それ以外は地図の最初の未完了グループ
 */
import { AREAS, type CategoryId } from '../config/areas';
import type { DayKey } from './day';
import { isDue, type ReviewState } from './srs';

export interface LessonQuestion {
  id: string;
  category: CategoryId;
  /** 出題順（年度・設問番号など）。小さいほど先 */
  order: number;
  /** 苦手リスト（PLAN §6-7）。新しい問題は 2（`*`）、1（その他の苦手リスト）、なしの順に出す */
  focus?: 1 | 2;
  /** 復習キー。states はこのキーで引く */
  reviewKey: string;
}

export type LessonPlan =
  { kind: 'group'; groupId: CategoryId; questionIds: string[] } | { kind: 'review'; questionIds: string[] };

export const REVIEW_FIRST_THRESHOLD = 15;

/** 同じ復習キーの問題は、期限の来た分として1問だけ出す */
const uniqueByKey = (qs: LessonQuestion[]) => {
  const seen = new Set<string>();
  return qs.filter((q) => (seen.has(q.reviewKey) ? false : (seen.add(q.reviewKey), true)));
};

const byDue = (states: Map<string, ReviewState>) => (a: LessonQuestion, b: LessonQuestion) =>
  (states.get(a.reviewKey)?.due ?? '').localeCompare(states.get(b.reviewKey)?.due ?? '') || a.order - b.order;

export function groupLesson(
  groupId: CategoryId,
  pool: readonly LessonQuestion[],
  states: Map<string, ReviewState>,
  today: DayKey,
  size = 3,
): LessonPlan {
  const inGroup = pool.filter((q) => q.category === groupId);
  const fresh = inGroup
    .filter((q) => !states.has(q.reviewKey))
    .sort((a, b) => (b.focus ?? 0) - (a.focus ?? 0) || a.order - b.order);
  const due = uniqueByKey(inGroup.filter((q) => isDue(states.get(q.reviewKey), today)).sort(byDue(states)));
  const reviewSlots = due.length > 0 ? Math.max(1, Math.round(size / 3)) : 0;
  const picked = [...due.slice(0, reviewSlots), ...fresh.slice(0, size - reviewSlots)];
  // 足りなければ、残りの期限の来た問題、次に期限前の問題（期限が近い順）で埋める
  const rest = [
    ...due.slice(reviewSlots),
    ...inGroup
      .filter((q) => states.has(q.reviewKey) && !isDue(states.get(q.reviewKey), today))
      .sort(byDue(states)),
  ];
  for (const q of rest) {
    if (picked.length >= size) break;
    if (!picked.includes(q)) picked.push(q);
  }
  return { kind: 'group', groupId, questionIds: picked.slice(0, size).map((q) => q.id) };
}

export function reviewLesson(
  pool: readonly LessonQuestion[],
  states: Map<string, ReviewState>,
  today: DayKey,
  size = 3,
): LessonPlan {
  const due = uniqueByKey(pool.filter((q) => isDue(states.get(q.reviewKey), today)).sort(byDue(states)));
  return { kind: 'review', questionIds: due.slice(0, size).map((q) => q.id) };
}

/** 地図に並ぶグループ（エリア順、ステージ順）。 */
export const MAP_GROUPS: CategoryId[] = AREAS.flatMap((a) => [...a.stages]);

export interface GroupProgress {
  groupId: CategoryId;
  total: number;
  answered: number;
  due: number;
}

export function progressByGroup(
  pool: readonly LessonQuestion[],
  states: Map<string, ReviewState>,
  today: DayKey,
): GroupProgress[] {
  return MAP_GROUPS.map((groupId) => {
    const qs = pool.filter((q) => q.category === groupId);
    return {
      groupId,
      total: qs.length,
      answered: qs.filter((q) => states.has(q.reviewKey)).length,
      due: qs.filter((q) => isDue(states.get(q.reviewKey), today)).length,
    };
  });
}

/** 「続ける」が勧めるレッスン。出せる問題がなければ null。 */
export function recommend(
  pool: readonly LessonQuestion[],
  states: Map<string, ReviewState>,
  today: DayKey,
  size = 3,
): LessonPlan | null {
  const dueCount = pool.filter((q) => isDue(states.get(q.reviewKey), today)).length;
  if (dueCount >= REVIEW_FIRST_THRESHOLD) return reviewLesson(pool, states, today, size);
  const current = progressByGroup(pool, states, today).find((g) => g.answered < g.total);
  if (current) return groupLesson(current.groupId, pool, states, today, size);
  if (dueCount > 0) return reviewLesson(pool, states, today, size);
  // すべて回答済みで期限も来ていない: 正答率の低いグループ（他エリアの弱点）
  const weakest = progressByGroup(pool, states, today)
    .filter((g) => g.total > 0)
    .map((g) => {
      const qs = pool.filter((q) => q.category === g.groupId);
      const att = qs.reduce((s, q) => s + (states.get(q.reviewKey)?.attempts ?? 0), 0);
      const ok = qs.reduce((s, q) => s + (states.get(q.reviewKey)?.correctCount ?? 0), 0);
      return { g, rate: att ? ok / att : 1 };
    })
    .sort((a, b) => a.rate - b.rate)[0];
  return weakest ? groupLesson(weakest.g.groupId, pool, states, today, size) : null;
}
