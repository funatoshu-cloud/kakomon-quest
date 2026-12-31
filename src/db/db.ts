/**
 * 端末内の保存（IndexedDB / Dexie）。
 * - attempts は追記のみ（add だけを公開する）
 * - 問題の再読み込みでは questions / contexts だけを上書きし、履歴は消さない
 */
import Dexie, { type EntityTable } from 'dexie';
import type { Attempt, Question, QuestionContext, Reading } from '../content/schema';
import type { BattleDraft, BattleRecord } from '../domain/battle';
import type { LessonLogEntry } from '../domain/progress';
import type { LessonSession } from '../domain/session';

export interface Report {
  id?: number;
  questionId: string;
  reportedAt: string;
}

export interface Meta {
  key: string;
  value: unknown;
}

export interface StoredSession {
  id: 'current';
  session: LessonSession;
}

export class AppDB extends Dexie {
  questions!: EntityTable<Question, 'id'>;
  contexts!: EntityTable<QuestionContext, 'id'>;
  attempts!: EntityTable<Attempt, 'id'>;
  sessions!: EntityTable<StoredSession, 'id'>;
  reports!: EntityTable<Report, 'id'>;
  meta!: EntityTable<Meta, 'key'>;
  readings!: EntityTable<Reading, 'word'>;
  battles!: EntityTable<BattleRecord, 'id'>;
  battleDrafts!: EntityTable<BattleDraft, 'battleId'>;
  lessonLog!: EntityTable<LessonLogEntry, 'id'>;

  constructor(name = 'kakomon-quest') {
    super(name);
    this.version(1).stores({
      questions: 'id, category, pool, status',
      contexts: 'id',
      attempts: 'id, questionId, answeredAt, battleId',
      sessions: 'id',
      reports: '++id, questionId',
      meta: 'key',
    });
    // version 2（Phase 2.5）: 復習キーの索引を足す。既存の記録は書き換えない（upgrade なし）。
    // 旧記録の reviewKey は読むときに q:<questionId> で補う（src/domain/reviewKey.ts）。
    this.version(2).stores({
      questions: 'id, category, pool, status, reviewKey',
      attempts: 'id, questionId, answeredAt, battleId, reviewKey',
    });
    // 読み仮名（§6-9）。追加だけなので移行処理はいらない
    this.version(3).stores({ readings: 'word' });
    // ボス戦とレッスンの記録（Phase 3, §3-1）。追加だけなので移行処理はいらない
    this.version(4).stores({
      battles: 'id, targetId, finishedAt',
      battleDrafts: 'battleId',
      lessonLog: 'id, finishedAt',
    });
  }
}

export const db = new AppDB();
