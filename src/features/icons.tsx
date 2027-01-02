/** 旅パスの図形（搭乗券・判子・飛行機）。文字の代わりに飾りとして使い、読み上げない */

const PLANE = [
  'M-14 -2 L10 -2 Q16 0 10 2 L-14 2 Z',
  'M-2 -2 L-8 -12 L-3 -12 L6 -2 Z',
  'M-2 2 L-8 12 L-3 12 L6 2 Z',
  'M-14 -2 L-17 -7 L-13 -7 L-9 -2 Z',
  'M-14 2 L-17 7 L-13 7 L-9 2 Z',
];

/** 右向きの飛行機。色は currentColor */
export function Plane({ size = 20, angle = 0 }: { size?: number; angle?: number }) {
  return (
    <svg
      className="ico plane"
      width={size}
      height={size}
      viewBox="-18 -18 36 36"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={`rotate(${angle})`} fill="currentColor">
        {PLANE.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}

/** 判子の中身（48×48 の座標）。Stamp とマスコットで使う */
export function StampMark({ text, label }: { text?: string; label?: string }) {
  return (
    <g transform="rotate(-14 24 24)">
      <circle cx="24" cy="24" r="23" className="stamp-paper" />
      <circle cx="24" cy="24" r="18.5" fill="none" className="stamp-ink" strokeWidth="2.6" />
      {text ? (
        <text
          x="24"
          y={label ? 22 : 25}
          textAnchor="middle"
          dominantBaseline="central"
          className="stamp-text"
          fontSize={label ? 15 : 19}
          fontWeight="700"
        >
          {text}
        </text>
      ) : (
        <path
          d={label ? 'M17.5 18 L22 22.5 L30.5 12.5' : 'M14 24 L21 31 L34 16'}
          fill="none"
          className="stamp-ink"
          strokeWidth={label ? 3 : 4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {label && (
        <text x="24" y="33" textAnchor="middle" className="stamp-text" fontSize="9" fontWeight="700">
          {label}
        </text>
      )}
    </g>
  );
}

/** 丸い判子（白地に赤い輪）。中身はチェックか文字 */
export function Stamp({ size = 24, text, label }: { size?: number; text?: string; label?: string }) {
  return (
    <svg
      className="ico stamp"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <StampMark {...(text ? { text } : {})} {...(label ? { label } : {})} />
    </svg>
  );
}

/** 空港（ボス）の印: 管制塔 */
export function Airport({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="ico airport"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 4 H17 L15.5 9 H8.5 Z" />
      <path d="M10 9 V20 M14 9 V20 M5 20 H19" />
      <path d="M12 2 V4" />
    </svg>
  );
}

/** アプリの印（アイコンと同じ搭乗券） */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <img
      className="brand-mark"
      src={`${import.meta.env.BASE_URL}icon.svg`}
      width={size}
      height={size}
      alt=""
    />
  );
}
