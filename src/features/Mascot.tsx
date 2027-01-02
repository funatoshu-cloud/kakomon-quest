import { StampMark } from './icons';

/**
 * マスコット（決定19）: スーツケース（主役）と荷札（相棒）。飾りなので読み上げない。
 * - idle: ホームで待機（まばたき、荷札のひもが揺れる）
 * - happy: 正解（小さく跳ねる）
 * - worried: 不正解（困り顔。荷札がなでる）
 * - cheer: 到着・撃破（荷札が判子を押す。stamp に中身を渡す）
 */
export type Mood = 'idle' | 'happy' | 'worried' | 'cheer';

interface Props {
  mood: Mood;
  /** 表示の幅（px）。高さは比で決まる */
  width?: number;
  /** cheer のときに荷札が押す判子 */
  stamp?: { text?: string; label?: string };
}

const W = 190;
const H = 160;

function Suitcase({ mood }: { mood: Mood }) {
  return (
    <g className="m-case">
      <rect x="24" y="-12" width="28" height="12" rx="5" fill="none" className="m-handle" strokeWidth="4" />
      <path d="M52 -8 L66 -18" className="m-string" strokeWidth="1.8" />
      <rect
        x="62"
        y="-32"
        width="18"
        height="12"
        rx="2"
        className="m-tagcard"
        strokeWidth="1.5"
        transform="rotate(-20 71 -26)"
      />
      <rect x="0" y="0" width="76" height="100" rx="14" className="m-body" />
      <path d="M16 8 V92 M60 8 V92" className="m-ridge" strokeWidth="3" strokeLinecap="round" />
      <rect x="22" y="74" width="32" height="14" rx="2" className="m-sticker" />
      <line
        x1="46"
        y1="76"
        x2="46"
        y2="86"
        className="m-sticker-line"
        strokeWidth="1.2"
        strokeDasharray="2 2"
      />
      <path d="M26 79 H40 M26 83 H36" className="m-sticker-line" strokeWidth="1.5" />
      <circle cx="12" cy="106" r="5" className="m-wheel" />
      <circle cx="64" cy="106" r="5" className="m-wheel" />
      {mood === 'idle' && (
        <>
          <g className="m-blink">
            <circle cx="29" cy="40" r="5.5" className="m-eye" />
            <circle cx="49" cy="40" r="5.5" className="m-eye" />
            <circle cx="30" cy="41" r="2.6" className="m-pupil" />
            <circle cx="50" cy="41" r="2.6" className="m-pupil" />
          </g>
          <path d="M30 56 Q38 62 46 56" className="m-line" strokeWidth="2.5" />
        </>
      )}
      {mood === 'happy' && (
        <>
          <path d="M23 42 Q29 34 35 42 M43 42 Q49 34 55 42" className="m-line" strokeWidth="3" />
          <path d="M28 52 Q38 68 48 52 Z" className="m-mouth" strokeWidth="2" strokeLinejoin="round" />
        </>
      )}
      {mood === 'worried' && (
        <>
          <path d="M22 32 L34 28 M44 28 L56 32" className="m-line" strokeWidth="2.5" />
          <circle cx="29" cy="42" r="5.5" className="m-eye" />
          <circle cx="49" cy="42" r="5.5" className="m-eye" />
          <circle cx="29" cy="44" r="2.6" className="m-pupil" />
          <circle cx="49" cy="44" r="2.6" className="m-pupil" />
          <path d="M28 59 Q33 55 38 59 Q43 63 48 59" className="m-line" strokeWidth="2.5" />
          <path d="M70 14 Q76 23 70 27 Q64 23 70 14 Z" className="m-sweat" />
        </>
      )}
      {mood === 'cheer' && (
        <>
          <circle cx="29" cy="40" r="5.5" className="m-eye" />
          <circle cx="30" cy="41" r="2.6" className="m-pupil" />
          <path d="M42 41 Q48 35 54 41" className="m-line" strokeWidth="2.5" />
          <path d="M28 54 Q38 64 48 54" className="m-line" strokeWidth="2.5" />
        </>
      )}
    </g>
  );
}

/** 荷札（80×106 の座標。0.55 倍で置く） */
function Tag({ mood }: { mood: Mood }) {
  return (
    <g className="m-tag">
      {mood === 'happy' && (
        <path d="M2 52 L-18 28 M78 52 L98 28" className="m-arm" strokeWidth="5" strokeLinecap="round" />
      )}
      {mood === 'worried' && (
        <path d="M2 50 L-30 42" className="m-arm" strokeWidth="5" strokeLinecap="round" />
      )}
      <path
        d="M40 11 Q28 -12 46 -22 Q60 -28 56 -12"
        className="m-tuft"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M18 0 H62 L80 18 V98 Q80 106 72 106 H8 Q0 106 0 98 V18 Z"
        className="m-tagbody"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <circle cx="40" cy="16" r="6" className="m-hole" strokeWidth="3" />
      <line x1="8" y1="78" x2="72" y2="78" className="m-perf" strokeWidth="2.5" strokeDasharray="5 5" />
      <circle cx="18" cy="58" r="5" className="m-blush" />
      <circle cx="62" cy="58" r="5" className="m-blush" />
      {mood === 'worried' ? (
        <>
          <circle cx="27" cy="46" r="4" className="m-ink" />
          <circle cx="53" cy="46" r="4" className="m-ink" />
          <path d="M33 58 Q40 63 47 58" className="m-inkline" strokeWidth="3.5" />
        </>
      ) : (
        <>
          <path d="M22 46 Q27 39 32 46 M48 46 Q53 39 58 46" className="m-inkline" strokeWidth="4" />
          <path d={mood === 'happy' ? 'M30 54 Q40 70 50 54 Z' : 'M32 56 Q40 66 48 56 Z'} className="m-ink" />
        </>
      )}
    </g>
  );
}

const SPARK = 'l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z';

export function Mascot({ mood, width = 150, stamp }: Props) {
  const tagPos =
    mood === 'worried'
      ? 'translate(108 92) rotate(-8) scale(0.55)'
      : mood === 'happy'
        ? 'translate(112 80) scale(0.55)'
        : 'translate(112 90) scale(0.55)';
  return (
    <svg
      className={`mascot mood-${mood}`}
      width={width}
      height={Math.round((width * H) / W)}
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="62" cy="153" rx={mood === 'happy' ? 26 : 34} ry="4" className="m-shadow" />
      <ellipse cx="134" cy="153" rx={mood === 'happy' ? 16 : 22} ry="3.5" className="m-shadow" />
      <g className="m-case-pos" transform={mood === 'happy' ? 'translate(24 28)' : 'translate(24 38)'}>
        <Suitcase mood={mood} />
      </g>
      {mood === 'cheer' && (
        <path d="M156 114 L159 68" className="m-arm" strokeWidth="3" strokeLinecap="round" />
      )}
      <g className="m-tag-pos" transform={tagPos}>
        <Tag mood={mood} />
      </g>
      {mood === 'happy' && (
        <g className="m-spark">
          <path d={`M14 30 ${SPARK}`} className="m-spark-a" />
          <path d={`M108 22 ${SPARK}`} className="m-spark-a" />
          <path d={`M176 60 ${SPARK}`} className="m-spark-b" />
        </g>
      )}
      {mood === 'cheer' && (
        <g transform="translate(128 4) scale(1.3)">
          <g className="m-stamp">
            <StampMark
              {...(stamp?.text ? { text: stamp.text } : {})}
              {...(stamp?.label ? { label: stamp.label } : {})}
            />
          </g>
        </g>
      )}
    </svg>
  );
}
