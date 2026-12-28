/** 採点。multi は完全一致で正解。 */
export interface Grade {
  correct: boolean;
  /** 選ぶべきだったのに選ばなかった選択肢 */
  missed: string[];
  /** 選ぶべきでないのに選んだ選択肢 */
  extra: string[];
}

export function grade(answer: readonly string[], selected: readonly string[]): Grade {
  const a = new Set(answer);
  const s = new Set(selected);
  const missed = [...a].filter((id) => !s.has(id));
  const extra = [...s].filter((id) => !a.has(id));
  return { correct: missed.length === 0 && extra.length === 0, missed, extra };
}
