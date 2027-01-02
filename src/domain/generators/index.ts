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
