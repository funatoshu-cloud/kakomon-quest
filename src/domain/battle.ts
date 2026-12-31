/**
 * ボス戦（PLAN.md §3、§3-1）。純粋な関数だけ。時刻は引数で受け取る。
 * - 下書き（選択・見直しの印）は提出まで Attempt にしない
 * - 期限を過ぎたら、期限までの選択で提出する（時間切れ）
 * - 勝利は配点の7割以上。void は回答に関係なく配点を加える
 */
import { grade } from './scoring';

export type BattleKind = 'midBoss' | 'areaBoss' | 'finalBoss';

export const MID_BOSS_MINUTES = 15;
export const WIN_RATIO = 0.7;

export interface BattleQuestion {
  id: string;
  answer: readonly string[];
  points: number;
  status: string;
  /** 科目の集計キー（中ボスはグループ ID） */
  subject: string;
}

export interface BattleRecord {
  id: string;
  kind: BattleKind;
  targetId: string;
  questionIds: string[];
  startedAt: string;
  deadlineAt: string;
  finishedAt?: string;
  scoreBySubject: Record<string, { got: number; max: number }>;
  won?: boolean;
  isRematch: boolean;
  timedOut?: boolean;
}

export interface BattleDraft {
  battleId: string;
  selected: Record<string, string[]>;
  marked: string[];
  index: number;
  /** 問題ごとの選択肢の表示順 */
  orders: Record<string, string[]>;
}

export function startBattle(
  id: string,
  kind: BattleKind,
  targetId: string,
  questionIds: string[],
  now: Date,
  minutes: number,
  isRematch: boolean,
): BattleRecord {
  return {
    id,
    kind,
    targetId,
    questionIds,
    startedAt: now.toISOString(),
    deadlineAt: new Date(now.getTime() + minutes * 60_000).toISOString(),
    scoreBySubject: {},
    isRematch,
  };
}

export const isExpired = (b: BattleRecord, now: Date) => now.getTime() >= new Date(b.deadlineAt).getTime();
export const remainingMs = (b: BattleRecord, now: Date) =>
  Math.max(0, new Date(b.deadlineAt).getTime() - now.getTime());

/** 勝利に必要な正解点（ボスHP の最大値）。 */
export const hpOf = (max: number) => Math.ceil(max * WIN_RATIO - 1e-9);

export interface QuestionResult {
  questionId: string;
  selected: string[];
  correct: boolean;
  /** 得た点（void は回答に関係なく配点） */
  got: number;
}

export interface BattleScore {
  results: QuestionResult[];
  scoreBySubject: Record<string, { got: number; max: number }>;
  got: number;
  max: number;
  hp: number;
  won: boolean;
}

export function scoreBattle(
  questions: readonly BattleQuestion[],
  selected: Record<string, string[]>,
): BattleScore {
  const scoreBySubject: Record<string, { got: number; max: number }> = {};
  const results = questions.map((q) => {
    const sel = selected[q.id] ?? [];
    const correct = sel.length > 0 && grade(q.answer, sel).correct;
    const got = q.status === 'void' || correct ? q.points : 0;
    const s = (scoreBySubject[q.subject] ??= { got: 0, max: 0 });
    s.got += got;
    s.max += q.points;
    return { questionId: q.id, selected: sel, correct, got };
  });
  const got = results.reduce((a, r) => a + r.got, 0);
  const max = questions.reduce((a, q) => a + q.points, 0);
  const hp = hpOf(max);
  return { results, scoreBySubject, got, max, hp, won: max > 0 && got >= hp };
}

/**
 * 提出する。期限後なら期限で締め、時間切れとする。
 * 返す results を Attempt（battleId 付き）として追記する。
 */
export function finishBattle(
  b: BattleRecord,
  draft: BattleDraft,
  questions: readonly BattleQuestion[],
  now: Date,
): { battle: BattleRecord; score: BattleScore; finishedAt: Date } {
  if (b.finishedAt) throw new Error('終了済みの戦い');
  const timedOut = isExpired(b, now);
  const finishedAt = timedOut ? new Date(b.deadlineAt) : now;
  const byId = new Map(questions.map((q) => [q.id, q]));
  const qs = b.questionIds.map((id) => {
    const q = byId.get(id);
    if (!q) throw new Error(`問題がない: ${id}`);
    return q;
  });
  const score = scoreBattle(qs, draft.selected);
  return {
    battle: {
      ...b,
      finishedAt: finishedAt.toISOString(),
      scoreBySubject: score.scoreBySubject,
      won: score.won,
      ...(timedOut ? { timedOut: true } : {}),
    },
    score,
    finishedAt,
  };
}

export const unanswered = (b: BattleRecord, d: BattleDraft) =>
  b.questionIds.filter((id) => (d.selected[id] ?? []).length === 0);

export function toggleChoice(
  d: BattleDraft,
  questionId: string,
  choiceId: string,
  multi: boolean,
): BattleDraft {
  const cur = d.selected[questionId] ?? [];
  const next = multi
    ? cur.includes(choiceId)
      ? cur.filter((c) => c !== choiceId)
      : [...cur, choiceId]
    : cur.includes(choiceId)
      ? []
      : [choiceId];
  return { ...d, selected: { ...d.selected, [questionId]: next } };
}

export function toggleMark(d: BattleDraft, questionId: string): BattleDraft {
  return {
    ...d,
    marked: d.marked.includes(questionId)
      ? d.marked.filter((x) => x !== questionId)
      : [...d.marked, questionId],
  };
}
