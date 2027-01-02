/**
 * ボス戦の結果（PLAN.md §7-5）: 点数、HP の演出（2秒以内、タップで省略）、間違えた問題の理由、修行リスト。
 */
import { useEffect, useState } from 'react';
import { Mascot } from '../Mascot';
import { Boss } from '../Boss';
import { bossArtOf } from '../bossArt';
import { CATEGORY_LABELS, type CategoryId } from '../../config/areas';
import { bossName, GOLD_RATIO } from '../../domain/rewards';
import type { Attempt } from '../../content/schema';
import { reportQuestion } from '../../db/repo';
import { hpOf, type BattleRecord } from '../../domain/battle';
import type { Library } from '../data';
import { Yomi } from '../Furigana';

interface Props {
  battle: BattleRecord;
  attempts: Attempt[];
  lib: Library;
  onHome: () => void;
  onBoss: () => void;
}

export function BattleResult({ battle, attempts, lib, onHome, onBoss }: Props) {
  const total = Object.values(battle.scoreBySubject).reduce(
    (a, x) => ({ got: a.got + x.got, max: a.max + x.max }),
    { got: 0, max: 0 },
  );
  const hp = hpOf(total.max);
  const left = Math.max(0, hp - total.got);
  const [drained, setDrained] = useState(false);
  const [skip, setSkip] = useState(false);
  const [reported, setReported] = useState<Set<string>>(new Set());
  useEffect(() => {
    const t = window.setTimeout(() => setDrained(true), 50);
    return () => window.clearTimeout(t);
  }, []);

  const mine = new Map(attempts.filter((a) => a.battleId === battle.id).map((a) => [a.questionId, a]));
  const wrong = battle.questionIds.filter((id) => !mine.get(id)?.correct);
  const pct = hp > 0 ? ((drained ? left : hp) / hp) * 100 : 0;

  return (
    <main className="app battle-result">
      <div className="result-scene">
        <Boss
          art={bossArtOf(battle.kind, battle.targetId)}
          mood={battle.won ? 'beaten' : 'ready'}
          width={96}
        />
        {battle.won ? (
          <Mascot
            mood="cheer"
            width={200}
            stamp={battle.kind === 'areaBoss' ? { text: '合' } : { label: '撃破' }}
          />
        ) : (
          <Mascot mood="worried" width={150} />
        )}
      </div>
      <h1>
        {bossName(battle.kind, battle.targetId)}: {battle.won ? '撃破' : '敗北'}
      </h1>
      <p className="meta">
        {battle.isRematch ? '再戦' : '初見'}
        {battle.timedOut && ' ・ 時間切れ'}
      </p>
      <button
        type="button"
        className={`hp ${skip ? 'instant' : ''}`}
        aria-label={`ボスHP 残り ${left}/${hp}`}
        onClick={() => setSkip(true)}
      >
        <span className="hp-label">ボスHP</span>
        <span className="hp-track">
          <span className="hp-bar" style={{ width: `${pct}%` }} />
        </span>
        <span className="hp-num">
          {left}/{hp}
        </span>
      </button>
      <p className="score">
        <b>{total.got}</b> / {total.max} 点（勝利 {hp} 点）
      </p>
      {battle.won &&
        battle.kind !== 'midBoss' &&
        total.max > 0 &&
        total.got / total.max >= GOLD_RATIO - 1e-9 && (
          <p className="notice ok-note">9割以上で撃破。金の称号です。</p>
        )}
      {Object.keys(battle.scoreBySubject).length > 1 && (
        <ul className="subject-scores">
          {Object.entries(battle.scoreBySubject).map(([k, s]) => (
            <li key={k}>
              {CATEGORY_LABELS[k as CategoryId] ?? k}
              <span>
                {s.got}/{s.max}
              </span>
            </li>
          ))}
        </ul>
      )}

      {wrong.length > 0 && (
        <section>
          <h2>間違えた問題（{wrong.length}）</h2>
          {!battle.won && <p>この問題が修行リストになります。1回ずつ正解すると、翌日から再戦できます。</p>}
          <ul className="reasons">
            {wrong.map((id) => {
              const q = lib.byId.get(id);
              if (!q) return null;
              const sel = mine.get(id)?.selected ?? [];
              const text = (cid: string) => q.choices.find((c) => c.id === cid)?.text ?? cid;
              const ex = q.explanation;
              const show = [...new Set([...sel, ...q.answer])].filter((cid) => ex.perOption[cid]);
              return (
                <li key={id} className="wrong-item">
                  <p className="opt">
                    問 {battle.questionIds.indexOf(id) + 1}. <Yomi text={q.prompt} />
                  </p>
                  {q.statements && (
                    <ol className="statements">
                      {q.statements.map((s) => (
                        <li key={s.id}>
                          <b>{s.id}.</b> <Yomi text={s.text} />
                          <p className="why">
                            <Yomi text={ex.perOption[s.id] ?? ''} />
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                  <p>あなたの答え: {sel.length ? <Yomi text={sel.map(text).join('、')} /> : '未回答'}</p>
                  <p className="answer-line">
                    正解: <Yomi text={q.answer.map(text).join('、')} />
                  </p>
                  {q.format !== 'combination' &&
                    show.map((cid) => (
                      <p key={cid} className="why">
                        <b>
                          <Yomi text={text(cid)} />
                        </b>
                        : <Yomi text={ex.perOption[cid] ?? ''} />
                      </p>
                    ))}
                  <p className="keypoint">
                    <Yomi text={ex.keyPoint} />
                  </p>
                  <p className="ref">
                    参照: <Yomi text={ex.reference} />
                    {ex.status === 'draft' && <span className="badge">未確認</span>}
                  </p>
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={reported.has(id)}
                    onClick={() =>
                      void reportQuestion(id, new Date()).then(() => setReported((s) => new Set(s).add(id)))
                    }
                  >
                    {reported.has(id) ? '報告しました' : '問題を報告'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="footer-bar">
        <button type="button" className="btn ghost" onClick={onBoss}>
          中ボスへ
        </button>
        <button type="button" className="btn primary" onClick={onHome}>
          ホームへ
        </button>
      </div>
    </main>
  );
}
