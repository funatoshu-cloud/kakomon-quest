/**
 * 問題データと記録のスキーマ。PLAN.md §5。
 *
 * 決定事項（Phase 0）:
 * - explanation.perOption のキー
 *   - single / multi: choices の全 ID（過不足なし）
 *   - combination: statements の全 ID（過不足なし）。choices（組合せ）には理由を書かない
 * - status: 'void' は「全員正解」の設問。通常戦に出さず、ボス戦では回答に関係なく配点を加点する。
 */
import { z } from 'zod';
import { AREA_IDS, CATEGORY_IDS } from '../config/areas';

const idSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9][a-z0-9._-]*$/, 'ID は英小文字・数字・._- のみ');

export const formatSchema = z.enum(['single', 'multi', 'combination']);
export const categoryIdSchema = z.enum(CATEGORY_IDS);
export const poolSchema = z.enum(['practice', 'midBoss', 'areaBoss', 'finalBoss']);
export const questionStatusSchema = z.enum(['active', 'needs_review', 'outdated', 'void']);

export const mutationSchema = z.object({
  kind: z.enum(['number', 'deadline', 'actor', 'obligation', 'exception']),
  from: z.string().min(1),
  to: z.string().min(1),
});

const optionSchema = z.object({
  id: idSchema,
  text: z.string().min(1),
  /** 原文から変えた1か所（原文から作った問題の誤りの選択肢） */
  mutation: mutationSchema.optional(),
  /** 計算問題の典型的なミスの種類 */
  mistakeType: z.string().min(1).optional(),
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');

export const explanationSchema = z.object({
  keyPoint: z.string().min(1),
  perOption: z.record(z.string(), z.string().min(1)),
  steps: z.array(z.string().min(1)).optional(),
  /** 確認できない場合は「未確認」。推測で条文番号を書かない。 */
  reference: z.string().min(1),
  status: z.enum(['draft', 'verified']),
});

export const sourceSchema = z
  .object({
    kind: z.enum(['past', 'original']),
    exam: z.string().optional(),
    year: z.number().int().optional(),
    questionNo: z.number().int().positive().optional(),
    url: z.string().url().optional(),
    /** paper: 過去問 / fromText: 原文から作問 / generator: コードで生成 / manual: 手作り */
    method: z.enum(['paper', 'fromText', 'generator', 'manual']).optional(),
    retrievedAt: isoDate.optional(),
    checkedAt: isoDate.optional(),
    effectiveFrom: isoDate.optional(),
    citations: z.array(z.object({ clauseId: z.string().min(1), quote: z.string().min(1) })).optional(),
  })
  .superRefine((s, ctx) => {
    if (s.kind === 'past') {
      for (const key of ['exam', 'year', 'questionNo'] as const) {
        if (s[key] === undefined) {
          ctx.addIssue({ code: 'custom', path: [key], message: `過去問は source.${key} が必須` });
        }
      }
    }
  });

const duplicates = (ids: string[]): string[] => ids.filter((id, i) => ids.indexOf(id) !== i);

export const questionSchema = z
  .object({
    id: idSchema,
    format: formatSchema,
    category: categoryIdSchema,
    prompt: z.string().min(1),
    contextId: idSchema.optional(),
    statements: z.array(optionSchema).min(2).optional(),
    choices: z.array(optionSchema).min(2),
    answer: z.array(z.string()),
    points: z.number().positive(),
    explanation: explanationSchema,
    pool: poolSchema,
    source: sourceSchema,
    status: questionStatusSchema,
    lawBasisDate: isoDate.optional(),
    shuffleable: z.boolean(),
    /** 復習の単位。省略時は q:<id>（src/domain/reviewKey.ts） */
    reviewKey: z.string().min(1).optional(),
    /** 大ボス（pool: areaBoss）のエリア。カテゴリだけでは決まらない（国内実務の大ボスにも地理がある） */
    bossTarget: z.enum(AREA_IDS).optional(),
  })
  .superRefine((q, ctx) => {
    const choiceIds = q.choices.map((c) => c.id);
    const statementIds = q.statements?.map((s) => s.id) ?? [];

    for (const d of new Set(duplicates(choiceIds))) {
      ctx.addIssue({ code: 'custom', path: ['choices'], message: `選択肢 ID が重複: ${d}` });
    }
    for (const d of new Set(duplicates(statementIds))) {
      ctx.addIssue({ code: 'custom', path: ['statements'], message: `記述 ID が重複: ${d}` });
    }
    for (const d of new Set(duplicates(q.answer))) {
      ctx.addIssue({ code: 'custom', path: ['answer'], message: `正解 ID が重複: ${d}` });
    }
    for (const a of q.answer) {
      if (!choiceIds.includes(a)) {
        ctx.addIssue({ code: 'custom', path: ['answer'], message: `正解 ${a} が choices にない` });
      }
    }

    if (q.format === 'multi') {
      if (q.answer.length < 1) {
        ctx.addIssue({ code: 'custom', path: ['answer'], message: 'multi の正解は1件以上' });
      }
    } else if (q.answer.length !== 1) {
      ctx.addIssue({ code: 'custom', path: ['answer'], message: `${q.format} の正解はちょうど1件` });
    }

    if ((q.pool === 'areaBoss') !== !!q.bossTarget) {
      ctx.addIssue({
        code: 'custom',
        path: ['bossTarget'],
        message: 'bossTarget は pool: areaBoss のときだけ、必ず付ける',
      });
    }

    if (q.format === 'combination') {
      if (!q.statements) {
        ctx.addIssue({ code: 'custom', path: ['statements'], message: 'combination は statements が必須' });
      }
      if (q.shuffleable) {
        ctx.addIssue({ code: 'custom', path: ['shuffleable'], message: 'combination は shuffleable: false' });
      }
    } else if (q.statements) {
      ctx.addIssue({ code: 'custom', path: ['statements'], message: 'statements は combination だけ' });
    }

    const expected = q.format === 'combination' ? statementIds : choiceIds;
    const actual = Object.keys(q.explanation.perOption);
    for (const id of expected) {
      if (!actual.includes(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['explanation', 'perOption', id],
          message: `理由が欠けている: ${id}`,
        });
      }
    }
    for (const id of actual) {
      if (!expected.includes(id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['explanation', 'perOption', id],
          message: `対応する${q.format === 'combination' ? '記述' : '選択肢'}がない: ${id}`,
        });
      }
    }
  });

export const contextSchema = z.object({
  id: idSchema,
  title: z.string().min(1),
  /** 表や英文。Phase 0 ではプレーンテキスト／Markdown 表として扱う。 */
  body: z.string().min(1),
});

/** 漢字の語の読み（§6-9）。draft は本人が未確認。 */
export const readingSchema = z.object({
  word: z.string().regex(/\p{Script=Han}/u, '漢字を含まない語'),
  kana: z.string().regex(/^[\u3041-\u309f\u30fc]+$/, '読みはひらがなだけ'),
  draft: z.boolean(),
});

export const questionBankSchema = z
  .object({
    version: z.literal(1),
    contexts: z.array(contextSchema).default([]),
    questions: z.array(questionSchema),
    readings: z.array(readingSchema).default([]),
    /**
     * 苦手リスト（PLAN §6-7）。私的な問題集だけが持つ。keys は `*` の名称の復習キー（先に出し、間隔を短くする）、
     * next はそれ以外の苦手リストの名称の復習キー（基本リストより先に出す）。
     * 読み込むと DB の meta に id ごとに保存し、同じ id を読み込み直すと置き換える。
     */
    focus: z
      .object({
        id: z.string().min(1),
        keys: z.array(z.string().min(1)),
        next: z.array(z.string().min(1)).default([]),
      })
      .optional(),
  })
  .superRefine((bank, ctx) => {
    const ids = bank.questions.map((q) => q.id);
    for (const d of new Set(duplicates(ids))) {
      ctx.addIssue({ code: 'custom', path: ['questions'], message: `問題 ID が重複: ${d}` });
    }
    for (const d of new Set(duplicates(bank.readings.map((r) => r.word)))) {
      ctx.addIssue({ code: 'custom', path: ['readings'], message: `読みの語が重複: ${d}` });
    }
    const contextIds = bank.contexts.map((c) => c.id);
    for (const d of new Set(duplicates(contextIds))) {
      ctx.addIssue({ code: 'custom', path: ['contexts'], message: `資料 ID が重複: ${d}` });
    }
    bank.questions.forEach((q, i) => {
      if (q.contextId && !contextIds.includes(q.contextId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['questions', i, 'contextId'],
          message: `資料 ${q.contextId} がない`,
        });
      }
    });
  });

const isoDateTime = z.string().datetime({ offset: false });

/** 追記のみ。 */
export const attemptSchema = z.object({
  id: z.string().min(1),
  questionId: idSchema,
  selected: z.array(z.string()),
  correct: z.boolean(),
  confident: z.boolean(),
  elapsedMs: z.number().int().nonnegative(),
  answeredAt: isoDateTime,
  battleId: z.string().optional(),
  /** 以下は Phase 2.5 で追加。旧記録にはない（読むときに補う） */
  reviewKey: z.string().min(1).optional(),
  sourceKind: z.enum(['past', 'original']).optional(),
  generator: z
    .object({
      id: z.string().min(1),
      version: z.number().int().positive(),
      seed: z.number().int().nonnegative(),
    })
    .optional(),
  mistakeType: z.string().min(1).optional(),
});

export const battleSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['midBoss', 'areaBoss', 'finalBoss']),
  targetId: z.string().min(1),
  questionIds: z.array(idSchema).min(1),
  startedAt: isoDateTime,
  deadlineAt: isoDateTime,
  finishedAt: isoDateTime.optional(),
  scoreBySubject: z.record(
    z.string(),
    z.object({ got: z.number().nonnegative(), max: z.number().positive() }),
  ),
  won: z.boolean().optional(),
  isRematch: z.boolean(),
  /** 期限を過ぎて自動で提出した（Phase 3 で追加） */
  timedOut: z.boolean().optional(),
});

export type Format = z.infer<typeof formatSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Explanation = z.infer<typeof explanationSchema>;
export type QuestionContext = z.infer<typeof contextSchema>;
export type QuestionBank = z.infer<typeof questionBankSchema>;
export type Reading = z.infer<typeof readingSchema>;
export type Attempt = z.infer<typeof attemptSchema>;
export type Battle = z.infer<typeof battleSchema>;
