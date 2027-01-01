import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { questionBankSchema } from '../../src/content/schema';
import type { Place } from '../../scripts/original/kanko';
import { matchWeak, parseWeak } from '../../scripts/original/kanko-questions';

// 観光資源の地理（PLAN §6-7）
const read = <T>(p: string) =>
  JSON.parse(readFileSync(new URL(`../../content/original/${p}`, import.meta.url), 'utf8')) as T;

const BANKS: [string, number][] = [
  ['kanko-first10', 10],
  ['kanko-batch2', 30],
  ['kanko-batch3', 30],
];

describe.each(BANKS)('観光資源の問題集 %s', (name, size) => {
  const bank = questionBankSchema.parse(read(`${name}.json`));
  const places = read<{ places: Place[] }>('tables/kanko-base.json').places;
  const byName = new Map(places.map((p) => [p.ja, p]));
  const boss = questionBankSchema.parse(read('geo-boss.json'));

  it('問題数。通常戦、自作、解説は draft、本人の確認前は needs_review', () => {
    expect(bank.questions).toHaveLength(size);
    const checked = read<Record<string, string>>('checked.json');
    for (const q of bank.questions) {
      expect(q.id.startsWith('geo-kanko-')).toBe(true);
      expect(q.pool).toBe('practice');
      expect(q.source.kind).toBe('original');
      expect(q.explanation.status).toBe('draft');
      expect(q.status).toBe(checked[q.id] ? 'active' : 'needs_review');
    }
  });

  it('正解を基本リストから計算し直すと、正しい選択肢はちょうど1つで、正解と一致する（別解がない）', () => {
    for (const q of bank.questions) {
      const texts = q.choices.map((c) => c.text);
      expect(new Set(texts).size, q.id).toBe(texts.length);
      let m: RegExpMatchArray | null;
      let ok: string[];
      if ((m = q.prompt.match(/^「(.+)」がある都道府県/)))
        ok = texts.filter((t) => byName.get(m?.[1] as string)?.prefectures?.includes(t));
      else if ((m = q.prompt.match(/^世界遺産「(.+)」がある国/)))
        ok = texts.filter((t) => byName.get(m?.[1] as string)?.countryJa === t);
      else if ((m = q.prompt.match(/^次のうち、(.+)にあるもの/)))
        ok = texts.filter((t) => byName.get(t)?.prefectures?.includes(m?.[1] as string));
      else if ((m = q.prompt.match(/^次の世界遺産のうち、(.+)にあるもの/)))
        ok = texts.filter((t) => byName.get(t)?.countryJa === m?.[1]);
      else throw new Error(`形式がわからない: ${q.id}`);
      expect(ok, q.id).toHaveLength(1);
      expect(
        q.choices.filter((c) => q.answer.includes(c.id)).map((c) => c.text),
        q.id,
      ).toEqual(ok);
    }
  });

  it('大ボスと同じ問題を作らない（問題文が違い、名所→県・国の名所は大ボスの主題でない）', () => {
    const bossPrompts = new Set(boss.questions.map((q) => q.prompt));
    const bossSubjects = new Set(
      boss.questions.flatMap((q) => [...q.prompt.matchAll(/[「『](.+?)[」』]/g)].map((x) => x[1])),
    );
    for (const q of bank.questions) {
      expect(bossPrompts.has(q.prompt), q.id).toBe(false);
      const subject = /^(?:世界遺産)?「(.+?)」がある/.exec(q.prompt)?.[1];
      if (subject) expect(bossSubjects.has(subject), q.id).toBe(false);
    }
  });
});

describe('観光資源の問題集どうし', () => {
  it('同じ名所を2度主題にしない', () => {
    const subjects = BANKS.flatMap(([name]) =>
      questionBankSchema
        .parse(read(`${name}.json`))
        .questions.map((q) => /^geo-kanko-(q\d+)-/.exec(q.id)?.[1]),
    );
    expect(subjects.every(Boolean)).toBe(true);
    expect(new Set(subjects).size).toBe(subjects.length);
  });
});

describe('苦手リスト', () => {
  const P = (ja: string, where: Partial<Place>): Place => ({
    id: ja,
    ja,
    area: where.countryJa ? 'world' : 'jp',
    kinds: ['テスト'],
    links: 1,
    sources: ['https://example.com'],
    ...where,
  });
  const places = [
    P('甲寺', { prefectures: ['奈良県'] }),
    P('乙山', { prefectures: ['奈良県'] }),
    P('乙山展望台', { prefectures: ['奈良県'] }),
    P('丙湖', { countryJa: 'イタリア', country: 'IT' }),
  ];

  it('見出しの下に1行1名称。`*` は間違えた名称', () => {
    expect(parseWeak('# 奈良県\n*甲寺\n乙山\n\n# イタリア\n丙湖\n')).toEqual([
      { heading: '奈良県', name: '甲寺', star: true },
      { heading: '奈良県', name: '乙山', star: false },
      { heading: 'イタリア', name: '丙湖', star: false },
    ]);
    expect(() => parseWeak('甲寺')).toThrow();
  });

  it('見出しの中で照合する。完全一致を優先し、なければ部分一致。0件と2件以上は本人に聞く', () => {
    const m = matchWeak(
      parseWeak('# 奈良県\n*甲寺\n乙山\n展望\n丁川\n# イタリア\n丙湖\n# 奈良\n甲寺'),
      places,
    );
    expect(m.matched.map((x) => x.place.ja)).toEqual(['甲寺', '乙山', '乙山展望台', '丙湖']);
    expect(m.missing.map((x) => x.name)).toEqual(['丁川', '甲寺']);
    expect(m.ambiguous).toEqual([]);
    expect(m.badHeading).toEqual(['奈良']);
    const amb = matchWeak(parseWeak('# 奈良県\n山'), places);
    expect(amb.ambiguous.map((x) => x.name)).toEqual(['山']);
  });
});
