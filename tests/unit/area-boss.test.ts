// 大ボスと報酬（Phase 4）。データはすべてテスト用の架空のもの。
import { describe, expect, it } from 'vitest';
import { areaBossMinutes, areaOfTarget, areaTargetId, buildAreaBosses } from '../../src/domain/areaBoss';
import type { BattleRecord } from '../../src/domain/battle';
import type { MapGroup } from '../../src/domain/map';
import type { BossStatus } from '../../src/domain/progress';
import { milestonesOf, titlesOf, xpOf } from '../../src/domain/rewards';
import { practicePool } from '../../src/db/repo';
import { questionSchema, type Question } from '../../src/content/schema';

const EXAM = '2027-10-24';

const battle = (over: Partial<BattleRecord>): BattleRecord => ({
  id: 'b1',
  kind: 'midBoss',
  targetId: 'kokunai.geo',
  questionIds: ['x'],
  startedAt: '2027-02-01T01:00:00.000Z',
  deadlineAt: '2027-02-01T01:15:00.000Z',
  finishedAt: '2027-02-01T01:10:00.000Z',
  scoreBySubject: { 'kokunai.geo': { got: 20, max: 20 } },
  won: true,
  isRematch: false,
  ...over,
});

const group = (groupId: MapGroup['groupId'], areaId: MapGroup['areaId'], status: BossStatus): MapGroup => ({
  groupId,
  areaId,
  circles: [],
  boss: { questionCount: 10, unlocked: true, toUnlock: 0, status },
});

describe('大ボスの時間と解放', () => {
  it('本番の時間を配点で按分する（1点0.4分）。地理総合は45分', () => {
    expect(areaBossMinutes('gyoho', 100)).toBe(40);
    expect(areaBossMinutes('kaigai', 200)).toBe(80);
    expect(areaBossMinutes('kokunai', 86)).toBe(35); // 34.4 分 → 切り上げ
    expect(areaBossMinutes('geo', 60)).toBe(45);
  });

  it('対象の ID は中ボスのグループ ID と重ならない', () => {
    expect(areaTargetId('geo')).toBe('area:geo');
    expect(areaOfTarget('area:kaigai')).toBe('kaigai');
    expect(areaOfTarget('kokunai.geo')).toBeNull();
  });

  it('エリアの中ボスを全て撃破すると解放される', () => {
    const won = { kind: 'won', battle: battle({}) } as const;
    const none = { kind: 'none' } as const;
    const input = {
      areaBoss: new Map([['geo' as const, ['g1', 'g2']]]),
      pointsOf: () => 2,
      battles: [],
      attempts: [],
      today: '2027-02-02',
      voidIds: new Set<string>(),
    };
    const half = buildAreaBosses({
      ...input,
      map: [group('kokunai.geo', 'geo', won), group('kaigai.geo', 'geo', none)],
    });
    const geo = half.find((b) => b.areaId === 'geo');
    expect(geo).toMatchObject({ unlocked: false, midBossesLeft: 1, points: 4, minutes: 45 });
    const all = buildAreaBosses({
      ...input,
      map: [group('kokunai.geo', 'geo', won), group('kaigai.geo', 'geo', won)],
    });
    expect(all.find((b) => b.areaId === 'geo')?.unlocked).toBe(true);
    // 中ボスのないエリアは解放されない
    expect(all.find((b) => b.areaId === 'gyoho')?.unlocked).toBe(false);
  });

  it('大ボスの状態は area:<エリア> の戦いで決まる', () => {
    const lost = battle({ id: 'a1', kind: 'areaBoss', targetId: 'area:geo', won: false });
    const r = buildAreaBosses({
      map: [],
      areaBoss: new Map([['geo' as const, ['x']]]),
      pointsOf: () => 2,
      battles: [lost],
      attempts: [],
      today: '2027-02-02',
      voidIds: new Set(),
    });
    expect(r.find((b) => b.areaId === 'geo')?.status.kind).toBe('lost');
  });
});

describe('bossTarget と通常戦', () => {
  const base = {
    id: 'sample-boss-x',
    format: 'single',
    category: 'kokunai.geo',
    prompt: '架空の設問',
    choices: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
    answer: ['a'],
    points: 2,
    explanation: {
      keyPoint: '架空',
      perOption: { a: '正しい。', b: '誤り。' },
      reference: '架空',
      status: 'draft',
    },
    source: { kind: 'original', note: 'テスト' },
    status: 'active',
    shuffleable: true,
  };
  it('pool: areaBoss には bossTarget が必須。ほかの pool には付けない', () => {
    expect(questionSchema.safeParse({ ...base, pool: 'areaBoss' }).success).toBe(false);
    expect(questionSchema.safeParse({ ...base, pool: 'areaBoss', bossTarget: 'geo' }).success).toBe(true);
    expect(questionSchema.safeParse({ ...base, pool: 'practice', bossTarget: 'geo' }).success).toBe(false);
  });
  it('撃破した大ボスの問題だけが通常戦に加わる', () => {
    const q = (id: string, bossTarget: 'geo' | 'kokunai') =>
      ({ ...base, id, pool: 'areaBoss', bossTarget }) as unknown as Question;
    const qs = [q('sample-1', 'geo'), q('sample-2', 'kokunai')];
    expect(practicePool(qs).map((x) => x.id)).toEqual([]);
    expect(practicePool(qs, new Set(), new Set(['geo'])).map((x) => x.id)).toEqual(['sample-1']);
  });
});

describe('経験値', () => {
  const at = (day: string, questionId: string, correct: boolean, extra = {}) => ({
    questionId,
    correct,
    confident: true,
    answeredAt: `${day}T03:00:00.000Z`, // 日本時間 12時
    ...extra,
  });
  it('初めての正解と、期限が来た復習の正解だけに付く', () => {
    const xp = xpOf(
      [
        at('2027-02-01', 'q1', false), // 不正解: 0
        at('2027-02-01', 'q1', true), // 初めての正解: 10
        at('2027-02-01', 'q1', true), // 同じ日の周回: 0
        at('2027-02-02', 'q1', true), // 1日後の期限: 10
        at('2027-02-03', 'q1', true), // 期限前（3日後が期限）: 0
        at('2027-02-02', 'q2', true, { battleId: 'b' }), // ボス戦: 0
      ],
      EXAM,
      '2027-02-02',
    );
    expect(xp).toEqual({ total: 20, today: 10, level: 1, toNext: 80 });
  });
  it('100 ごとにレベルが上がる', () => {
    const attempts = Array.from({ length: 10 }, (_, i) => at('2027-02-01', `q${i}`, true));
    expect(xpOf(attempts, EXAM, '2027-02-01')).toMatchObject({ total: 100, level: 2, toNext: 100 });
  });
});

describe('称号とマイルストーン', () => {
  const area = (id: string, got: number, won: boolean, day: string) =>
    battle({
      id,
      kind: 'areaBoss',
      targetId: 'area:geo',
      won,
      finishedAt: `${day}T03:00:00.000Z`,
      scoreBySubject: { 'kokunai.geo': { got, max: 60 } },
    });
  it('撃破したボスに称号。大ボスは9割以上で金。負けは数えない', () => {
    const t = titlesOf([
      battle({}),
      area('a1', 30, false, '2027-03-01'),
      area('a2', 48, true, '2027-03-05'),
      area('a3', 54, true, '2027-03-10'),
    ]);
    expect(t.map((x) => [x.name, x.gold, x.wonAt.slice(0, 10)])).toEqual([
      ['中ボス 国内地理', false, '2027-02-01'],
      ['大ボス 地理総合', true, '2027-03-05'],
    ]);
  });
  it('中ボスは満点でも金にならない', () => {
    expect(titlesOf([battle({})])[0]?.gold).toBe(false);
  });
  it('大ボスの撃破でマイルストーンを達成。期限を過ぎたら印を付ける', () => {
    const m = milestonesOf([area('a2', 48, true, '2027-03-05')], '2027-05-01');
    expect(m.find((x) => x.areaId === 'geo')).toMatchObject({ done: true, overdue: false });
    expect(m.find((x) => x.areaId === 'gyoho')).toMatchObject({ done: false, overdue: true });
    expect(m.find((x) => x.areaId === 'yakkan')).toMatchObject({ done: false, overdue: false });
  });
});
