/** 生成問題の ID から問題を作り直す（決定23）。生成問題は DB に保存しない */
import type { Question } from '../../content/schema';
import { parseGeneratedId } from '../reviewKey';
import { jrQuestion, JR_RULES, JR_VERSION, type JrRule } from './jr';

export function regenerate(id: string): Question | null {
  const g = parseGeneratedId(id);
  if (!g) return null;
  if (g.id.startsWith('jr-')) {
    const rule = g.id.slice(3) as JrRule;
    if (!JR_RULES.includes(rule) || g.version !== JR_VERSION) return null;
    return jrQuestion(rule, g.seed);
  }
  return null;
}

export interface GeneratedManifest {
  banks: Record<string, { id: string; checkedAt?: string }[]>;
}

/** 生成問題か（ID の形で決める） */
export const isGenerated = (q: Pick<Question, 'id'>) => q.id.startsWith('gen.');

/**
 * 一覧の ID から問題を作り直す。本人が確認した日のある問題だけを出題する（active）。
 * 作り直せない ID（生成器の版が変わったなど）は飛ばす。
 */
export function generatedQuestions(manifest: GeneratedManifest): Question[] {
  const out: Question[] = [];
  for (const list of Object.values(manifest.banks))
    for (const { id, checkedAt } of list) {
      if (!checkedAt) continue;
      const q = regenerate(id);
      if (!q) continue;
      out.push({ ...q, status: 'active', source: { ...q.source, checkedAt } });
    }
  return out;
}
