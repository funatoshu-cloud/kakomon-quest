/**
 * 地図の進み具合（PLAN.md §3-1）: 丸と王冠、中ボスの解放、修行リスト、連続記録、1日の目標。
 * 状態は Attempt・Battle・lessonLog から計算する。時刻は引数で受け取る。
 */
import type { BattleRecord } from './battle';
import { addDays, dayKey, type DayKey } from './day';
import type { LessonQuestion } from './lesson';
import type { ReviewState } from './srs';

export const CIRCLE_SIZE = 3;
export const UNLOCK_RATIO = 0.8;
export const REST_DAYS_PER_WEEK = 2;
export const DAILY_GOALS = [1, 2, 4] as const;
export type DailyGoal = (typeof DAILY_GOALS)[number];
export const DEFAULT_DAILY_GOAL: DailyGoal = 2;

export interface Circle {
  index: number;
  questions: LessonQuestion[];
}

/** グループの練習用の問題を出題順に3問ずつ分ける。 */
export function circlesOf(groupQuestions: readonly LessonQuestion[]): Circle[] {
  const sorted = [...groupQuestions].sort((a, b) => a.order - b.order);
  const out: Circle[] = [];
  for (let i = 0; i < sorted.length; i += CIRCLE_SIZE) {
    out.push({ index: out.length, questions: sorted.slice(i, i + CIRCLE_SIZE) });
  }
  return out;
}

/** 王冠 0〜3。一番弱い問題で決める。 */
export function crownsOf(c: Circle, states: ReadonlyMap<string, ReviewState>): 0 | 1 | 2 | 3 {
  if (c.questions.length === 0) return 0;
  const boxes = c.questions.map((q) => states.get(q.reviewKey)?.box);
  if (boxes.some((b) => b === undefined)) return 0;
  const min = Math.min(...(boxes as number[]));
  return min >= 5 ? 3 : min >= 3 ? 2 : 1;
}

/** 練習用の問題のうち、通常戦で回答した割合。 */
export function answeredRatio(
  groupQuestions: readonly LessonQuestion[],
  states: ReadonlyMap<string, ReviewState>,
) {
  if (groupQuestions.length === 0) return 0;
  return groupQuestions.filter((q) => states.has(q.reviewKey)).length / groupQuestions.length;
}

export const isUnlocked = (
  groupQuestions: readonly LessonQuestion[],
  states: ReadonlyMap<string, ReviewState>,
) => groupQuestions.length > 0 && answeredRatio(groupQuestions, states) >= UNLOCK_RATIO - 1e-9;

/** 解放まであと何問。 */
export function toUnlock(
  groupQuestions: readonly LessonQuestion[],
  states: ReadonlyMap<string, ReviewState>,
) {
  const need = Math.ceil(groupQuestions.length * UNLOCK_RATIO - 1e-9);
  return Math.max(0, need - groupQuestions.filter((q) => states.has(q.reviewKey)).length);
}

export interface AttemptLite {
  questionId: string;
  correct: boolean;
  answeredAt: string;
  battleId?: string;
}

export type BossStatus =
  | { kind: 'none' }
  | { kind: 'won'; battle: BattleRecord }
  | {
      kind: 'lost';
      battle: BattleRecord;
      /** 修行リスト（まだ正解していない問題） */
      training: string[];
      /** 修行で正解した問題 */
      cleared: string[];
      canRematch: boolean;
    };

/** 終了した戦いの、問題ごとの正誤 */
const battleWrong = (b: BattleRecord, attempts: readonly AttemptLite[]) => {
  const correct = new Set(attempts.filter((a) => a.battleId === b.id && a.correct).map((a) => a.questionId));
  return b.questionIds.filter((id) => !correct.has(id));
};

/**
 * 対象（中ボスならグループ）の状態。
 * - 一度でも勝てば撃破
 * - 最後に負けた戦いの、間違えた問題が修行リスト。戦いの後の通常戦で正解したら消える
 * - 修行リストが空で、負けた日の翌学習日以降なら再戦できる
 * voidIds は全員正解の問題（修行リストに入れない）。
 */
export function bossStatus(
  targetId: string,
  battles: readonly BattleRecord[],
  attempts: readonly AttemptLite[],
  today: DayKey,
  voidIds: ReadonlySet<string> = new Set(),
): BossStatus {
  const done = battles
    .filter((b) => b.targetId === targetId && b.finishedAt)
    .sort((a, b) => (a.finishedAt as string).localeCompare(b.finishedAt as string));
  const win = done.find((b) => b.won);
  if (win) return { kind: 'won', battle: win };
  const last = done[done.length - 1];
  if (!last) return { kind: 'none' };
  const wrong = battleWrong(last, attempts).filter((id) => !voidIds.has(id));
  const after = attempts.filter(
    (a) =>
      !a.battleId && a.correct && a.answeredAt >= (last.finishedAt as string) && wrong.includes(a.questionId),
  );
  const clearedSet = new Set(after.map((a) => a.questionId));
  const training = wrong.filter((id) => !clearedSet.has(id));
  const lostDay = dayKey(new Date(last.finishedAt as string));
  return {
    kind: 'lost',
    battle: last,
    training,
    cleared: wrong.filter((id) => clearedSet.has(id)),
    canRematch: training.length === 0 && today > lostDay,
  };
}

/** 未終了の戦い（再開する）。 */
export const openBattle = (battles: readonly BattleRecord[]) => battles.find((b) => !b.finishedAt);

// ---- 連続記録と1日の目標 ----

/** 月曜始まりの週の月曜日 */
function weekOf(day: DayKey): DayKey {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=日
  return addDays(day, -((dow + 6) % 7));
}

export interface Streak {
  current: number;
  best: number;
  /** 今日がまだなら false */
  doneToday: boolean;
  /** 今週使った休み */
  restUsedThisWeek: number;
}

/**
 * 学習日の一覧から連続記録を出す。数えるのはレッスンをした日だけ。
 * レッスンのない日は同じ週で2日まで休みにし、3日目で途切れる。今日はまだ途切れない。
 */
export function streakOf(activeDays: Iterable<DayKey>, today: DayKey): Streak {
  const days = new Set(activeDays);
  const sorted = [...days].filter((d) => d <= today).sort();
  const first = sorted[0];
  if (!first) return { current: 0, best: 0, doneToday: false, restUsedThisWeek: 0 };
  let run = 0;
  let best = 0;
  const rest = new Map<DayKey, number>();
  for (let d = first; d <= today; d = addDays(d, 1)) {
    if (days.has(d)) {
      run += 1;
      best = Math.max(best, run);
    } else if (d !== today) {
      const w = weekOf(d);
      const used = rest.get(w) ?? 0;
      if (used < REST_DAYS_PER_WEEK && run > 0) rest.set(w, used + 1);
      else run = 0;
    }
  }
  return { current: run, best, doneToday: days.has(today), restUsedThisWeek: rest.get(weekOf(today)) ?? 0 };
}

export interface LessonLogEntry {
  id: string;
  finishedAt: string;
  kind: 'group' | 'review' | 'circle' | 'training' | 'battle';
  groupId?: string;
}

export const lessonDays = (log: readonly LessonLogEntry[]) => log.map((l) => dayKey(new Date(l.finishedAt)));

export const lessonsToday = (log: readonly LessonLogEntry[], today: DayKey) =>
  lessonDays(log).filter((d) => d === today).length;
