/**
 * レッスンの進行。純粋な状態遷移。
 * - 1画面に1問。間違えた問題はレッスンの最後にもう一度出し、正解するまで繰り返す
 * - 進捗 = 正解済みの問題数 / 問題数
 */
export interface Pending {
  questionId: string;
  selected: string[];
  correct: boolean;
  elapsedMs: number;
  answeredAt: string;
  confident: boolean;
}

export interface LessonSession {
  id: string;
  kind: 'group' | 'review';
  groupId?: string;
  questionIds: string[];
  /** これから出す問題（先頭が今の問題） */
  queue: string[];
  done: string[];
  /** 問題ごとの選択肢の表示順 */
  orders: Record<string, string[]>;
  /** 回答済みで、結果シートを表示中の回答（「次へ」で記録する） */
  pending?: Pending;
  /** 今の問題を表示した時刻 */
  shownAt: string;
  startedAt: string;
  wrongCount: number;
  /** このレッスンで一度でも間違えた問題（再出題の表示に使う） */
  wrongIds: string[];
}

export function startSession(
  id: string,
  plan: { kind: 'group' | 'review'; groupId?: string; questionIds: string[] },
  orders: Record<string, string[]>,
  now: Date,
): LessonSession {
  return {
    id,
    kind: plan.kind,
    ...(plan.groupId ? { groupId: plan.groupId } : {}),
    questionIds: plan.questionIds,
    queue: [...plan.questionIds],
    done: [],
    orders,
    shownAt: now.toISOString(),
    startedAt: now.toISOString(),
    wrongCount: 0,
    wrongIds: [],
  };
}

export const currentQuestion = (s: LessonSession) => s.queue[0];

export function answer(s: LessonSession, selected: string[], correct: boolean, now: Date): LessonSession {
  const questionId = s.queue[0];
  if (!questionId || s.pending) return s;
  return {
    ...s,
    pending: {
      questionId,
      selected,
      correct,
      elapsedMs: Math.max(0, now.getTime() - new Date(s.shownAt).getTime()),
      answeredAt: now.toISOString(),
      confident: true,
    },
  };
}

export function setConfident(s: LessonSession, confident: boolean): LessonSession {
  return s.pending ? { ...s, pending: { ...s.pending, confident } } : s;
}

/** 「次へ」。記録すべき回答と、次の状態を返す。 */
export function next(s: LessonSession, now: Date): { session: LessonSession; record?: Pending } {
  const p = s.pending;
  if (!p) return { session: s };
  const [head, ...rest] = s.queue;
  const queue = p.correct ? rest : [...rest, head as string];
  const done = p.correct && !s.done.includes(p.questionId) ? [...s.done, p.questionId] : s.done;
  const { pending: _omit, ...without } = s;
  void _omit;
  return {
    session: {
      ...without,
      queue,
      done,
      shownAt: now.toISOString(),
      wrongCount: s.wrongCount + (p.correct ? 0 : 1),
    },
    record: p,
  };
}

export const progress = (s: LessonSession) =>
  s.questionIds.length ? s.done.length / s.questionIds.length : 1;
export const isFinished = (s: LessonSession) => s.queue.length === 0 && !s.pending;
