/** レッスンを始める（ID と乱数の種はここで作る）。 */
import { db } from '../../db/db';
import type { LessonPlan } from '../../domain/lesson';
import { choiceOrder, rngFrom, seedOf } from '../../domain/random';
import { startSession, type LessonSession } from '../../domain/session';
import { saveSession } from '../../db/repo';
import type { Library } from '../data';

export async function beginLesson(plan: LessonPlan, lib: Library, now: Date): Promise<LessonSession> {
  const id = crypto.randomUUID();
  const orders: Record<string, string[]> = {};
  for (const qid of plan.questionIds) {
    const q = lib.byId.get(qid);
    if (!q) continue;
    const seen = await db.attempts.where('questionId').equals(qid).count();
    orders[qid] = choiceOrder(
      q.choices.map((c) => c.id),
      q.shuffleable,
      seen,
      rngFrom(seedOf(`${id}:${qid}`)),
    );
  }
  const session = startSession(
    id,
    {
      kind: plan.kind,
      ...(plan.kind === 'group' ? { groupId: plan.groupId } : {}),
      questionIds: plan.questionIds,
    },
    orders,
    now,
  );
  await saveSession(session);
  return session;
}
