/**
 * バックアップと復元（PLAN.md §3-1）。
 * - 回答、ボス戦、下書き、レッスンの記録、報告、設定、途中のレッスンを1つの JSON に書き出す。問題は含めない
 * - 復元は追加だけ。端末の記録は消さない。同じ ID は端末側を残す
 *   ただし未終了の戦いは、終了済みの記録で上書きする（下書きは消す）
 */
import { z } from 'zod';
import { attemptSchema, battleSchema } from '../content/schema';
import type { BattleDraft } from '../domain/battle';
import { db, type AppDB } from './db';

export const BACKUP_APP = 'kakomon-quest';

const draftSchema = z.object({
  battleId: z.string().min(1),
  selected: z.record(z.string(), z.array(z.string())),
  marked: z.array(z.string()),
  index: z.number().int().nonnegative(),
  orders: z.record(z.string(), z.array(z.string())),
});
const logSchema = z.object({
  id: z.string().min(1),
  finishedAt: z.string().min(1),
  kind: z.enum(['group', 'review', 'circle', 'training', 'battle']),
  groupId: z.string().optional(),
});

export const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(1),
  exportedAt: z.string(),
  attempts: z.array(attemptSchema),
  battles: z.array(battleSchema),
  battleDrafts: z.array(draftSchema).default([]),
  lessonLog: z.array(logSchema).default([]),
  reports: z
    .array(z.object({ id: z.number().optional(), questionId: z.string(), reportedAt: z.string() }))
    .default([]),
  meta: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]),
  sessions: z.array(z.object({ id: z.literal('current'), session: z.unknown() })).default([]),
});
export type Backup = z.infer<typeof backupSchema>;

export async function exportBackup(now: Date, d: AppDB = db): Promise<Backup> {
  const [attempts, battles, battleDrafts, lessonLog, reports, meta, sessions] = await Promise.all([
    d.attempts.toArray(),
    d.battles.toArray(),
    d.battleDrafts.toArray(),
    d.lessonLog.toArray(),
    d.reports.toArray(),
    d.meta.toArray(),
    d.sessions.toArray(),
  ]);
  return {
    app: BACKUP_APP,
    version: 1,
    exportedAt: now.toISOString(),
    attempts,
    battles,
    battleDrafts,
    lessonLog,
    reports,
    meta,
    sessions,
  };
}

export interface RestoreResult {
  ok: boolean;
  added: { attempts: number; battles: number; lessonLog: number };
  errors: string[];
}

export async function restoreBackup(json: string, d: AppDB = db): Promise<RestoreResult> {
  const none = { attempts: 0, battles: 0, lessonLog: 0 };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, added: none, errors: ['JSON として読めません'] };
  }
  const r = backupSchema.safeParse(raw);
  if (!r.success) {
    return {
      ok: false,
      added: none,
      errors: r.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  const b = r.data;
  const added = { attempts: 0, battles: 0, lessonLog: 0 };
  await d.transaction(
    'rw',
    [d.attempts, d.battles, d.battleDrafts, d.lessonLog, d.reports, d.meta, d.sessions],
    async () => {
      const have = new Set(await d.attempts.toCollection().primaryKeys());
      const newAttempts = b.attempts.filter((a) => !have.has(a.id));
      await d.attempts.bulkAdd(newAttempts);
      added.attempts = newAttempts.length;

      for (const battle of b.battles) {
        const cur = await d.battles.get(battle.id);
        if (!cur) {
          await d.battles.add(battle);
          added.battles++;
        } else if (!cur.finishedAt && battle.finishedAt) {
          await d.battles.put(battle);
          await d.battleDrafts.delete(battle.id);
        }
      }
      for (const dr of b.battleDrafts) {
        const battle = await d.battles.get(dr.battleId);
        if (battle && !battle.finishedAt && !(await d.battleDrafts.get(dr.battleId))) {
          await d.battleDrafts.add(dr as BattleDraft);
        }
      }
      const logIds = new Set(await d.lessonLog.toCollection().primaryKeys());
      const newLog = b.lessonLog.filter((l) => !logIds.has(l.id));
      await d.lessonLog.bulkAdd(newLog);
      added.lessonLog = newLog.length;

      const reports = await d.reports.toArray();
      const seen = new Set(reports.map((x) => `${x.questionId}|${x.reportedAt}`));
      for (const rep of b.reports) {
        if (!seen.has(`${rep.questionId}|${rep.reportedAt}`)) {
          await d.reports.add({ questionId: rep.questionId, reportedAt: rep.reportedAt });
        }
      }
      for (const m of b.meta) if (!(await d.meta.get(m.key))) await d.meta.put(m);
    },
  );
  return { ok: true, added, errors: [] };
}
