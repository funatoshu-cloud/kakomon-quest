import { describe, expect, it } from 'vitest';
import { lawBasisText } from '../../src/domain/lawBasis';

describe('lawBasisText（法令基準日の表示）', () => {
  it('令和の日付にする', () => {
    expect(lawBasisText('2022-08-01')).toBe('令和4年8月1日時点');
    expect(lawBasisText('2024-08-01')).toBe('令和6年8月1日時点');
    expect(lawBasisText('2019-05-01')).toBe('令和元年5月1日時点');
  });
  it('日付がない・形式が違う・令和より前なら出さない', () => {
    expect(lawBasisText(undefined)).toBeUndefined();
    expect(lawBasisText('2024/08/01')).toBeUndefined();
    expect(lawBasisText('2018-08-01')).toBeUndefined();
  });
});
