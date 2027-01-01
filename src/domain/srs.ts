/**
 * 復習（通常戦）。PLAN.md §8。
 * box: 0 当日 / 1 1日 / 2 3日 / 3 7日 / 4 14日 / 5 30日
 * - 自信ありの正解で1つ上がる。勘の正解は据え置きで翌日。不正解は0に戻る（当日もう一度）
 * - 当日の再出題（その日に間違えた問題）で正解したら box 1
 * - 次回日が試験7日前より後なら7日前に繰り上げる。すでに過ぎていれば翌日
 * 状態は Attempt から再計算する（ボス戦の回答は含めない）。
 * 集計の単位は復習キー（src/domain/reviewKey.ts）。
 * 苦手リストの `*` の復習キー（focus、PLAN §6-7）は、間隔を FOCUS_INTERVALS にする。
 */
import { addDays, dayKey, type DayKey } from './day';
import { reviewKeyOf } from './reviewKey';

export const INTERVALS = [0, 1, 3, 7, 14, 30] as const;
export const MAX_BOX = INTERVALS.length - 1;
/** 苦手リストの `*` の名称の間隔（当日, 1日, 2日, 4日, 7日, 14日） */
export const FOCUS_INTERVALS = [0, 1, 2, 4, 7, 14] as const;

export interface ReviewState {
  box: number;
  due: DayKey;
  /** 最後に間違えた学習日 */
  lastWrong?: DayKey;
  attempts: number;
  correctCount: number;
  lastAnswered: DayKey;
}

export interface AttemptLike {
  questionId: string;
  correct: boolean;
  confident: boolean;
  answeredAt: string;
  battleId?: string;
  reviewKey?: string;
}

export function clampToExam(due: DayKey, today: DayKey, examDay: DayKey): DayKey {
  const limit = addDays(examDay, -7);
  if (due <= limit) return due;
  return limit > today ? limit : addDays(today, 1);
}

export function nextState(
  prev: ReviewState | undefined,
  a: { correct: boolean; confident: boolean },
  today: DayKey,
  examDay: DayKey,
  focused = false,
): ReviewState {
  const table: readonly number[] = focused ? FOCUS_INTERVALS : INTERVALS;
  const base = {
    attempts: (prev?.attempts ?? 0) + 1,
    correctCount: (prev?.correctCount ?? 0) + (a.correct ? 1 : 0),
    lastAnswered: today,
  };
  if (!a.correct) {
    return { ...base, box: 0, due: today, lastWrong: today };
  }
  const retryToday = prev?.lastWrong === today;
  let box: number;
  let due: DayKey;
  if (retryToday) {
    box = 1;
    due = addDays(today, table[1] as number);
  } else if (a.confident) {
    box = Math.min((prev?.box ?? 0) + 1, MAX_BOX);
    due = addDays(today, table[box] as number);
  } else {
    box = prev?.box ?? 0;
    due = addDays(today, 1);
  }
  return {
    ...base,
    box,
    due: clampToExam(due, today, examDay),
    ...(prev?.lastWrong ? { lastWrong: prev.lastWrong } : {}),
  };
}

/**
 * 回答の記録から、復習キーごとの復習状態を作る。answeredAt の順に適用する。
 * keyOf は問題側の reviewKey を引くために渡す（省略時は Attempt の値か q:<questionId>）。
 */
export function replay(
  attempts: readonly AttemptLike[],
  examDay: DayKey,
  keyOf: (a: AttemptLike) => string = (a) => reviewKeyOf(a),
  focus: ReadonlySet<string> = new Set(),
): Map<string, ReviewState> {
  const states = new Map<string, ReviewState>();
  const sorted = [...attempts]
    .filter((a) => !a.battleId)
    .sort((x, y) => x.answeredAt.localeCompare(y.answeredAt));
  for (const a of sorted) {
    const today = dayKey(new Date(a.answeredAt));
    const key = keyOf(a);
    states.set(key, nextState(states.get(key), a, today, examDay, focus.has(key)));
  }
  return states;
}

export const isDue = (s: ReviewState | undefined, today: DayKey) => !!s && s.due <= today;
