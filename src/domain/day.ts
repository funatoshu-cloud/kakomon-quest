/**
 * 学習日。日本時間の午前4時で日付が変わる。日付は 'YYYY-MM-DD' の文字列で扱う。
 * 時刻は必ず引数で受け取る（Date.now() を呼ばない）。
 */
import { DAY_START_HOUR_JST } from '../config/exam';

export type DayKey = string;

const OFFSET_MS = (9 - DAY_START_HOUR_JST) * 3600_000;

export function dayKey(now: Date): DayKey {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day: DayKey, n: number): DayKey {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** a から b までの日数（b − a）。 */
export function daysBetween(a: DayKey, b: DayKey): number {
  const t = (k: DayKey) => {
    const [y, m, d] = k.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}
