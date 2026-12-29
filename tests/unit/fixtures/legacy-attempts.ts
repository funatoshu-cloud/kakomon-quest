// 移行テスト用の架空の回答記録（旧形式: reviewKey などの追加項目なし）
import type { Attempt } from '../../../src/content/schema';
import { rngFrom } from '../../../src/domain/random';

export function legacyAttempts(): Attempt[] {
  const rng = rngFrom(20261230);
  const ids = [
    'r5-gyoho-q1',
    'r5-gyoho-q2',
    'r5-gyoho-q3',
    'sample-kokunai-geo-001',
    'sample-kaigai-geo-001',
  ];
  const out: Attempt[] = [];
  let t = Date.UTC(2026, 11, 29, 0, 0, 0);
  for (let i = 0; i < 120; i++) {
    t += Math.floor(rng() * 20) * 3_600_000 + 60_000;
    const id = ids[Math.floor(rng() * ids.length)]!;
    out.push({
      id: `legacy-${i}`,
      questionId: id,
      selected: ['a'],
      correct: rng() < 0.7,
      confident: rng() < 0.8,
      elapsedMs: 1000 + i,
      answeredAt: new Date(t).toISOString(),
      ...(i % 17 === 0 ? { battleId: 'b-old' } : {}),
    });
  }
  return out;
}
