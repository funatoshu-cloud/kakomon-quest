/** 画面が使うデータの読み出しと、初回起動の準備。 */
import sampleJson from '../../content/sample/questions.json';
import { questionBankSchema, type Question, type QuestionContext } from '../content/schema';
import { db } from '../db/db';
import { getMeta, importBank, practicePool, requestPersist, setMeta, toLessonQuestions } from '../db/repo';
import { makeDictionary, type Dictionary } from '../domain/furigana';
import type { LessonQuestion } from '../domain/lesson';

const SAMPLE_KEY = 'sampleImported';

/** 初回だけ同梱のサンプルを入れる。保存の永続化も頼む。 */
export async function bootstrap(): Promise<void> {
  if (!(await getMeta(SAMPLE_KEY, false))) {
    const bank = questionBankSchema.parse(sampleJson);
    await importBank(bank);
    await setMeta(SAMPLE_KEY, true);
  }
  void requestPersist();
}

export interface Library {
  pool: Question[];
  lessonPool: LessonQuestion[];
  byId: Map<string, Question>;
  contexts: Map<string, QuestionContext>;
  hasPast: boolean;
  /** 読み仮名（§6-9） */
  dict: Dictionary;
  /** グループごとの中ボスの問題（active と void） */
  midBoss: Map<string, string[]>;
  voidIds: Set<string>;
}

export async function loadLibrary(): Promise<Library> {
  const [all, contexts, readings, battles] = await Promise.all([
    db.questions.toArray(),
    db.contexts.toArray(),
    db.readings.toArray(),
    db.battles.toArray(),
  ]);
  const beaten = new Set(battles.filter((b) => b.kind === 'midBoss' && b.won).map((b) => b.targetId));
  const pool = practicePool(all, beaten);
  const midBoss = new Map<string, string[]>();
  for (const q of all) {
    if (q.pool !== 'midBoss' || (q.status !== 'active' && q.status !== 'void')) continue;
    midBoss.set(q.category, [...(midBoss.get(q.category) ?? []), q.id]);
  }
  return {
    pool,
    lessonPool: toLessonQuestions(pool),
    byId: new Map(all.map((q) => [q.id, q])),
    contexts: new Map(contexts.map((c) => [c.id, c])),
    hasPast: pool.some((q) => !q.id.startsWith('sample-')),
    dict: makeDictionary(readings),
    midBoss,
    voidIds: new Set(all.filter((q) => q.status === 'void').map((q) => q.id)),
  };
}

export const LESSON_SIZES = [3, 5, 10] as const;
export type LessonSize = (typeof LESSON_SIZES)[number];
