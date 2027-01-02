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
import { BrandMark, Plane, Stamp } from '../icons';
import { Mascot } from '../Mascot';
import { AreaScene, Sky } from '../Scenery';
import { Boss } from '../Boss';
import { bossArtOf } from '../bossArt';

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

/** ホームの一言。状況だけで決める（乱数を使わない） */
function greeting(done: number, goal: number, streak: number, due: number): string {
  if (done >= goal) return '今日の目標は達成。おつかれさま。';
  if (due > 0) return `復習が ${due} 問あります。まずはそこから。`;
  if (streak > 0) return `${streak} 日連続。今日も出発しよう。`;
  return 'さあ、出発しよう。';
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
      <Sky />
      <header className="home-head">
        <div className="brand">
          <BrandMark />
          <h1>旅パス</h1>
          <span className="brand-en" lang="en">
            TabiPass
          </span>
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

      <p className="countdown">
        <Plane size={16} angle={-20} />
        出発（試験）まで <b>{daysLeft}</b> 日
      </p>

      <div className="mascot-row">
        <Mascot mood="idle" width={110} />
        <p className="bubble">{greeting(lessonsToday, goal, streak.current, dueTotal)}</p>
      </div>

      <ul className="stats" aria-label="今日の記録">
        <li>
          <b>Lv {xp.level}</b>
          <small>今日 +{xp.today} XP</small>
        </li>
        <li className="streak">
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
          <Ticket
            label="搭乗中"
            title={`${openBattle.kind === 'areaBoss' ? '大ボス' : '中ボス'}戦の続き`}
            sub={bossName(openBattle.kind, openBattle.targetId)}
            action="再開"
            onClick={onResumeBattle}
          />
        ) : resumable ? (
          <Ticket
            label="搭乗中"
            title={`続きから（${resumable.done.length}/${resumable.questionIds.length}）`}
            action="再開"
            onClick={onResume}
          />
        ) : plan && plan.questionIds.length > 0 ? (
          <Ticket
            label="次のフライト"
            title={plan.kind === 'review' ? '復習' : CATEGORY_LABELS[plan.groupId]}
            sub={`${plan.questionIds.length} 問`}
            action="続ける"
            onClick={() => onStart(plan)}
          />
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
              <h2>
                <span>{area.name}</span>
                <AreaScene area={area.id} />
              </h2>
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
                            {c.crowns > 0 && (
                              <span className="dot-stamp">
                                <Stamp size={26} />
                              </span>
                            )}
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
                        <Boss
                          art={bossArtOf('midBoss', g.groupId)}
                          mood={g.boss.status.kind === 'won' ? 'beaten' : 'ready'}
                          width={40}
                        />
                        <span className="boss-title">中ボス</span>
                        <small>{bossLabel(g)}</small>
                        {g.boss.status.kind === 'won' && (
                          <span className="dot-stamp">
                            <Stamp size={32} />
                          </span>
                        )}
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
                    <Boss art="tower" mood={ab.status.kind === 'won' ? 'beaten' : 'ready'} width={46} />
                    <span className="boss-title">大ボス</span>
                    <span>{ab.name}</span>
                    <small>{areaBossLabel(ab)}</small>
                    {ab.status.kind === 'won' && (
                      <span className="dot-stamp">
                        <Stamp size={44} text="合" />
                      </span>
                    )}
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

/** 続けるボタン: 搭乗券の形。左に行き先、右の半券に動作 */
function Ticket(props: { label: string; title: string; sub?: string; action: string; onClick: () => void }) {
  return (
    <button type="button" className="ticket" onClick={props.onClick}>
      <span className="ticket-main">
        <small>{props.label}</small>
        <b>{props.title}</b>
        {props.sub && <small>{props.sub}</small>}
      </span>
      <span className="ticket-stub">
        <Plane size={24} angle={-20} />
        {props.action}
      </span>
    </button>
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
