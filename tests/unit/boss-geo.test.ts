import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { questionBankSchema } from '../../src/content/schema';

const read = <T>(p: string) =>
  JSON.parse(readFileSync(new URL(`../../content/original/${p}`, import.meta.url), 'utf8')) as T;

describe('地理総合の大ボス（content/original/geo-boss.json）', () => {
  const bank = questionBankSchema.parse(read('geo-boss.json'));
  const W = read<{ sites: { name: string; prefectures: string[] }[] }>('tables/whs-japan.json').sites;
  const P = read<{ parks: { name: string; prefectures: string[] }[] }>('tables/parks-japan.json').parks;
  const C = read<{ cities: { ja: string; countryJa: string }[] }>('tables/cities-major.json').cities;
  const practice = readFileSync(new URL('../../content/original/geo-first10.json', import.meta.url), 'utf8');

  it('30問。すべて地理総合の大ボス、解説は draft', () => {
    expect(bank.questions).toHaveLength(30);
    for (const q of bank.questions) {
      expect(q.pool).toBe('areaBoss');
      expect(q.bossTarget).toBe('geo');
      expect(['kokunai.geo', 'kaigai.geo']).toContain(q.category);
      expect(q.explanation.status).toBe('draft');
      expect(q.source.method).toBe('generator');
    }
    expect(new Set(bank.questions.map((q) => q.prompt)).size).toBe(30);
  });

  it('正解を照合表から計算し直すと、正しい選択肢はちょうど1つで、正解と一致する（別解がない）', () => {
    for (const q of bank.questions) {
      const texts = q.choices.map((c) => c.text);
      expect(new Set(texts).size, q.id).toBe(texts.length);
      let m: RegExpMatchArray | null;
      let ok: string[] = [];
      if ((m = q.prompt.match(/^世界遺産[「『](.+)[」』]がある/))) {
        const s = W.find((x) => x.name === m?.[1]);
        ok = texts.filter((t) => s?.prefectures.includes(t));
      } else if ((m = q.prompt.match(/^(.+国立公園)がある/))) {
        const p = P.find((x) => x.name === m?.[1]);
        ok = texts.filter((t) => p?.prefectures.includes(t));
      } else if ((m = q.prompt.match(/^(.+[都道府県])にある国立公園/))) {
        ok = texts.filter((t) => P.find((x) => x.name === t)?.prefectures.includes(m?.[1] as string));
      } else if ((m = q.prompt.match(/^(.+)がある国/))) {
        const cs = C.filter((x) => x.ja === m?.[1]);
        ok = texts.filter((t) => cs.some((c) => c.countryJa === t));
      }
      const answer = q.choices.find((c) => c.id === q.answer[0])?.text;
      expect(ok, q.id).toEqual([answer]);
    }
  });

  it('通常戦の自作問題（geo-first10）の問題文と重ならない', () => {
    for (const q of bank.questions) expect(practice.includes(q.prompt), q.id).toBe(false);
  });
});
