/**
 * 読み仮名（§6-9、§7）: 漢字の語を長押し（タッチ）またはポインタを乗せる（マウス）と、読みを吹き出しで出す。
 * 長押しの後の click は止める（選択肢を選ばない）。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { segment, type Dictionary, type Yomi as YomiData } from '../domain/furigana';

const HOLD_MS = 400;
const MOVE_PX = 10;

interface Bubble {
  word: string;
  yomi: YomiData;
  x: number;
  y: number;
}

interface Ctx {
  dict: Dictionary | null;
  show: (el: HTMLElement, word: string, yomi: YomiData) => void;
  hide: () => void;
}

const FuriganaContext = createContext<Ctx>({ dict: null, show: () => {}, hide: () => {} });

export function FuriganaProvider({ dict, children }: { dict: Dictionary; children: ReactNode }) {
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const show = useCallback((el: HTMLElement, word: string, yomi: YomiData) => {
    const r = el.getBoundingClientRect();
    setBubble({ word, yomi, x: r.left + r.width / 2, y: r.top });
  }, []);
  const hide = useCallback(() => setBubble(null), []);

  useEffect(() => {
    if (!bubble) return;
    const close = () => setBubble(null);
    // 次に画面のどこかを触ったら閉じる（その長押しで開く吹き出しは後から出る）
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('scroll', close, true);
    };
  }, [bubble]);

  const value = useMemo(() => ({ dict, show, hide }), [dict, show, hide]);
  return (
    <FuriganaContext.Provider value={value}>
      {children}
      {bubble && <BubbleView bubble={bubble} />}
    </FuriganaContext.Provider>
  );
}

const MARGIN = 8;

/** 吹き出し。語の中央の上に出し、画面の端からはみ出さないよう横位置を詰める。 */
function BubbleView({ bubble }: { bubble: Bubble }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    const max = document.documentElement.clientWidth - MARGIN - w;
    setLeft(Math.max(MARGIN, Math.min(bubble.x - w / 2, max)));
  }, [bubble]);
  return (
    <div
      ref={ref}
      className="yomi-bubble"
      role="tooltip"
      style={{
        left: `${left ?? bubble.x}px`,
        top: `${bubble.y}px`,
        visibility: left === null ? 'hidden' : 'visible',
      }}
    >
      <span className="yomi-kana">{bubble.yomi.kana}</span>
      <span className="yomi-word">{bubble.word}</span>
      {bubble.yomi.draft && <span className="badge">未確認</span>}
    </div>
  );
}

/** 文を表示し、読みのある語を長押しできるようにする。 */
export function Yomi({ text }: { text: string }) {
  const { dict } = useContext(FuriganaContext);
  const parts = useMemo(() => (dict ? segment(text, dict) : [{ text }]), [text, dict]);
  return (
    <>
      {parts.map((p, i) =>
        p.yomi ? <Word key={i} word={p.text} yomi={p.yomi} /> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

function Word({ word, yomi }: { word: string; yomi: YomiData }) {
  const { show, hide } = useContext(FuriganaContext);
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = null;
  };
  useEffect(() => cancel, []);

  return (
    <span
      ref={ref}
      className="yomi"
      data-kana={yomi.kana}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse' && ref.current) show(ref.current, word, yomi);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') hide();
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          fired.current = true;
          timer.current = undefined;
          if (ref.current) show(ref.current, word, yomi);
        }, HOLD_MS);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > MOVE_PX) cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (fired.current) {
          fired.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {word}
    </span>
  );
}
