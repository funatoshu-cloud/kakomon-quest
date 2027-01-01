/**
 * ボス戦（PLAN.md §7-4）: 残り時間、問題番号、見直しの印、問題一覧。提出前に未回答数を知らせる。
 * 戦闘中は正誤を出さない。選択はその都度下書きに保存する。期限が来たら自動で提出する。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { lawBasisText } from '../../domain/lawBasis';
import { bossName } from '../../domain/rewards';
import { saveBattleFinish, saveDraft, metaOf, type AttemptMeta } from '../../db/repo';
import {
  finishBattle,
  isExpired,
  remainingMs,
  toggleChoice,
  toggleMark,
  unanswered,
  type BattleDraft,
  type BattleQuestion,
  type BattleRecord,
} from '../../domain/battle';
import type { Library } from '../data';
import { Yomi } from '../Furigana';
import { ContextSheet } from '../lesson/ContextSheet';

interface Props {
  battle: BattleRecord;
  initialDraft: BattleDraft;
  lib: Library;
  onPause: () => void;
  onFinished: (battleId: string) => void;
}

const mmss = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function BattleScreen({ battle, initialDraft, lib, onPause, onFinished }: Props) {
  const [draft, setDraft] = useState(initialDraft);
  const [now, setNow] = useState(() => new Date());
  const [listOpen, setListOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const submitting = useRef(false);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const submit = useCallback(async () => {
    if (submitting.current) return;
    submitting.current = true;
    const qs: BattleQuestion[] = battle.questionIds.flatMap((id) => {
      const q = lib.byId.get(id);
      return q ? [{ id, answer: q.answer, points: q.points, status: q.status, subject: q.category }] : [];
    });
    const r = finishBattle(battle, draftRef.current, qs, new Date());
    const meta = new Map<string, AttemptMeta>();
    for (const res of r.score.results) {
      const q = lib.byId.get(res.questionId);
      if (q) meta.set(q.id, metaOf(q, res.selected));
    }
    await saveBattleFinish(r.battle, r.score, r.finishedAt, meta);
    onFinished(battle.id);
  }, [battle, lib, onFinished]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (isExpired(battle, now)) void submit();
  }, [battle, now, submit]);

  const update = (d: BattleDraft) => {
    if (isExpired(battle, new Date())) return; // 期限後の選択は受け付けない
    draftRef.current = d;
    setDraft(d);
    void saveDraft(d);
  };

  const total = battle.questionIds.length;
  const qid = battle.questionIds[draft.index] as string;
  const q = lib.byId.get(qid);
  const left = remainingMs(battle, now);
  const missing = unanswered(battle, draft);
  const go = (i: number) => {
    update({ ...draft, index: Math.max(0, Math.min(total - 1, i)) });
    setListOpen(false);
    setContextOpen(false);
    window.scrollTo(0, 0);
  };

  if (!q) {
    return (
      <main className="app">
        <p>問題が見つかりません。問題集を読み込み直してください。</p>
        <button type="button" className="btn primary" onClick={onPause}>
          ホームへ
        </button>
      </main>
    );
  }
  const order = draft.orders[q.id] ?? q.choices.map((c) => c.id);
  const sel = draft.selected[q.id] ?? [];
  const marked = draft.marked.includes(q.id);
  const context = q.contextId ? lib.contexts.get(q.contextId) : undefined;

  return (
    <main className="app battle">
      <header className="battle-head">
        <button type="button" className="btn ghost" onClick={onPause}>
          中断
        </button>
        <span className={`timer ${left < 60_000 ? 'low' : ''}`} role="timer" aria-label="残り時間">
          {mmss(left)}
        </span>
        <button type="button" className="btn ghost" onClick={() => setListOpen(true)}>
          一覧
        </button>
      </header>
      <p className="meta">
        {bossName(battle.kind, battle.targetId)} ・ 問 {draft.index + 1}/{total} ・ {q.points} 点
        {q.format === 'multi' ? ' ・ すべて選ぶ' : ' ・ 一つ選ぶ'}
        {lawBasisText(q.lawBasisDate) && (
          <span className="badge law">{lawBasisText(q.lawBasisDate)}の規則</span>
        )}
      </p>
      <h1 className="prompt">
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
          const on = sel.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                role={q.format === 'multi' ? 'checkbox' : 'radio'}
                aria-checked={on}
                className={`choice ${on ? 'on' : ''}`}
                onClick={() => update(toggleChoice(draft, q.id, id, q.format === 'multi'))}
              >
                <span className="box" aria-hidden="true">
                  {q.format === 'multi' ? (on ? '☑' : '☐') : on ? '◉' : '○'}
                </span>
                <span>
                  <Yomi text={q.choices.find((c) => c.id === id)?.text ?? id} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <label className="check mark-toggle">
        <input type="checkbox" checked={marked} onChange={() => update(toggleMark(draft, q.id))} />
        見直す
      </label>

      <div className="footer-bar battle-nav">
        <button
          type="button"
          className="btn ghost"
          disabled={draft.index === 0}
          onClick={() => go(draft.index - 1)}
        >
          前へ
        </button>
        {draft.index < total - 1 ? (
          <button type="button" className="btn primary" onClick={() => go(draft.index + 1)}>
            次へ
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => setListOpen(true)}>
            提出へ
          </button>
        )}
      </div>

      {listOpen && (
        <div className="sheet open battle-list" role="dialog" aria-modal="true" aria-label="問題一覧">
          <div className="sheet-head">
            <h2>問題一覧</h2>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setListOpen(false);
                setConfirm(false);
              }}
            >
              閉じる
            </button>
          </div>
          <div className="sheet-body">
            <ol className="qgrid">
              {battle.questionIds.map((id, i) => {
                const done = (draft.selected[id] ?? []).length > 0;
                const mk = draft.marked.includes(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className={`qcell ${done ? 'done' : ''} ${mk ? 'marked' : ''} ${i === draft.index ? 'cur' : ''}`}
                      aria-label={`問 ${i + 1}${done ? ' 回答済み' : ' 未回答'}${mk ? ' 見直し' : ''}`}
                      onClick={() => go(i)}
                    >
                      {i + 1}
                      {mk && <span aria-hidden="true">⚑</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="meta">
              回答 {total - missing.length}/{total} ・ 見直し {draft.marked.length}
            </p>
          </div>
          <div className="sheet-foot">
            {!confirm ? (
              <button type="button" className="btn primary" onClick={() => setConfirm(true)}>
                提出する
              </button>
            ) : (
              <>
                <p role="alert" className="confirm-text">
                  {missing.length > 0
                    ? `未回答が ${missing.length} 問あります（問 ${missing.map((id) => battle.questionIds.indexOf(id) + 1).join('・')}）。提出しますか。`
                    : '提出しますか。提出後は答えを変えられません。'}
                </p>
                <button type="button" className="btn primary" onClick={() => void submit()}>
                  提出する
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {context && <ContextSheet context={context} open={contextOpen} onClose={() => setContextOpen(false)} />}
    </main>
  );
}
