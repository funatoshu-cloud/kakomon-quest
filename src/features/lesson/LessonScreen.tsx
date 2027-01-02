import { useMemo, useState } from 'react';
import { isGenerated } from '../../domain/generators';
import { Plane } from '../icons';
import { lawBasisText } from '../../domain/lawBasis';
import { commitStep, metaOf, reportQuestion, saveSession } from '../../db/repo';
import { grade } from '../../domain/scoring';
import {
  answer,
  currentQuestion,
  isFinished,
  next,
  progress,
  setConfident,
  type LessonSession,
} from '../../domain/session';
import type { Library } from '../data';
import { ContextSheet } from './ContextSheet';
import { Yomi } from '../Furigana';
import { ResultSheet } from './ResultSheet';

interface Props {
  initial: LessonSession;
  lib: Library;
  onExit: () => void;
  onFinish: (s: LessonSession) => void;
}

export function LessonScreen({ initial, lib, onExit, onFinish }: Props) {
  const [session, setSession] = useState(initial);
  const [selected, setSelected] = useState<string[]>([]);
  const [contextOpen, setContextOpen] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const qid = currentQuestion(session);
  const q = qid ? lib.byId.get(qid) : undefined;
  const order = useMemo(
    () => (q ? (session.orders[q.id] ?? q.choices.map((c) => c.id)) : []),
    [q, session.orders],
  );
  const context = q?.contextId ? lib.contexts.get(q.contextId) : undefined;

  if (!q) {
    // 問題データが消えた場合（再読み込みで ID が無くなった等）は記録せずに飛ばす
    return (
      <main className="app">
        <p>この問題は見つかりませんでした。</p>
        <button type="button" className="btn primary" onClick={onExit}>
          ホームへ
        </button>
      </main>
    );
  }

  const toggle = (id: string) => {
    if (session.pending) return;
    if (q.format === 'multi') setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    else setSelected([id]);
  };

  const submit = () => {
    const s = answer(session, selected, grade(q.answer, selected).correct, new Date());
    setSession(s);
    void saveSession(s);
  };

  const goNext = async () => {
    const { session: s, record } = next(session, new Date());
    const finished = isFinished(s);
    const recQ = record ? lib.byId.get(record.questionId) : undefined;
    await commitStep(
      record,
      finished ? null : s,
      undefined,
      recQ ? metaOf(recQ, record?.selected) : undefined,
      {
        id: s.id,
        finishedAt: new Date().toISOString(),
        kind: s.kind,
        ...(s.groupId ? { groupId: s.groupId } : {}),
      },
    );
    if (finished) {
      onFinish(s);
      return;
    }
    setSelected([]);
    setContextOpen(false);
    setSession(s);
    window.scrollTo(0, 0);
  };

  const pct = Math.round(progress(session) * 100);
  const text = (id: string) => q.choices.find((c) => c.id === id)?.text ?? id;
  const isRetry =
    session.done.length + session.queue.length > session.questionIds.length ||
    session.questionIds.indexOf(q.id) < session.done.length;

  return (
    <main className={`app lesson ${session.pending ? 'with-sheet' : ''}`}>
      <header className="lesson-head">
        <button type="button" className="btn icon" aria-label="中断してホームへ" onClick={onExit}>
          ✕
        </button>
        <div
          className="progress"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="レッスンの進捗"
        >
          <div className="bar" style={{ width: `${pct}%` }} />
          <span className="progress-plane" style={{ left: `${pct}%` }}>
            <Plane size={22} />
          </span>
        </div>
      </header>

      {isRetry && <p className="retry-note">もう一度</p>}
      <p className="meta">
        {q.format === 'multi' ? 'すべて選ぶ' : '一つ選ぶ'}
        {q.source.kind === 'past' && ` ・ 令和${q.source.year}年度 問${q.source.questionNo}`}
        {q.source.kind === 'original' && <span className="badge own">自作</span>}
        {isGenerated(q) && <span className="badge fict">架空の額</span>}
        {lawBasisText(q.lawBasisDate) && (
          <span className="badge law">{lawBasisText(q.lawBasisDate)}の規則</span>
        )}
      </p>
      <h1 className={isGenerated(q) ? 'prompt pre' : 'prompt'}>
        <Yomi text={q.prompt} />
      </h1>
      {context && (
        <button type="button" className="btn ghost" onClick={() => setContextOpen(true)}>
          資料を見る: {context.title}
        </button>
      )}
      {q.statements && (
        <ol className="statements">
          {q.statements.map((s) => (
            <li key={s.id}>
              <b>{s.id}.</b> <Yomi text={s.text} />
            </li>
          ))}
        </ol>
      )}

      <ul className="choices" role={q.format === 'multi' ? 'group' : 'radiogroup'} aria-label="選択肢">
        {order.map((id) => {
          const on = (session.pending?.selected ?? selected).includes(id);
          const mark = session.pending ? (q.answer.includes(id) ? 'is-answer' : on ? 'is-wrong' : '') : '';
          return (
            <li key={id}>
              <button
                type="button"
                role={q.format === 'multi' ? 'checkbox' : 'radio'}
                aria-checked={on}
                className={`choice ${on ? 'on' : ''} ${mark}`}
                onClick={() => toggle(id)}
                disabled={!!session.pending}
              >
                <span className={`box ${q.format === 'multi' ? 'square' : 'round'}`} aria-hidden="true">
                  {on && (q.format === 'multi' ? '✓' : '')}
                </span>
                <span>
                  <Yomi text={text(id)} />
                </span>
                {mark === 'is-answer' && <span className="mark">○ 正解</span>}
                {mark === 'is-wrong' && <span className="mark">× 誤り</span>}
              </button>
            </li>
          );
        })}
      </ul>

      {!session.pending && (
        <div className="footer-bar">
          <button type="button" className="btn primary" disabled={selected.length === 0} onClick={submit}>
            回答する
          </button>
        </div>
      )}

      {session.pending && (
        <ResultSheet
          question={q}
          pending={session.pending}
          order={order}
          reported={reported.has(q.id)}
          onGuess={(guessed) => {
            const s = setConfident(session, !guessed);
            setSession(s);
            void saveSession(s);
          }}
          onReport={() => {
            void reportQuestion(q.id, new Date());
            setReported((r) => new Set(r).add(q.id));
          }}
          onNext={() => void goNext()}
        />
      )}
      {context && <ContextSheet context={context} open={contextOpen} onClose={() => setContextOpen(false)} />}
    </main>
  );
}
