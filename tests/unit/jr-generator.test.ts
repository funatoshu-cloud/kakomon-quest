import { describe, expect, it } from 'vitest';
import { questionSchema } from '../../src/content/schema';
import {
  addDays,
  bandOf,
  childFare,
  fictionalBands,
  jrQuestion,
  JR_RULES,
  studentFare,
  validityDays,
  reservedExpress,
  freeExpress,
  greenCarExpress,
  childExpress,
  greenFare,
  GREEN_BANDS,
} from '../../src/domain/generators/jr';
import { parseGeneratedId } from '../../src/domain/reviewKey';

describe('JR の規則（JR東海「きっぷのルール」の記述と例）', () => {
  it('有効期間: 100kmまで1日、200kmまで2日、以降200kmごとに1日', () => {
    expect(validityDays(100)).toBe(1);
    expect(validityDays(150)).toBe(2);
    expect(validityDays(200)).toBe(2);
    expect(validityDays(201)).toBe(3);
    expect(validityDays(400)).toBe(3);
    expect(validityDays(600)).toBe(4);
    expect(validityDays(800)).toBe(5);
    expect(validityDays(1000)).toBe(6);
    expect(validityDays(1001)).toBe(7);
    expect(validityDays(1200)).toBe(7);
  });

  it('有効期間の例: 3月20日から4日間有効なら3月23日まで（初日を含む）', () => {
    expect(addDays(3, 20, 4 - 1)).toBe('3月23日');
    expect(addDays(4, 29, 3)).toBe('5月2日');
    expect(addDays(12, 30, 3)).toBe('1月2日');
  });

  it('こども: 半額で5円のは数は切り捨て', () => {
    expect(childFare(3410)).toBe(1700);
    expect(childFare(3420)).toBe(1710);
  });

  it('学生割引: 100kmを超えると2割引、10円未満切り捨て。ちょうど100kmは対象外', () => {
    expect(studentFare(5720, 150)).toBe(4570);
    expect(studentFare(5720, 100)).toBeNull();
    expect(studentFare(5720, 100.1)).toBe(4570);
  });

  it('キロの端数は切り上げて運賃表を見る（例: 636.6km は 637km）', () => {
    expect(bandOf(636.6)).toEqual(bandOf(637));
    expect(bandOf(636.6).from).toBe(601);
  });

  it('架空の運賃表は帯が連続し、額はキロとともに増える', () => {
    const bands = fictionalBands();
    bands.forEach((b, i) => {
      if (i > 0) {
        expect(b.from).toBe((bands[i - 1]?.to ?? 0) + 1);
        expect(b.fare).toBeGreaterThan(bands[i - 1]?.fare ?? 0);
      }
      expect(b.fare % 10).toBe(0);
    });
  });
});

describe('新幹線の特急料金とグリーン料金（rule28〜31、rule41、rule06）', () => {
  it('シーズン別: 最繁忙期+400円、繁忙期+200円、閑散期−200円', () => {
    expect(reservedExpress(5000, '通常期')).toBe(5000);
    expect(reservedExpress(5000, '最繁忙期')).toBe(5400);
    expect(reservedExpress(5000, '繁忙期')).toBe(5200);
    expect(reservedExpress(5000, '閑散期')).toBe(4800);
  });
  it('自由席は乗車日にかかわらず通常期の指定席から530円引き', () => {
    expect(freeExpress(5000)).toBe(4470);
  });
  it('グリーン車の特急料金は乗車日の指定席特急料金から530円引き', () => {
    expect(greenCarExpress(5000, '最繁忙期')).toBe(4870);
    expect(greenCarExpress(5000, '閑散期')).toBe(4270);
  });
  it('こどもの特急料金は半額で5円のは数は切り捨て', () => {
    expect(childExpress(4470)).toBe(2230);
    expect(childExpress(4460)).toBe(2230);
  });
  it('グリーン料金は営業キロの帯（端数は切り上げ）、帯は実際の表と同じ区切り', () => {
    expect(GREEN_BANDS.map((b) => b.to)).toEqual([100, 200, 400, 600, 800, Infinity]);
    expect(greenFare(100)).toBe(GREEN_BANDS[0]!.fare);
    expect(greenFare(100.1)).toBe(GREEN_BANDS[1]!.fare);
    expect(greenFare(801)).toBe(GREEN_BANDS[5]!.fare);
  });
});

describe('JR の生成器', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);

  it.each(JR_RULES)('%s: どの種でも検査に通る問題になり、同じ種なら同じ問題', (rule) => {
    for (const seed of seeds) {
      const q = jrQuestion(rule, seed);
      expect(() => questionSchema.parse(q)).not.toThrow();
      expect(q.choices).toHaveLength(4);
      expect(new Set(q.choices.map((c) => c.text)).size).toBe(4);
      expect(q.answer).toHaveLength(1);
      expect(parseGeneratedId(q.id)).toEqual({ id: `jr-${rule}`, version: 1, seed });
      expect(jrQuestion(rule, seed)).toEqual(q);
    }
  });

  it('fare: 正解の額は通算したキロの帯の額で、運賃表の抜粋に載っている', () => {
    for (const seed of seeds) {
      const q = jrQuestion('fare', seed);
      const [a, b] = [...q.prompt.matchAll(/営業キロ ([\d.]+)km/g)].map((m) => Number(m[1]));
      const right = bandOf(Math.round(((a ?? 0) + (b ?? 0)) * 10) / 10);
      const answer = q.choices.find((c) => c.id === q.answer[0])?.text;
      expect(answer).toBe(`${right.fare.toLocaleString('ja-JP')}円`);
      expect(q.prompt).toContain('架空');
      expect(q.prompt).toContain(`${right.from}〜${right.to}km`);
    }
  });
});
