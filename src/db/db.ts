/**
 * 端末内の保存（IndexedDB / Dexie）。
 * - attempts は追記のみ（add だけを公開する）
 * - 問題の再読み込みでは questions / contexts だけを上書きし、履歴は消さない
 */
import Dexie, { type EntityTable } from 'dexie';
import type { Attempt, Question, QuestionContext } from '../content/schema';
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
  }
}

export const db = new AppDB();
