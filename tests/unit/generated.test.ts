import { describe, expect, it } from 'vitest';
import manifest from '../../content/original/generated.json';
import { questionSchema } from '../../src/content/schema';
import { practicePool } from '../../src/db/repo';
import { generatedQuestions, isGenerated, regenerate } from '../../src/domain/generators';

describe('生成問題の組み込み（決定23）', () => {
  it('確認日のある ID だけを active で作り直す', () => {
    const qs = generatedQuestions(manifest);
    const checked = Object.values(manifest.banks)
      .flat()
      .filter((x) => 'checkedAt' in x && x.checkedAt);
    expect(qs).toHaveLength(checked.length);
    for (const q of qs) {
      expect(questionSchema.safeParse(q).success).toBe(true);
      expect(q.status).toBe('active');
      expect(q.source.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(isGenerated(q)).toBe(true);
    }
  });
  it('確認日のない ID は出さない', () => {
    const qs = generatedQuestions({ banks: { x: [{ id: 'gen.jr-child.v1.5' }] } });
    expect(qs).toEqual([]);
  });
  it('作り直せない ID（知らない生成器や版）は null', () => {
    expect(regenerate('gen.jr-child.v9.5')).toBeNull();
    expect(regenerate('gen.nope.v1.5')).toBeNull();
    expect(regenerate('geo-whs-shiretoko')).toBeNull();
  });
  it('生成問題だけでは、サンプルを通常戦から外さない', () => {
    const gen = generatedQuestions({ banks: { x: [{ id: 'gen.jr-child.v1.5', checkedAt: '2027-01-02' }] } });
    const sample = { ...gen[0]!, id: 'sample-x' };
    expect(practicePool([sample, ...gen]).map((q) => q.id)).toEqual(['sample-x', 'gen.jr-child.v1.5']);
  });
});
