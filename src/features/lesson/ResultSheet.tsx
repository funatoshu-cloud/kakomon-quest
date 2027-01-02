import type { Question } from '../../content/schema';
import { grade } from '../../domain/scoring';
import { Yomi } from '../Furigana';
import { Mascot } from '../Mascot';
import type { Pending } from '../../domain/session';

interface Props {
  question: Question;
  pending: Pending;
  order: string[];
  reported: boolean;
  onGuess: (guessed: boolean) => void;
  onReport: () => void;
  onNext: () => void;
}

/** 答え合わせ（PLAN.md §7-3 の順）。 */
export function ResultSheet({ question: q, pending, order, reported, onGuess, onReport, onNext }: Props) {
  const ex = q.explanation;
  const text = (id: string) => q.choices.find((c) => c.id === id)?.text ?? id;
  const why = (id: string) => ex.perOption[id] ?? '（理由なし）';
  const g = grade(q.answer, pending.selected);
  const isCombo = q.format === 'combination';
  const shown = new Set<string>();

  const reasonList = (ids: string[], label?: (id: string) => string) =>
    ids.map((id) => {
      shown.add(id);
      return (
        <li key={id}>
          <p className="opt">
            <Yomi text={label ? label(id) : text(id)} />
          </p>
          <p className="why">
            <Yomi text={why(id)} />
          </p>
        </li>
      );
    });

  const yourWrong = !pending.correct && !isCombo && (
    <section>
      <h3>あなたの答えが誤りである理由</h3>
      {pending.selected.length === 0 && <p>何も選んでいません。</p>}
      {g.extra.length > 0 && (
        <>
          {q.format === 'multi' && <p className="tag-line">選び過ぎ（選ぶべきでない）</p>}
          <ul className="reasons">{reasonList(g.extra)}</ul>
        </>
      )}
      {q.format === 'multi' && g.missed.length > 0 && (
        <>
          <p className="tag-line">選び漏れ（これも選ぶ）</p>
          <ul className="reasons">{reasonList(g.missed)}</ul>
        </>
      )}
    </section>
  );

  const correctIds = q.answer.filter((id) => !shown.has(id) || isCombo);
  const statementLabel = (id: string) => {
    const s = q.statements?.find((x) => x.id === id);
    return s ? `${s.id}. ${s.text}` : id;
  };

  const restIds = isCombo ? [] : order.filter((id) => !shown.has(id) && !q.answer.includes(id));

  return (
    <div className="sheet result-sheet open" role="dialog" aria-modal="false" aria-label="答え合わせ">
      <div className={`verdict ${pending.correct ? 'ok' : 'ng'}`} aria-live="polite">
        <span>
          <span aria-hidden="true">{pending.correct ? '○' : '×'}</span> {pending.correct ? '正解' : '不正解'}
        </span>
        <Mascot key={q.id} mood={pending.correct ? 'happy' : 'worried'} width={76} />
      </div>
      <div className="sheet-body">
        {yourWrong}
        <section>
          <h3>正解の根拠</h3>
          <p className="answer-line">
            正解: <Yomi text={q.answer.map(text).join('、')} />
          </p>
          {isCombo ? (
            <ul className="reasons">{(q.statements ?? []).map((s) => reasonList([s.id], statementLabel))}</ul>
          ) : (
            <ul className="reasons">{reasonList(correctIds)}</ul>
          )}
        </section>
        <section className="keypoint">
          <h3>覚える規則</h3>
          <p>
            <Yomi text={ex.keyPoint} />
          </p>
          {ex.steps && ex.steps.length > 0 && (
            <ol className="steps">
              {ex.steps.map((x, i) => (
                <li key={i}>
                  <Yomi text={x} />
                </li>
              ))}
            </ol>
          )}
          <p className="ref">
            参照: <Yomi text={ex.reference} />
            {ex.status === 'draft' && <span className="badge">未確認</span>}
          </p>
        </section>
        {restIds.length > 0 && (
          <details>
            <summary>残りの選択肢の理由</summary>
            <ul className="reasons">
              {restIds.map((id) => (
                <li key={id}>
                  <p className="opt">
                    <Yomi text={text(id)} />
                  </p>
                  <p className="why">
                    <Yomi text={why(id)} />
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="row">
          {pending.correct && (
            <label className="check">
              <input
                type="checkbox"
                checked={!pending.confident}
                onChange={(e) => onGuess(e.target.checked)}
              />
              勘だった
            </label>
          )}
          <button type="button" className="btn ghost" disabled={reported} onClick={onReport}>
            {reported ? '報告しました' : '問題を報告'}
          </button>
        </div>
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn primary" onClick={onNext} autoFocus>
          次へ
        </button>
      </div>
    </div>
  );
}
