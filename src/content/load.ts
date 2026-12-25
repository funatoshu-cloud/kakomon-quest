import { questionBankSchema, type QuestionBank } from './schema';

export type LoadResult = { ok: true; bank: QuestionBank } | { ok: false; errors: string[] };

/** JSON 文字列を検証して問題集にする。不正なら何も採用しない。 */
export function parseQuestionBank(json: string): LoadResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    return { ok: false, errors: [`JSON として読めません: ${(e as Error).message}`] };
  }
  const result = questionBankSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    };
  }
  return { ok: true, bank: result.data };
}
