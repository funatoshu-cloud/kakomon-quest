import type { ReactNode } from 'react';
import type { AreaId } from '../config/areas';

/** 背景（決定22）。飾りなので読み上げない */

function Cloud({ x, y, s, cls }: { x: number; y: number; s: number; cls: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className={`cloud ${cls}`}>
        <circle cx="18" cy="16" r="10" />
        <circle cx="32" cy="11" r="13" />
        <circle cx="46" cy="17" r="9" />
        <rect x="10" y="16" width="44" height="10" rx="5" />
      </g>
    </g>
  );
}

/** ホームの上の空と雲（ゆっくり流れる） */
export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <svg width="100%" height="100%" viewBox="0 0 400 220" preserveAspectRatio="xMidYMin slice">
        <Cloud x={250} y={18} s={1} cls="c1" />
        <Cloud x={30} y={70} s={0.7} cls="c2" />
        <Cloud x={300} y={120} s={0.55} cls="c3" />
      </svg>
    </div>
  );
}

const SCENES: Record<AreaId, ReactNode> = {
  geo: (
    <>
      <circle cx="118" cy="11" r="6" />
      <path d="M0 40 L28 14 L44 28 L66 6 L96 40 Z" />
      <path d="M58 14 L66 6 L74 14 L70 13 L66 16 L62 13 Z" className="scene-snow" />
    </>
  ),
  gyoho: (
    <>
      <path d="M52 14 L80 4 L108 14 Z" />
      <rect x="52" y="15" width="56" height="3" />
      <rect x="56" y="20" width="5" height="15" />
      <rect x="68" y="20" width="5" height="15" />
      <rect x="87" y="20" width="5" height="15" />
      <rect x="99" y="20" width="5" height="15" />
      <rect x="48" y="35" width="64" height="5" />
    </>
  ),
  yakkan: (
    <>
      <path
        d="M60 40 V8 H86 V40 Z M64 12 h6 v5 h-6 Z M76 12 h6 v5 h-6 Z M64 21 h6 v5 h-6 Z M76 21 h6 v5 h-6 Z M64 30 h6 v5 h-6 Z M76 30 h6 v5 h-6 Z"
        fillRule="evenodd"
      />
      <path
        d="M94 40 V24 Q94 20 98 20 H132 Q138 20 138 26 V40 Z M99 24 h8 v6 h-8 Z M111 24 h8 v6 h-8 Z M123 24 h9 v6 h-9 Z"
        fillRule="evenodd"
      />
    </>
  ),
  kokunai: (
    <>
      <path
        d="M30 34 H120 Q138 34 138 26 Q132 16 112 16 H30 Z M44 21 h10 v6 h-10 Z M60 21 h10 v6 h-10 Z M76 21 h10 v6 h-10 Z M92 21 h10 v6 h-10 Z"
        fillRule="evenodd"
      />
      <rect x="20" y="37" width="120" height="3" />
    </>
  ),
  kaigai: (
    <>
      <path d="M108 40 Q106 24 112 12" fill="none" strokeWidth="3" className="scene-stroke" />
      <path d="M112 12 Q100 6 92 12 Q102 10 112 12 Q108 0 98 2 Q108 4 112 12 Q120 2 130 6 Q120 6 112 12 Q124 8 132 16 Q122 12 112 12 Z" />
      <path d="M20 36 q8 -5 16 0 t16 0 t16 0 t16 0 V40 H20 Z" />
      <path d="M40 14 l16 -2 l-6 -4 l3 0 l9 4 l8 -1 q3 1 0 2 l-8 1 l-6 6 l-3 0 l3 -5 l-14 2 z" />
    </>
  ),
};

/** 地図のエリアの見出しに添える景色 */
export function AreaScene({ area }: { area: AreaId }) {
  return (
    <svg className="scene" width="120" height="34" viewBox="0 0 140 40" aria-hidden="true" focusable="false">
      {SCENES[area]}
    </svg>
  );
}
