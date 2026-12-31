import { useEffect, useRef } from 'react';
import { AREAS, CATEGORY_LABELS } from '../../config/areas';
import { EXAM_DAY } from '../../config/exam';
import { areaTargetId, type AreaBoss } from '../../domain/areaBoss';
import type { BattleRecord } from '../../domain/battle';
import { daysBetween, type DayKey } from '../../domain/day';
import { progressByGroup, recommend, reviewLesson, type LessonPlan } from '../../domain/lesson';
import { currentCircle, nextBoss, type MapGroup } from '../../domain/map';
import type { BossStatus, Streak } from '../../domain/progress';
import { bossName, type Xp } from '../../domain/rewards';
import type { LessonSession } from '../../domain/session';
import type { ReviewState } from '../../domain/srs';
import type { Library, LessonSize } from '../data';

interface Props {
  lib: Library;
  states: Map<string, ReviewState>;
  map: MapGroup[];
  areaBosses: AreaBoss[];
  xp: Xp;
  today: DayKey;
  size: LessonSize;
  streak: Streak;
  lessonsToday: number;
  goal: number;
  resumable?: LessonSession;
  openBattle?: BattleRecord;
  onResume: () => void;
  onResumeBattle: () => void;
  onStart: (plan: LessonPlan) => void;
  onBoss: (targetId: string) => void;
  onSettings: () => void;
  onRecords: () => void;
}

const crownText = (n: number) => (n > 0 ? '♛'.repeat(n) : '');

export function Home({
  lib,
  states,
  map,
  areaBosses,
  xp,
  today,
  size,
  streak,
  lessonsToday,
  goal,
  resumable,
  openBattle,
  onResume,
  onResumeBattle,
  onStart,
  onBoss,
  onSettings,
  onRecords,
}: Props) {
  const plan = recommend(lib.lessonPool, states, today, size);
  const review = reviewLesson(lib.lessonPool, states, today, size);
  const dueTotal = progressByGroup(lib.lessonPool, states, today).reduce((s, g) => s + g.due, 0);
  const daysLeft = daysBetween(today, EXAM_DAY);
  const cur = currentCircle(map);
  const boss = nextBoss(map);
  const busy = !!resumable || !!openBattle;
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'center' });
  }, []);

  return (
    <main className="app home">
      <header className="home-head">
        <div>
          <h1>過去問クエスト</h1>
          <p className="meta">試験まで {daysLeft} 日</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn ghost" onClick={onRecords}>
            記録
          </button>
          <button type="button" className="btn ghost" onClick={onSettings}>
            設定
          </button>
        </div>
      </header>

      <ul className="stats" aria-label="今日の記録">
        <li>
          <b>Lv {xp.level}</b>
          <small>今日 +{xp.today} XP</small>
        </li>
        <li>
          <b>{streak.current}</b> 日連続
          <small>最長 {streak.best} 日</small>
        </li>
        <li className={lessonsToday >= goal ? 'met' : ''}>
          <b>
            {lessonsToday}/{goal}
          </b>{' '}
          レッスン
          <small>{lessonsToday >= goal ? '今日の目標達成' : '今日の目標'}</small>
        </li>
        {boss && (
          <li>
            <b>{boss.boss.unlocked ? '挑戦可' : `あと ${boss.boss.toUnlock} 問`}</b>
            <small>中ボス {CATEGORY_LABELS[boss.groupId]}</small>
          </li>
        )}
      </ul>

      {!lib.hasPast && (
        <p className="notice">自作のサンプル問題で動いています。過去問は「設定」から読み込みます。</p>
      )}

      <div className="continue">
        {openBattle ? (
          <button type="button" className="btn primary big" onClick={onResumeBattle}>
            {openBattle.kind === 'areaBoss' ? '大ボス' : '中ボス'}戦の続き
            <small>{bossName(openBattle.kind, openBattle.targetId)}</small>
          </button>
        ) : resumable ? (
          <button type="button" className="btn primary big" onClick={onResume}>
            続きから（{resumable.done.length}/{resumable.questionIds.length}）
          </button>
        ) : plan && plan.questionIds.length > 0 ? (
          <button type="button" className="btn primary big" onClick={() => onStart(plan)}>
            続ける
            <small>
              {plan.kind === 'review'
                ? `復習 ${plan.questionIds.length} 問`
                : `${CATEGORY_LABELS[plan.groupId]} ${plan.questionIds.length} 問`}
            </small>
          </button>
        ) : (
          <p>出せる問題がありません。</p>
        )}
      </div>

      {dueTotal > 0 && !busy && (
        <button type="button" className="btn review" onClick={() => onStart(review)}>
          復習レッスン（期限 {dueTotal} 問）
        </button>
      )}

      <nav aria-label="地図">
        {AREAS.map((area) => {
          const groups = map.filter(
            (g) => g.areaId === area.id && (g.circles.length > 0 || g.boss.questionCount > 0),
          );
          const ab = areaBosses.find((b) => b.areaId === area.id);
          if (groups.length === 0 && !ab?.questionIds.length) return null;
          return (
            <section key={area.id} className="area">
              <h2>{area.name}</h2>
              {groups.map((g) => (
                <div key={g.groupId} className="stage">
                  <h3>{CATEGORY_LABELS[g.groupId]}</h3>
                  <ol className="road">
                    {g.circles.map((c) => {
                      const isHere = cur?.groupId === g.groupId && cur.index === c.index;
                      return (
                        <li key={c.index} ref={isHere ? here : undefined} className={isHere ? 'here' : ''}>
                          <button
                            type="button"
                            className={`dot crowns-${c.crowns}`}
                            disabled={busy}
                            aria-label={`${CATEGORY_LABELS[g.groupId]} レッスン ${c.index + 1}、王冠 ${c.crowns}${isHere ? '、今のレッスン' : ''}`}
                            onClick={() =>
                              onStart({ kind: 'group', groupId: g.groupId, questionIds: c.questionIds })
                            }
                          >
                            {c.index + 1}
                          </button>
                          <span className="crowns" aria-hidden="true">
                            {crownText(c.crowns)}
                          </span>
                        </li>
                      );
                    })}
                    <li className="boss-slot">
                      <button
                        type="button"
                        className={`dot boss ${g.boss.status.kind}`}
                        disabled={busy || g.boss.questionCount === 0}
                        onClick={() => onBoss(g.groupId)}
                      >
                        <span className="boss-title">中ボス</span>
                        <small>{bossLabel(g)}</small>
                      </button>
                    </li>
                  </ol>
                </div>
              ))}
              {ab && (
                <div className="area-boss">
                  <button
                    type="button"
                    className={`dot boss big-boss ${ab.status.kind}`}
                    disabled={busy || ab.questionIds.length === 0}
                    onClick={() => onBoss(areaTargetId(ab.areaId))}
                  >
                    <span className="boss-title">大ボス</span>
                    <span>{ab.name}</span>
                    <small>{areaBossLabel(ab)}</small>
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </nav>
    </main>
  );
}

function statusLabel(s: BossStatus): string | null {
  if (s.kind === 'won') return '撃破';
  if (s.kind === 'lost')
    return s.canRematch ? '再戦できる' : s.training.length ? `修行 ${s.training.length}` : '明日再戦';
  return null;
}

function bossLabel(g: MapGroup): string {
  if (g.boss.questionCount === 0) return '準備中';
  return statusLabel(g.boss.status) ?? (g.boss.unlocked ? '挑戦できる' : `あと ${g.boss.toUnlock} 問`);
}

function areaBossLabel(b: AreaBoss): string {
  if (b.questionIds.length === 0) return '準備中';
  return statusLabel(b.status) ?? (b.unlocked ? '挑戦できる' : `中ボス あと ${b.midBossesLeft} 体`);
}
