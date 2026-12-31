import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { questionBankSchema } from '../../src/content/schema';
import { AppDB } from '../../src/db/db';
import { importJson } from '../../src/db/repo';
import { makeDictionary, segment } from '../../src/domain/furigana';
import {
  addReading,
  attachReadings,
  emptyStore,
  expandWikidata,
  toHiragana,
  wordsFromTokens,
  type Token,
} from '../../scripts/lib/readings';

const sampleJson = readFileSync(new URL('../../content/sample/questions.json', import.meta.url), 'utf8');
const tok = (
  surface_form: string,
  reading: string | undefined,
  pos = '名詞',
  pos_detail_1 = '一般',
): Token => ({
  surface_form,
  reading,
  pos,
  pos_detail_1,
});

describe('segment（最長一致）', () => {
  const dict = makeDictionary([
    { word: '旅行', kana: 'りょこう', draft: false },
    { word: '旅行業者', kana: 'りょこうぎょうしゃ', draft: true },
    { word: '業務', kana: 'ぎょうむ', draft: true },
  ]);
  it('長い語を優先し、読みのない部分はまとめる', () => {
    expect(segment('旅行業者の業務と旅行', dict)).toEqual([
      { text: '旅行業者', yomi: { kana: 'りょこうぎょうしゃ', draft: true } },
      { text: 'の' },
      { text: '業務', yomi: { kana: 'ぎょうむ', draft: true } },
      { text: 'と' },
      { text: '旅行', yomi: { kana: 'りょこう', draft: false } },
    ]);
  });
  it('つなげると元の文に戻る', () => {
    const s = 'ABC旅行業務。';
    expect(
      segment(s, dict)
        .map((x) => x.text)
        .join(''),
    ).toBe(s);
  });
  it('辞書が空なら1つのまま', () => {
    expect(segment('白神山地', makeDictionary([]))).toEqual([{ text: '白神山地' }]);
  });
});

describe('wordsFromTokens', () => {
  it('接尾をつなげ、カタカナをひらがなにする', () => {
    expect(
      wordsFromTokens([tok('青森', 'アオモリ', '名詞', '固有名詞'), tok('県', 'ケン', '名詞', '接尾')]),
    ).toEqual([{ word: '青森県', kana: 'あおもりけん' }]);
  });
  it('接頭詞を次の語につなげる', () => {
    expect(
      wordsFromTokens([tok('非', 'ヒ', '接頭詞', '名詞接続'), tok('加盟', 'カメイ', '名詞', 'サ変接続')]),
    ).toEqual([{ word: '非加盟', kana: 'ひかめい' }]);
  });
  it('漢字1字が続く固有名詞は1語にし、漢数字で始まる並びと漢数字だけの語は除く', () => {
    expect(
      wordsFromTokens([
        tok('兼', 'ケン', '名詞', '接続詞的'),
        tok('六', 'ロク', '名詞', '数'),
        tok('園', 'エン', '名詞', '接尾'),
      ]),
    ).toEqual([{ word: '兼六園', kana: 'けんろくえん' }]);
    expect(wordsFromTokens([tok('三', 'サン', '名詞', '数'), tok('日', 'ニチ', '名詞', '接尾')])).toEqual([]);
    expect(
      wordsFromTokens([
        tok('日本', 'ニホン', '名詞', '固有名詞'),
        tok('三', 'サン', '名詞', '数'),
        tok('名園', 'メイエン'),
      ]),
    ).toEqual([
      { word: '日本', kana: 'にほん' },
      { word: '名園', kana: 'めいえん' },
    ]);
  });
  it('数の後の助数詞、漢字のない語、読みのない語は除く', () => {
    expect(
      wordsFromTokens([
        tok('3', 'サン', '名詞', '数'),
        tok('日', 'ニチ', '名詞', '接尾'),
        tok('を', 'ヲ', '助詞', '格助詞'),
        tok('鷲羽', undefined, '名詞', '固有名詞'),
        tok('する', 'スル', '動詞', '自立'),
      ]),
    ).toEqual([]);
  });
});

describe('台帳', () => {
  it('同じ語に別の辞書読みが出たら alt に残す', () => {
    const s = emptyStore();
    addReading(s, '天草', 'あまくさ', 'dict');
    addReading(s, '天草', 'てんぐさ', 'dict');
    addReading(s, '天草', 'あまくさ', 'dict');
    expect(s.words['天草']).toEqual({ kana: 'あまくさ', from: 'dict', alt: ['てんぐさ'] });
  });
  it('Wikidata は辞書の読みを置き換える', () => {
    const s = emptyStore();
    addReading(s, '西海', 'にしうみ', 'dict');
    addReading(s, '西海', 'さいかい', 'wikidata');
    expect(s.words['西海']).toEqual({ kana: 'さいかい', from: 'wikidata', alt: ['にしうみ'] });
  });
  it('本人が直した読みと確認済みの読みは変えない', () => {
    const s = emptyStore();
    s.words['八幡平'] = { kana: 'はちまんたい', from: 'manual' };
    s.words['大山'] = { kana: 'だいせん', from: 'dict', checkedAt: '2026-12-31' };
    addReading(s, '八幡平', 'やわただいら', 'wikidata');
    addReading(s, '大山', 'おおやま', 'wikidata');
    expect(s.words['八幡平']?.kana).toBe('はちまんたい');
    expect(s.words['大山']?.kana).toBe('だいせん');
  });
  it('問題集には、その中に出てくる語だけを入れ、未確認を draft にする', () => {
    const bank = questionBankSchema.parse(JSON.parse(sampleJson));
    const s = emptyStore();
    s.words['庭園'] = { kana: 'ていえん', from: 'dict', checkedAt: '2026-12-31' };
    s.words['日本'] = { kana: 'にほん', from: 'dict' };
    s.words['鷲羽山'] = { kana: 'わしゅうざん', from: 'manual' };
    const out = attachReadings(bank, s);
    expect(out.readings).toEqual([
      { word: '庭園', kana: 'ていえん', draft: false },
      { word: '日本', kana: 'にほん', draft: true },
    ]);
    expect(questionBankSchema.safeParse(out).success).toBe(true);
  });
  it('「〇〇国立公園」の読みから「〇〇」を作る', () => {
    expect(
      expandWikidata({ 大山隠岐国立公園: 'だいせんおきこくりつこうえん', 白神山地: 'しらかみさんち' }),
    ).toEqual({
      大山隠岐国立公園: 'だいせんおきこくりつこうえん',
      大山隠岐: 'だいせんおき',
      白神山地: 'しらかみさんち',
    });
  });
  it('toHiragana', () => {
    expect(toHiragana('ホッカイ・ドウ ')).toBe('ほっかいどう');
  });
});

describe('スキーマと読み込み', () => {
  const base = JSON.parse(sampleJson) as Record<string, unknown>;
  const withReadings = (readings: unknown) => ({ ...base, readings });
  it('読みはひらがなだけ、語は漢字を含む、語の重複は拒否', () => {
    expect(
      questionBankSchema.safeParse(withReadings([{ word: '庭園', kana: 'テイエン', draft: true }])).success,
    ).toBe(false);
    expect(
      questionBankSchema.safeParse(withReadings([{ word: 'あい', kana: 'あい', draft: true }])).success,
    ).toBe(false);
    const dup = { word: '庭園', kana: 'ていえん', draft: true };
    expect(questionBankSchema.safeParse(withReadings([dup, dup])).success).toBe(false);
  });
  it('readings がない旧形式の問題集も読める', () => {
    const { readings: _drop, ...old } = base;
    void _drop;
    expect(questionBankSchema.parse(old).readings).toEqual([]);
  });
  it('読み込むと端末の DB に読みを保存する', async () => {
    const d = new AppDB(`furigana-${Date.now()}`);
    await importJson(JSON.stringify(withReadings([{ word: '庭園', kana: 'ていえん', draft: false }])), d);
    expect(await d.readings.get('庭園')).toEqual({ word: '庭園', kana: 'ていえん', draft: false });
    await d.delete();
  });
});
