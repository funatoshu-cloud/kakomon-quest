import { useEffect, useRef } from 'react';
import { Plane } from './icons';

/**
 * 画面の切り替え（決定22）。短く、タップで飛ばせる。視差効果を減らす設定ではすぐ終わる。
 * - takeoff: レッスンの開始（搭乗券がちぎれて離陸）
 * - landing: レッスンの終わり（着陸）
 * - boarding: ボス戦の開始（出発案内の表示）
 */
export type Fx =
  { kind: 'takeoff'; line: string } | { kind: 'landing' } | { kind: 'boarding'; gate: number; title: string };

const DURATION: Record<Fx['kind'], number> = { takeoff: 1000, landing: 1000, boarding: 1400 };

const reduced = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Transition({ fx, onDone }: { fx: Fx; onDone: () => void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const t = window.setTimeout(() => done.current(), reduced() ? 0 : DURATION[fx.kind]);
    return () => window.clearTimeout(t);
  }, [fx]);

  return (
    <div
      className={`fx fx-${fx.kind}`}
      style={{ ['--fx-ms' as string]: `${DURATION[fx.kind]}ms` }}
      role="status"
      onClick={() => done.current()}
    >
      {fx.kind === 'boarding' ? (
        <div className="board">
          <p className="board-row board-gate">{fx.gate} 番搭乗口</p>
          <p className="board-row board-title">{fx.title}</p>
          <p className="board-row board-status">搭乗開始</p>
        </div>
      ) : (
        <>
          {fx.kind === 'takeoff' && (
            <div className="fx-ticket" aria-hidden="true">
              <span className="fx-ticket-main">
                <Plane size={22} />
                搭乗券
              </span>
              <span className="fx-ticket-stub" />
            </div>
          )}
          <span className="fx-plane" aria-hidden="true">
            <Plane size={84} angle={fx.kind === 'takeoff' ? -22 : 12} />
          </span>
          <span className="fx-runway" aria-hidden="true" />
          <p className="fx-line">{fx.kind === 'takeoff' ? fx.line : '到着しました'}</p>
          <p className="fx-sub">{fx.kind === 'takeoff' ? '離陸します' : 'おつかれさまでした'}</p>
        </>
      )}
      <p className="fx-skip">タップで飛ばす</p>
    </div>
  );
}
