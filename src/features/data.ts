/** 画面が使うデータの読み出しと、初回起動の準備。 */
import generatedJson from '../../content/original/generated.json';
import sampleJson from '../../content/sample/questions.json';
import type { AreaId } from '../config/areas';
import { questionBankSchema, type Question, type QuestionContext } from '../content/schema';
import { areaOfTarget } from '../domain/areaBoss';
import { generatedQuestions, isGenerated } from '../domain/generators';
import { db } from '../db/db';
import {
  loadFocus,
  type Focus,
  getMeta,
  importBank,
  practicePool,
  requestPersist,
  setMeta,
  toLessonQuestions,
} from '../db/repo';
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
  /** エリアごとの大ボスの問題（active と void） */
  areaBoss: Map<AreaId, string[]>;
  voidIds: Set<string>;
  /** 苦手リスト（PLAN §6-7） */
  focus: Focus;
}

export async function loadLibrary(): Promise<Library> {
  const [stored, contexts, readings, battles, focus] = await Promise.all([
    db.questions.toArray(),
    db.contexts.toArray(),
    db.readings.toArray(),
    db.battles.toArray(),
    loadFocus(),
  ]);
  // 生成問題は DB に保存せず、同梱の ID の一覧から毎回作り直す（決定23）
  const all = [...stored, ...generatedQuestions(generatedJson)];
  const beaten = new Set(battles.filter((b) => b.kind === 'midBoss' && b.won).map((b) => b.targetId));
  const beatenAreas = new Set(
    battles.filter((b) => b.kind === 'areaBoss' && b.won).map((b) => areaOfTarget(b.targetId) ?? ''),
  );
  const pool = practicePool(all, beaten, beatenAreas);
  const midBoss = new Map<string, string[]>();
  const areaBoss = new Map<AreaId, string[]>();
  for (const q of all) {
    if (q.status !== 'active' && q.status !== 'void') continue;
    if (q.pool === 'midBoss') midBoss.set(q.category, [...(midBoss.get(q.category) ?? []), q.id]);
    if (q.pool === 'areaBoss' && q.bossTarget)
      areaBoss.set(q.bossTarget, [...(areaBoss.get(q.bossTarget) ?? []), q.id]);
  }
  return {
    pool,
    lessonPool: toLessonQuestions(pool, focus),
    byId: new Map(all.map((q) => [q.id, q])),
    contexts: new Map(contexts.map((c) => [c.id, c])),
    hasPast: pool.some((q) => !q.id.startsWith('sample-') && !isGenerated(q)),
    dict: makeDictionary(readings),
    midBoss,
    areaBoss,
    voidIds: new Set(all.filter((q) => q.status === 'void').map((q) => q.id)),
    focus,
  };
}

export const LESSON_SIZES = [3, 5, 10] as const;
export type LessonSize = (typeof LESSON_SIZES)[number];
