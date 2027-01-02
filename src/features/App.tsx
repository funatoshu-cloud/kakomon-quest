import { useLiveQuery } from 'dexie-react-hooks';
import { Mascot } from './Mascot';
import { useEffect, useRef, useState } from 'react';
import { EXAM_DAY } from '../config/exam';
import { db } from '../db/db';
import { clearSession, getMeta, keyResolver, loadSession } from '../db/repo';
import { dayKey } from '../domain/day';
import type { LessonPlan } from '../domain/lesson';
import { areaOfTarget, buildAreaBosses } from '../domain/areaBoss';
import { buildMap } from '../domain/map';
import { milestonesOf, titlesOf, xpOf } from '../domain/rewards';
import { DEFAULT_DAILY_GOAL, lessonDays, lessonsToday, openBattle, streakOf } from '../domain/progress';
import type { LessonSession } from '../domain/session';
import { replay } from '../domain/srs';
import { BattleResult } from './boss/BattleResult';
import { BattleScreen } from './boss/BattleScreen';
import { BossIntro } from './boss/BossIntro';
import { areaBossView, midBossView, type BossView } from './boss/views';
import { beginAreaBoss, beginMidBoss } from './boss/start';
import { Records } from './home/Records';
import { bootstrap, loadLibrary, type Library, type LessonSize } from './data';
import { FuriganaProvider } from './Furigana';
import { Home } from './home/Home';
import { beginLesson } from './lesson/start';
import { LessonScreen } from './lesson/LessonScreen';
import { Settings } from './settings/Settings';
import { Transition, type Fx } from './Transition';
import { gateOf } from './bossArt';
import { CATEGORY_LABELS } from '../config/areas';

type Screen =
  | { name: 'home' }
  | { name: 'settings' }
  | { name: 'records' }
  | { name: 'lesson'; session: LessonSession; back?: string }
  | { name: 'done'; session: LessonSession; back?: string }
  | { name: 'boss'; targetId: string }
  | { name: 'battle'; battleId: string }
  | { name: 'battleResult'; battleId: string };

export function App() {
  const [ready, setReady] = useState(false);
  const [lib, setLib] = useState<Library | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [rev, setRev] = useState(0);
  const [fx, setFx] = useState<Fx | null>(null);
  const afterFx = useRef<(() => void) | null>(null);
  const endFx = () => {
    const then = afterFx.current;
    afterFx.current = null;
    setFx(null);
    then?.();
  };

  useEffect(() => {
    void bootstrap().then(() => setReady(true));
  }, []);
  useEffect(() => {
    if (ready) void loadLibrary().then(setLib);
  }, [ready, rev]);

  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const battles = useLiveQuery(() => db.battles.toArray(), []);
  const log = useLiveQuery(() => db.lessonLog.toArray(), []);
  const drafts = useLiveQuery(() => db.battleDrafts.toArray(), []);
  const resumable = useLiveQuery(() => loadSession(), [screen.name]);
  const size = useLiveQuery(() => getMeta<LessonSize>('lessonSize', 3), [rev]) ?? 3;
  const goal =
    useLiveQuery(() => getMeta<number>('dailyGoal', DEFAULT_DAILY_GOAL), [rev]) ?? DEFAULT_DAILY_GOAL;

  if (!lib || !attempts || !battles || !log || !drafts)
    return <main className="app loading">読み込み中…</main>;

  const now = new Date();
  const today = dayKey(now);
  const states = replay(attempts, EXAM_DAY, keyResolver(lib.byId), lib.focus.keys);
  const map = buildMap({
    pool: lib.lessonPool,
    midBoss: lib.midBoss,
    voidIds: lib.voidIds,
    states,
    battles,
    attempts,
    today,
  });
  const areaBosses = buildAreaBosses({
    map,
    areaBoss: lib.areaBoss,
    pointsOf: (id) => lib.byId.get(id)?.points ?? 0,
    battles,
    attempts,
    today,
    voidIds: lib.voidIds,
  });
  const keyOf = keyResolver(lib.byId);
  const xp = xpOf(attempts, EXAM_DAY, today, keyOf, lib.focus.keys);
  const open = openBattle(battles);
  const home = () => setScreen({ name: 'home' });
  const viewOf = (targetId: string): BossView | null => {
    const area = areaOfTarget(targetId);
    if (area) {
      const b = areaBosses.find((x) => x.areaId === area);
      return b ? areaBossView(b) : null;
    }
    const g = map.find((x) => x.groupId === targetId);
    return g ? midBossView(g, lib) : null;
  };

  const start = async (plan: LessonPlan, back?: string) => {
    if (plan.questionIds.length === 0) return;
    const session = await beginLesson(plan, lib, new Date());
    setScreen({ name: 'lesson', session, ...(back ? { back } : {}) });
    setFx({
      kind: 'takeoff',
      line: plan.kind === 'group' ? `${CATEGORY_LABELS[plan.groupId]}行き` : '復習便',
    });
  };

  const body = (() => {
    switch (screen.name) {
      case 'settings':
        return <Settings size={size} goal={goal} onBack={home} onChanged={() => setRev((r) => r + 1)} />;
      case 'records':
        return (
          <Records
            xp={xp}
            titles={titlesOf(battles)}
            milestones={milestonesOf(battles, today)}
            onBack={home}
          />
        );
      case 'lesson':
        return (
          <FuriganaProvider dict={lib.dict}>
            <LessonScreen
              key={screen.session.id}
              initial={screen.session}
              lib={lib}
              onExit={home}
              onFinish={(s) => {
                setScreen({ name: 'done', session: s, ...(screen.back ? { back: screen.back } : {}) });
                setFx({ kind: 'landing' });
              }}
            />
          </FuriganaProvider>
        );
      case 'done': {
        const back = screen.back;
        return (
          <main className="app done">
            <Mascot key={fx ? 'wait' : 'go'} mood="cheer" width={220} stamp={{ label: '到着' }} />
            <h1>レッスン完了</h1>
            <p>
              {screen.session.questionIds.length} 問 ・ 間違い {screen.session.wrongCount} 回
            </p>
            <p className="meta">
              今日 {lessonsToday(log, today)}/{goal} レッスン ・ {streakOf(lessonDays(log), today).current}{' '}
              日連続
            </p>
            <div className="footer-bar">
              <button
                type="button"
                className="btn primary"
                onClick={() => setScreen(back ? { name: 'boss', targetId: back } : { name: 'home' })}
              >
                {back ? (areaOfTarget(back) ? '大ボスへ' : '中ボスへ') : 'ホームへ'}
              </button>
            </div>
          </main>
        );
      }
      case 'boss': {
        const view = viewOf(screen.targetId);
        if (!view) return null;
        const area = areaOfTarget(view.targetId);
        const areaBoss = areaBosses.find((x) => x.areaId === area);
        return (
          <BossIntro
            view={view}
            lib={lib}
            battles={battles}
            onBack={home}
            onFight={() => {
              // 出発案内を見せてから戦いを始める（制限時間は案内の後から数える）
              afterFx.current = () =>
                void (
                  areaBoss
                    ? beginAreaBoss(areaBoss, lib, battles, new Date())
                    : beginMidBoss(view.targetId, lib, battles, new Date())
                ).then((b) => setScreen({ name: 'battle', battleId: b.id }));
              setFx({ kind: 'boarding', gate: gateOf(view.kind, view.targetId), title: view.title });
            }}
            onTrain={(plan) => void start(plan, view.targetId)}
            onResult={(battleId) => setScreen({ name: 'battleResult', battleId })}
          />
        );
      }
      case 'battle': {
        const battle = battles.find((b) => b.id === screen.battleId);
        const draft = drafts.find((d) => d.battleId === screen.battleId);
        if (battle?.finishedAt) {
          // 別の画面で提出済み（時間切れなど）。結果を見せる
          return (
            <FuriganaProvider dict={lib.dict}>
              <BattleResult
                battle={battle}
                attempts={attempts}
                lib={lib}
                onHome={home}
                onBoss={() => setScreen({ name: 'boss', targetId: battle.targetId })}
              />
            </FuriganaProvider>
          );
        }
        if (!battle || !draft) return null;
        return (
          <FuriganaProvider dict={lib.dict}>
            <BattleScreen
              key={battle.id}
              battle={battle}
              initialDraft={draft}
              lib={lib}
              onPause={home}
              onFinished={(battleId) => {
                setRev((r) => r + 1);
                setScreen({ name: 'battleResult', battleId });
              }}
            />
          </FuriganaProvider>
        );
      }
      case 'battleResult': {
        const battle = battles.find((b) => b.id === screen.battleId);
        if (!battle?.finishedAt) return null;
        return (
          <FuriganaProvider dict={lib.dict}>
            <BattleResult
              battle={battle}
              attempts={attempts}
              lib={lib}
              onHome={home}
              onBoss={() => setScreen({ name: 'boss', targetId: battle.targetId })}
            />
          </FuriganaProvider>
        );
      }
      default:
        return (
          <Home
            lib={lib}
            states={states}
            map={map}
            areaBosses={areaBosses}
            xp={xp}
            today={today}
            size={size}
            streak={streakOf(lessonDays(log), today)}
            lessonsToday={lessonsToday(log, today)}
            goal={goal}
            {...(resumable ? { resumable } : {})}
            {...(open ? { openBattle: open } : {})}
            onResume={() => {
              if (!resumable) return;
              // 回答前の問題は表示時刻を今に直す
              const s = resumable.pending ? resumable : { ...resumable, shownAt: new Date().toISOString() };
              if (lib.byId.has(s.queue[0] ?? '')) setScreen({ name: 'lesson', session: s });
              else void clearSession();
            }}
            onResumeBattle={() => open && setScreen({ name: 'battle', battleId: open.id })}
            onStart={(p) => void start(p)}
            onBoss={(targetId) => setScreen({ name: 'boss', targetId })}
            onSettings={() => setScreen({ name: 'settings' })}
            onRecords={() => setScreen({ name: 'records' })}
          />
        );
    }
  })();

  return (
    <>
      {body}
      {fx && <Transition fx={fx} onDone={endFx} />}
    </>
  );
}
