/** 乱数は種から作る（Math.random() を呼ばない）。 */
export type Rng = () => number;

/** mulberry32。種が同じなら同じ列を返す。 */
export function rngFrom(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 文字列から種を作る（FNV-1a）。 */
export function seedOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/**
 * 選択肢の表示順。初めての回答は元の順。2回目以降は並べ替える（shuffleable の設問だけ）。
 * 選択肢 ID の並びを返すので、正解と理由は ID で対応したまま。
 */
export function choiceOrder(
  choiceIds: readonly string[],
  shuffleable: boolean,
  timesSeen: number,
  rng: Rng,
): string[] {
  if (!shuffleable || timesSeen === 0) return [...choiceIds];
  // 元の順と同じになったら、もう一度だけ引き直す
  const first = shuffled(choiceIds, rng);
  if (choiceIds.length > 1 && first.every((id, i) => id === choiceIds[i])) return shuffled(choiceIds, rng);
  return first;
}
