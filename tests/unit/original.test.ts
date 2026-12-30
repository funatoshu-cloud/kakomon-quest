// 公開データから作った自作問題のテスト。
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { finish, type Draft } from '../../scripts/original/questions';
import { checkOriginal } from '../../scripts/validate-original';

const draft = (ok: boolean[]): Draft => ({
  id: 'geo-test-pref',
  category: 'kokunai.geo',
  prompt: '架空の名所がある県はどれか。',
  choices: ok.map((o, i) => ({ id: `c${i}`, text: `選択肢${i}`, ok: o, why: `理由${i}` })),
  keyPoint: '架空',
  reference: '架空の一覧',
  source: { url: 'https://example.com/', retrievedAt: '2026-12-30' },
});

describe('finish（自作問題の組み立て）', () => {
  it('正解がちょうど1つでなければ止める（別解の検出）', () => {
    expect(() => finish(draft([true, true, false, false]), {})).toThrow('正解がちょうど1つでない');
    expect(() => finish(draft([false, false, false, false]), {})).toThrow();
  });
  it('本人の確認日がなければ needs_review、あれば active', () => {
    expect(finish(draft([true, false, false, false]), {}).status).toBe('needs_review');
    const q = finish(draft([true, false, false, false]), { 'geo-test-pref': '2026-12-31' });
    expect(q).toMatchObject({ status: 'active', source: { checkedAt: '2026-12-31', kind: 'original' } });
    // 選択肢 ID は a〜d に振り直し、理由は選択肢についていく
    expect(q.choices.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
    for (const c of q.choices) {
      const n = c.text.replace('選択肢', '');
      expect(q.explanation.perOption[c.id]).toBe(`${n === '0' ? '該当する。' : '誤り。'}理由${n}`);
    }
    expect(q.choices.find((c) => c.id === q.answer[0])?.text).toBe('選択肢0');
  });
  it('target の位置に正解を置く', () => {
    for (const t of [0, 1, 2, 3]) {
      expect(finish(draft([true, false, false, false]), {}, t).answer).toEqual(['abcd'[t]]);
    }
  });
});

describe('checkOriginal（content/original の検査）', () => {
  it('コミットしている問題は検査に通る', () => {
    const { errors, summary } = checkOriginal(join(__dirname, '../../content/original'));
    expect(errors).toEqual([]);
    expect(summary).toHaveLength(2);
  });
  it('ID の形式、確認日のない active、存在しない確認済み ID を拒否する', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orig-'));
    const ok = finish(draft([true, false, false, false]), {});
    const bad = { ...ok, id: 'sample-x', status: 'active' };
    writeFileSync(join(dir, 'a.json'), JSON.stringify({ version: 1, questions: [ok, bad] }));
    writeFileSync(join(dir, 'checked.json'), JSON.stringify({ 'geo-nothing': '2026-12-31' }));
    const { errors } = checkOriginal(dir);
    expect(errors).toEqual([
      'a.json: sample-x: ID は geo- か code- で始める',
      'a.json: sample-x: 出題する自作問題は source.checkedAt が必須',
      'checked.json: 問題がない: geo-nothing',
    ]);
  });
});
