import type { ReactNode } from 'react';
import type { BossArt, BossMood } from './bossArt';

/** ボスの絵（決定21）。種類と表情は bossArt.ts */
interface FaceProps {
  cx: number;
  cy: number;
  gap?: number;
  r?: number;
  mood: BossMood;
  /** 眉と口を白で描く（色の濃い体の上） */
  light?: boolean;
  mouth?: number;
}

function Face({ cx, cy, gap = 10, r = 6, mood, light = false, mouth = 14 }: FaceProps) {
  const ink = light ? 'b-light' : 'b-ink';
  const eyes = [cx - gap, cx + gap];
  if (mood === 'beaten') {
    const k = r * 0.75;
    return (
      <g>
        {eyes.map((x) => (
          <path
            key={x}
            d={`M${x - k} ${cy - k} L${x + k} ${cy + k} M${x + k} ${cy - k} L${x - k} ${cy + k}`}
            className={ink}
            strokeWidth="3"
            strokeLinecap="round"
          />
        ))}
        <path
          d={`M${cx - 9} ${cy + mouth} q3 -3 6 0 t6 0 t6 0`}
          className={ink}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return (
    <g>
      {eyes.map((x) => (
        <g key={x}>
          <circle cx={x} cy={cy} r={r} className="b-eye" strokeWidth="1.5" />
          <circle cx={x + (x < cx ? 1 : -1)} cy={cy + 1} r={r * 0.5} className="b-pupil" />
        </g>
      ))}
      <path
        d={`M${cx - gap - r} ${cy - r - 6} L${cx - gap + r} ${cy - r - 2} M${cx + gap + r} ${cy - r - 6} L${cx + gap - r} ${cy - r - 2}`}
        className={ink}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d={`M${cx - 8} ${cy + mouth} Q${cx + 2} ${cy + mouth + 4} ${cx + 9} ${cy + mouth - 2}`}
        className={ink}
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
}

function art(a: BossArt, mood: BossMood): ReactNode {
  switch (a) {
    case 'inspector':
      return (
        <>
          <path d="M24 112 Q26 80 60 78 Q94 80 96 112 Z" fill="#3b5b8c" />
          <path d="M55 80 L60 96 L65 80 Z" fill="#dc2626" />
          <circle cx="60" cy="54" r="26" fill="#f1dcc8" />
          <path d="M36 34 Q38 12 60 10 Q82 12 84 34 Z" fill="#3b5b8c" />
          <ellipse cx="60" cy="34" rx="30" ry="6" fill="#23324d" />
          <circle cx="60" cy="22" r="5" fill="#e0b252" />
          <Face cx={60} cy={54} gap={10} r={5.5} mood={mood} mouth={13} />
        </>
      );
    case 'scroll':
      return (
        <>
          <rect x="36" y="20" width="48" height="84" fill="#f3e6c4" stroke="#b08a4f" strokeWidth="2" />
          <rect x="28" y="12" width="64" height="12" rx="6" fill="#8a5a2b" />
          <rect x="28" y="100" width="64" height="12" rx="6" fill="#8a5a2b" />
          <path d="M44 80 H76 M44 88 H70" stroke="#b08a4f" strokeWidth="2.5" strokeLinecap="round" />
          <Face cx={60} cy={50} gap={11} mood={mood} mouth={14} />
        </>
      );
    case 'fuji':
      return (
        <>
          <path d="M6 110 L48 30 Q60 20 72 30 L114 110 Z" fill="#4a78b5" />
          <path
            d="M48 30 Q60 20 72 30 L82 50 Q76 44 70 52 Q64 44 58 52 Q52 44 46 52 Q42 46 38 49 Z"
            fill="#ffffff"
          />
          <Face cx={60} cy={76} gap={12} mood={mood} light mouth={15} />
        </>
      );
    case 'globe':
      return (
        <>
          <rect x="44" y="104" width="32" height="8" rx="4" fill="#8a6d3b" />
          <rect x="57" y="92" width="6" height="14" fill="#8a6d3b" />
          <path d="M20 56 A40 40 0 0 0 100 56" fill="none" stroke="#8a6d3b" strokeWidth="4" />
          <circle cx="60" cy="54" r="36" fill="#4a90c9" />
          <path d="M34 38 Q44 26 56 32 Q60 42 50 46 Q40 50 34 38 Z" fill="#5fa86a" />
          <path d="M70 68 Q82 60 90 70 Q86 84 74 84 Q66 78 70 68 Z" fill="#5fa86a" />
          <path d="M66 24 Q76 20 82 28 Q76 34 68 30 Z" fill="#5fa86a" />
          <Face cx={60} cy={56} gap={12} mood={mood} light mouth={15} />
        </>
      );
    case 'machine':
      return (
        <>
          <rect x="24" y="16" width="72" height="92" rx="10" fill="#e0833a" />
          <rect x="33" y="25" width="54" height="36" rx="6" fill="#fff7ed" />
          <circle cx="40" cy="72" r="4" fill="#fff7ed" />
          <circle cx="52" cy="72" r="4" fill="#fff7ed" />
          <circle cx="64" cy="72" r="4" fill="#fff7ed" />
          <rect x="74" y="67" width="12" height="10" rx="2" fill="#7c3f12" />
          <rect x="36" y="86" width="48" height="6" rx="3" fill="#7c3f12" />
          <rect
            x="44"
            y="90"
            width="32"
            height="20"
            rx="2"
            fill="#ffffff"
            stroke="#1f6f5c"
            strokeWidth="1.5"
          />
          <line x1="68" y1="92" x2="68" y2="108" stroke="#1f6f5c" strokeWidth="1.2" strokeDasharray="2 2" />
          <Face cx={60} cy={44} gap={11} r={5} mood={mood} mouth={11} />
        </>
      );
    case 'clock':
      return (
        <>
          <path d="M40 98 L30 112 M80 98 L90 112" stroke="#6b4fa0" strokeWidth="5" strokeLinecap="round" />
          <circle cx="30" cy="22" r="11" fill="#6b4fa0" />
          <circle cx="90" cy="22" r="11" fill="#6b4fa0" />
          <circle cx="60" cy="62" r="42" fill="#ffffff" stroke="#6b4fa0" strokeWidth="8" />
          {Array.from({ length: 12 }, (_, i) => {
            const t = (i * Math.PI) / 6;
            return (
              <line
                key={i}
                x1={60 + Math.sin(t) * 30}
                y1={62 - Math.cos(t) * 30}
                x2={60 + Math.sin(t) * 34}
                y2={62 - Math.cos(t) * 34}
                stroke="#6b4fa0"
                strokeWidth={i % 3 === 0 ? 3 : 1.5}
              />
            );
          })}
          <Face cx={60} cy={60} gap={12} mood={mood} mouth={14} />
        </>
      );
    case 'passport':
      return (
        <>
          <rect x="30" y="14" width="62" height="92" rx="8" fill="#7a1f3d" />
          <rect x="30" y="14" width="9" height="92" rx="4" fill="#5c1530" />
          <circle cx="65" cy="38" r="12" fill="none" stroke="#e0b252" strokeWidth="2.5" />
          <circle cx="65" cy="38" r="5" fill="#e0b252" />
          <rect x="48" y="90" width="34" height="4" rx="2" fill="#e0b252" />
          <Face cx={65} cy={66} gap={11} mood={mood} light mouth={13} />
        </>
      );
    case 'tower':
      return (
        <>
          <path d="M48 112 L52 58 H68 L72 112 Z" fill="#9aa5b1" />
          <line x1="60" y1="6" x2="60" y2="20" stroke="#175647" strokeWidth="3" />
          <circle cx="60" cy="6" r="3.5" fill="#dc2626" />
          <rect x="40" y="18" width="40" height="10" rx="3" fill="#175647" />
          <path d="M28 28 H92 L84 60 H36 Z" fill="#1f6f5c" />
          <rect x="35" y="33" width="50" height="17" rx="3" fill="#bfe8dc" />
          <Face cx={60} cy={41} gap={12} r={5.5} mood={mood} mouth={13} />
        </>
      );
    case 'jet':
      return (
        <>
          <path d="M4 68 L54 54 H66 L116 68 V76 L66 68 H54 L4 76 Z" fill="#cfd8e3" />
          <path d="M55 38 L60 8 L65 38 Z" fill="#1f6f5c" />
          <circle cx="28" cy="80" r="9" fill="#9aa5b1" />
          <circle cx="92" cy="80" r="9" fill="#9aa5b1" />
          <circle cx="60" cy="62" r="28" fill="#f5f7fa" stroke="#9aa5b1" strokeWidth="2" />
          <path d="M34 72 Q60 84 86 72" fill="none" stroke="#1f6f5c" strokeWidth="4" />
          <Face cx={60} cy={56} gap={11} mood={mood} mouth={13} />
        </>
      );
  }
}

const SPARK = 'l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z';

export function Boss({
  art: a,
  mood = 'ready',
  width = 120,
  hero = false,
}: {
  art: BossArt;
  mood?: BossMood;
  width?: number;
  /** 入口の大きな絵（待機中に息をする） */
  hero?: boolean;
}) {
  return (
    <svg
      className={`boss-art boss-${a} boss-${mood} ${hero ? 'boss-hero-art' : ''}`}
      width={width}
      height={width}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="60" cy="114" rx="34" ry="4" className="m-shadow" />
      <g className="b-figure">{art(a, mood)}</g>
      {mood === 'beaten' && (
        <g className="b-stars">
          <path d={`M16 14 ${SPARK}`} className="m-spark-a" />
          <path d={`M98 8 ${SPARK}`} className="m-spark-a" />
          <path d={`M108 36 ${SPARK}`} className="m-spark-b" />
        </g>
      )}
    </svg>
  );
}
