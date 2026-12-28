/** 画面から使う保存処理。時刻と ID はここで作る（domain には渡すだけ）。 */
import { EXAM_DAY } from '../config/exam';
import { parseQuestionBank } from '../content/load';
import type { Attempt, Question, QuestionBank } from '../content/schema';
import type { LessonQuestion } from '../domain/lesson';
import type { LessonSession, Pending } from '../domain/session';
import { replay, type ReviewState } from '../domain/srs';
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
  await d.transaction('rw', d.questions, d.contexts, async () => {
    await d.questions.bulkPut(bank.questions);
    await d.contexts.bulkPut(bank.contexts);
  });
  return {
    ok: true,
    added: ids.filter((id) => !existing.has(id)).length,
    updated: existing.size,
    errors: [],
  };
}

export async function importJson(json: string, d: AppDB = db): Promise<ImportResult> {
  const r = parseQuestionBank(json);
  if (!r.ok) return { ok: false, added: 0, updated: 0, errors: r.errors };
  return importBank(r.bank, d);
}

/** 通常戦に出せる問題。過去問を読み込んだらサンプルは出さない。ボス用・未確認・void は出さない。 */
export function practicePool(questions: readonly Question[]): Question[] {
  const hasPast = questions.some((q) => q.source.kind === 'past');
  return questions.filter(
    (q) => q.status === 'active' && q.pool === 'practice' && (!hasPast || q.source.kind === 'past'),
  );
}

export function toLessonQuestions(qs: readonly Question[]): LessonQuestion[] {
  return qs.map((q, i) => ({
    id: q.id,
    category: q.category,
    order: q.source.kind === 'past' ? (q.source.year ?? 0) * 1000 + (q.source.questionNo ?? 0) : 100_000 + i,
  }));
}

export async function reviewStates(d: AppDB = db): Promise<Map<string, ReviewState>> {
  return replay(await d.attempts.toArray(), EXAM_DAY);
}

export async function recordAttempt(p: Pending, d: AppDB = db, battleId?: string): Promise<Attempt> {
  const a: Attempt = {
    id: crypto.randomUUID(),
    questionId: p.questionId,
    selected: p.selected,
    correct: p.correct,
    confident: p.confident,
    elapsedMs: Math.round(p.elapsedMs),
    answeredAt: p.answeredAt,
    ...(battleId ? { battleId } : {}),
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

/** 「次へ」: 回答の記録と、進行の保存を一度に行う（途中で終了しても食い違わない）。 */
export async function commitStep(record: Pending | undefined, session: LessonSession | null, d: AppDB = db) {
  await d.transaction('rw', d.attempts, d.sessions, async () => {
    if (record) await recordAttempt(record, d);
    if (session) await saveSession(session, d);
    else await clearSession(d);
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
