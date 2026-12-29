/**
 * 復習キー（PLAN.md §8）。同じキーの問題は1つの復習状態を共有する。
 * - 過去問・手作りの問題: q:<問題ID>（省略時の既定）
 * - 原文から作った問題: 条項 ID
 * - 生成問題: 生成器と規則の ID
 * 旧形式の Attempt（reviewKey なし）も同じ規則で補う。記録は書き換えない。
 */
export const defaultReviewKey = (questionId: string) => `q:${questionId}`;

export function reviewKeyOf(
  attempt: { questionId: string; reviewKey?: string | undefined },
  question?: { reviewKey?: string | undefined },
): string {
  return attempt.reviewKey ?? question?.reviewKey ?? defaultReviewKey(attempt.questionId);
}

export const questionReviewKey = (q: { id: string; reviewKey?: string | undefined }) =>
  q.reviewKey ?? defaultReviewKey(q.id);

/** 生成問題の ID: gen.<生成器ID>.v<版>.<種> */
const GEN_ID = /^gen\.([a-z0-9-]+)\.v(\d+)\.(\d+)$/;

export function generatedId(generatorId: string, version: number, seed: number): string {
  const id = `gen.${generatorId}.v${version}.${seed}`;
  if (!GEN_ID.test(id)) throw new Error(`生成問題の ID にできない値: ${id}`);
  return id;
}

export function parseGeneratedId(id: string): { id: string; version: number; seed: number } | null {
  const m = GEN_ID.exec(id);
  return m ? { id: m[1] as string, version: Number(m[2]), seed: Number(m[3]) } : null;
}
