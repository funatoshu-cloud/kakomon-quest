/** 画面から使う保存処理。時刻と ID はここで作る（domain には渡すだけ）。 */
import { EXAM_DAY } from '../config/exam';
import { parseQuestionBank } from '../content/load';
import type { Attempt, Question, QuestionBank } from '../content/schema';
import type { LessonQuestion } from '../domain/lesson';
import type { LessonSession, Pending } from '../domain/session';
import { questionReviewKey, reviewKeyOf } from '../domain/reviewKey';
import { replay, type ReviewState } from '../domain/srs';
import type { BattleDraft, BattleRecord, BattleScore } from '../domain/battle';
import type { LessonLogEntry } from '../domain/progress';
import { db, type AppDB } from './db';

export interface ImportResult {
  ok: boolean;
  added: number;
  updated: number;
  errors: string[];
}

export async function importBank(bank: QuestionBank, d: AppDB = db): Promise<ImportResult> {
  const ids = bank.questions.map((q) => q.id);
  const existing = new Set((await d.questions.bulkGet(ids)).filter(Boolean).map((q) => (q as Question).id));
  await d.transaction('rw', d.questions, d.contexts, d.readings, async () => {
    await d.questions.bulkPut(bank.questions);
    await d.contexts.bulkPut(bank.contexts);
    await d.readings.bulkPut(bank.readings);
  });
  if (bank.focus) {
    const all = await getMeta<Record<string, StoredFocus>>(FOCUS_KEY, {}, d);
    await setMeta(
      FOCUS_KEY,
      { ...all, [bank.focus.id]: { keys: bank.focus.keys, next: bank.focus.next } },
      d,
    );
  }
  return {
    ok: true,
    added: ids.filter((id) => !existing.has(id)).length,
    updated: existing.size,
    errors: [],
  };
}

const FOCUS_KEY = 'focus';
interface StoredFocus {
  keys: string[];
  next: string[];
}
export interface Focus {
  /** `*` の名称の復習キー（先に出し、間隔を短くする） */
  keys: Set<string>;
  /** その他の苦手リストの名称の復習キー（基本リストより先に出す） */
  next: Set<string>;
}

/** 読み込んだ問題集の focus（苦手リスト、PLAN §6-7）を合わせる */
export async function loadFocus(d: AppDB = db): Promise<Focus> {
  const all = Object.values(await getMeta<Record<string, StoredFocus>>(FOCUS_KEY, {}, d));
  return { keys: new Set(all.flatMap((f) => f.keys)), next: new Set(all.flatMap((f) => f.next)) };
}

export async function importJson(json: string, d: AppDB = db): Promise<ImportResult> {
  const r = parseQuestionBank(json);
  if (!r.ok) return { ok: false, added: 0, updated: 0, errors: r.errors };
  return importBank(r.bank, d);
}

export const isSample = (q: Pick<Question, 'id'>) => q.id.startsWith('sample-');

/**
 * 通常戦に出せる問題。ボス用・未確認・void は出さない。
 * 撃破した中ボスの問題は通常戦に加える（beaten は撃破したグループ）。
 * 過去問や自作問題（サンプル以外）を読み込んだら、同梱のサンプルは出さない。
 */
export function practicePool(
  questions: readonly Question[],
  beaten: ReadonlySet<string> = new Set(),
  beatenAreas: ReadonlySet<string> = new Set(),
): Question[] {
  // 撃破したボスの問題は通常戦に加える（§4「使い終わったボスの問題」）
  const ready = questions.filter(
    (q) =>
      q.status === 'active' &&
      (q.pool === 'practice' ||
        (q.pool === 'midBoss' && beaten.has(q.category)) ||
        (q.pool === 'areaBoss' && !!q.bossTarget && beatenAreas.has(q.bossTarget))),
  );
  // 生成問題だけでは、サンプルを隠さない（取り込んだ問題集があるときだけ隠す）
  const hasReal = ready.some((q) => !isSample(q) && !q.id.startsWith('gen.'));
  return ready.filter((q) => !hasReal || !isSample(q));
}

export function toLessonQuestions(
  qs: readonly Question[],
  focus: Focus = { keys: new Set(), next: new Set() },
): LessonQuestion[] {
  const tier = (k: string) => (focus.keys.has(k) ? 2 : focus.next.has(k) ? 1 : 0);
  return qs.map((q, i) => ({
    id: q.id,
    category: q.category,
    reviewKey: questionReviewKey(q),
    ...(tier(questionReviewKey(q)) ? { focus: tier(questionReviewKey(q)) as 1 | 2 } : {}),
    order: q.source.kind === 'past' ? (q.source.year ?? 0) * 1000 + (q.source.questionNo ?? 0) : 100_000 + i,
  }));
}

/** 問題側の reviewKey も見て、復習キーを決める関数 */
export function keyResolver(byId: ReadonlyMap<string, Pick<Question, 'reviewKey'>>) {
  return (a: { questionId: string; reviewKey?: string | undefined }) =>
    reviewKeyOf(a, byId.get(a.questionId));
}

export async function reviewStates(d: AppDB = db): Promise<Map<string, ReviewState>> {
  const [attempts, questions, focus] = await Promise.all([
    d.attempts.toArray(),
    d.questions.toArray(),
    loadFocus(d),
  ]);
  return replay(attempts, EXAM_DAY, keyResolver(new Map(questions.map((q) => [q.id, q]))), focus.keys);
}

/** 回答に残す問題の情報（復習キー、過去問か自作か） */
export interface AttemptMeta {
  reviewKey: string;
  sourceKind: 'past' | 'original';
  generator?: { id: string; version: number; seed: number };
  mistakeType?: string;
}

export const metaOf = (q: Question, selected: readonly string[] = []): AttemptMeta => {
  const mistake = q.choices.find((c) => selected.includes(c.id) && !q.answer.includes(c.id))?.mistakeType;
  return {
    reviewKey: questionReviewKey(q),
    sourceKind: q.source.kind,
    ...(mistake ? { mistakeType: mistake } : {}),
  };
};

export async function recordAttempt(
  p: Pending,
  d: AppDB = db,
  battleId?: string,
  meta?: AttemptMeta,
): Promise<Attempt> {
  const a: Attempt = {
    id: crypto.randomUUID(),
    questionId: p.questionId,
    selected: p.selected,
    correct: p.correct,
    confident: p.confident,
    elapsedMs: Math.round(p.elapsedMs),
    answeredAt: p.answeredAt,
    ...(battleId ? { battleId } : {}),
    ...(meta ?? {}),
  };
  await d.attempts.add(a);
  return a;
}

export async function saveSession(session: LessonSession, d: AppDB = db): Promise<void> {
  await d.sessions.put({ id: 'current', session });
}

export async function loadSession(d: AppDB = db): Promise<LessonSession | undefined> {
  return (await d.sessions.get('current'))?.session;
}

export async function clearSession(d: AppDB = db): Promise<void> {
  await d.sessions.delete('current');
}

/**
 * 「次へ」: 回答の記録と、進行の保存を一度に行う（途中で終了しても食い違わない）。
 * レッスンが終わったら（session が null）、finished をレッスンの記録に追記する。
 */
export async function commitStep(
  record: Pending | undefined,
  session: LessonSession | null,
  d: AppDB = db,
  meta?: AttemptMeta,
  finished?: LessonLogEntry,
) {
  await d.transaction('rw', d.attempts, d.sessions, d.lessonLog, async () => {
    if (record) await recordAttempt(record, d, undefined, meta);
    if (session) await saveSession(session, d);
    else {
      await clearSession(d);
      if (finished) await d.lessonLog.add(finished);
    }
  });
}

// ---- ボス戦（§3-1） ----

export async function saveBattleStart(b: BattleRecord, draft: BattleDraft, d: AppDB = db): Promise<void> {
  await d.transaction('rw', d.battles, d.battleDrafts, async () => {
    if (await d.battles.filter((x) => !x.finishedAt).count()) throw new Error('未終了の戦いがある');
    await d.battles.add(b);
    await d.battleDrafts.put(draft);
  });
}

export async function saveDraft(draft: BattleDraft, d: AppDB = db): Promise<void> {
  await d.battleDrafts.put(draft);
}

/**
 * 提出: 全問の Attempt（battleId 付き）、終了した戦い、レッスンの記録を一度に保存し、下書きを消す。
 * 同じ戦いを二度提出しない。
 */
export async function saveBattleFinish(
  battle: BattleRecord,
  score: BattleScore,
  finishedAt: Date,
  metaById: ReadonlyMap<string, AttemptMeta>,
  d: AppDB = db,
): Promise<void> {
  await d.transaction('rw', [d.attempts, d.battles, d.battleDrafts, d.lessonLog], async () => {
    const cur = await d.battles.get(battle.id);
    if (!cur || cur.finishedAt) throw new Error('終了済みか、ない戦い');
    for (const r of score.results) {
      await recordAttempt(
        {
          questionId: r.questionId,
          selected: r.selected,
          correct: r.correct,
          confident: true,
          elapsedMs: 0,
          answeredAt: finishedAt.toISOString(),
        },
        d,
        battle.id,
        metaById.get(r.questionId),
      );
    }
    await d.battles.put(battle);
    await d.battleDrafts.delete(battle.id);
    await d.lessonLog.add({
      id: `battle:${battle.id}`,
      finishedAt: finishedAt.toISOString(),
      kind: 'battle',
      groupId: battle.targetId,
    });
  });
}

export async function reportQuestion(questionId: string, now: Date, d: AppDB = db): Promise<void> {
  await d.reports.add({ questionId, reportedAt: now.toISOString() });
}

export async function getMeta<T>(key: string, fallback: T, d: AppDB = db): Promise<T> {
  const m = await d.meta.get(key);
  return m === undefined ? fallback : (m.value as T);
}

export async function setMeta(key: string, value: unknown, d: AppDB = db): Promise<void> {
  await d.meta.put({ key, value });
}

/** iOS で保存データが消されにくくする。 */
export async function requestPersist(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
