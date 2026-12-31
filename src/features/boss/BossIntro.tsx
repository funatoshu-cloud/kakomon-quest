import { useState } from 'react';
import { CATEGORY_LABELS, type CategoryId } from '../../config/areas';
import { hpOf, MID_BOSS_MINUTES, type BattleRecord } from '../../domain/battle';
import type { LessonPlan } from '../../domain/lesson';
import type { MapGroup } from '../../domain/map';
import type { Library } from '../data';

interface Props {
  group: MapGroup;
  lib: Library;
  battles: BattleRecord[];
  onBack: () => void;
  onFight: () => void;
  onTrain: (plan: LessonPlan) => void;
  onResult: (battleId: string) => void;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** 中ボスの入口: 説明、挑戦・飛び級・再戦、修行リスト、これまでの戦い。 */
export function BossIntro({ group, lib, battles, onBack, onFight, onTrain, onResult }: Props) {
  const [skipAsk, setSkipAsk] = useState(false);
  const label = CATEGORY_LABELS[group.groupId as CategoryId];
  const ids = lib.midBoss.get(group.groupId) ?? [];
  const max = ids.reduce((s, id) => s + (lib.byId.get(id)?.points ?? 0), 0);
  const s = group.boss.status;
  const history = battles
    .filter((b) => b.targetId === group.groupId && b.finishedAt)
    .sort((a, b) => (b.finishedAt as string).localeCompare(a.finishedAt as string));

  return (
    <main className="app boss-intro">
      <header className="home-head">
        <h1>中ボス: {label}</h1>
        <button type="button" className="btn ghost" onClick={onBack}>
          戻る
        </button>
      </header>
      <p className="boss-rule">
        {ids.length} 問 ・ {MID_BOSS_MINUTES} 分 ・ {max} 点中 {hpOf(max)} 点で勝利
      </p>
      <ul className="meta-list">
        <li>戦闘中は正誤と解説を出しません。終わったらまとめて見せます。</li>
        <li>中断できますが、制限時間は進みます。時間切れになると、そこまでの答えで提出します。</li>
      </ul>

      {s.kind === 'won' && <p className="notice ok-note">撃破しました。この中ボスの問題は通常戦に出ます。</p>}

      {s.kind === 'lost' && (
        <section>
          <h2>修行リスト</h2>
          {s.training.length > 0 ? (
            <>
              <p>
                あと {s.training.length} 問（正解済み {s.cleared.length}{' '}
                問）。1回ずつ正解すると、翌日から再戦できます。
              </p>
              <button
                type="button"
                className="btn primary big"
                onClick={() => onTrain({ kind: 'review', questionIds: s.training })}
              >
                修行する（{s.training.length} 問）
              </button>
            </>
          ) : s.canRematch ? (
            <p>修行を終えました。再戦できます。</p>
          ) : (
            <p>修行を終えました。翌日（午前4時以降）から再戦できます。</p>
          )}
        </section>
      )}

      <div className="continue">
        {s.kind === 'none' && group.boss.unlocked && (
          <button type="button" className="btn primary big" onClick={onFight}>
            挑戦する
          </button>
        )}
        {s.kind === 'none' && !group.boss.unlocked && !skipAsk && (
          <>
            <p>練習用の問題の8割に答えると解放されます（あと {group.boss.toUnlock} 問）。</p>
            <button type="button" className="btn ghost" onClick={() => setSkipAsk(true)}>
              飛び級で挑戦する
            </button>
          </>
        )}
        {s.kind === 'none' && !group.boss.unlocked && skipAsk && (
          <>
            <p>練習が終わっていなくても挑戦します。負けたら修行リストができます。</p>
            <button type="button" className="btn primary big" onClick={onFight}>
              飛び級で挑戦する
            </button>
          </>
        )}
        {s.kind === 'lost' && s.canRematch && (
          <button type="button" className="btn primary big" onClick={onFight}>
            再戦する
          </button>
        )}
      </div>

      {history.length > 0 && (
        <section>
          <h2>これまでの戦い</h2>
          <ul className="history">
            {history.map((b) => {
              const sc = Object.values(b.scoreBySubject).reduce(
                (a, x) => ({ got: a.got + x.got, max: a.max + x.max }),
                { got: 0, max: 0 },
              );
              return (
                <li key={b.id}>
                  <button type="button" className="btn ghost wide" onClick={() => onResult(b.id)}>
                    <span>{when(b.finishedAt as string)}</span>
                    <span>
                      {sc.got}/{sc.max} 点 {b.won ? '勝ち' : '負け'}
                    </span>
                    <span className="badge">{b.isRematch ? '再戦' : '初見'}</span>
                    {b.timedOut && <span className="badge">時間切れ</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
