import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { EXAM_DAY } from '../config/exam';
import { db } from '../db/db';
import { clearSession, getMeta, keyResolver, loadSession } from '../db/repo';
import { dayKey } from '../domain/day';
import type { LessonPlan } from '../domain/lesson';
import type { LessonSession } from '../domain/session';
import { replay } from '../domain/srs';
import { bootstrap, loadLibrary, type Library, type LessonSize } from './data';
import { FuriganaProvider } from './Furigana';
import { Home } from './home/Home';
import { beginLesson } from './lesson/start';
import { LessonScreen } from './lesson/LessonScreen';
import { Settings } from './settings/Settings';

type Screen =
  | { name: 'home' }
  | { name: 'settings' }
  | { name: 'lesson'; session: LessonSession }
  | { name: 'done'; session: LessonSession };

export function App() {
  const [ready, setReady] = useState(false);
  const [lib, setLib] = useState<Library | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [rev, setRev] = useState(0);

  useEffect(() => {
    void bootstrap().then(() => setReady(true));
  }, []);
  useEffect(() => {
    if (ready) void loadLibrary().then(setLib);
  }, [ready, rev]);

  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const resumable = useLiveQuery(() => loadSession(), [screen.name]);
  const size = useLiveQuery(() => getMeta<LessonSize>('lessonSize', 3), [rev]) ?? 3;

  if (!lib || !attempts) return <main className="app loading">読み込み中…</main>;

  const now = new Date();
  const today = dayKey(now);
  const states = replay(attempts, EXAM_DAY, keyResolver(lib.byId));
  const todayCount = attempts.filter((a) => !a.battleId && dayKey(new Date(a.answeredAt)) === today).length;

  const start = async (plan: LessonPlan) => {
    if (plan.questionIds.length === 0) return;
    setScreen({ name: 'lesson', session: await beginLesson(plan, lib, new Date()) });
  };

  switch (screen.name) {
    case 'settings':
      return (
        <Settings
          size={size}
          onBack={() => setScreen({ name: 'home' })}
          onChanged={() => setRev((r) => r + 1)}
        />
      );
    case 'lesson':
      return (
        <FuriganaProvider dict={lib.dict}>
          <LessonScreen
            key={screen.session.id}
            initial={screen.session}
            lib={lib}
            onExit={() => setScreen({ name: 'home' })}
            onFinish={(s) => setScreen({ name: 'done', session: s })}
          />
        </FuriganaProvider>
      );
    case 'done':
      return (
        <main className="app done">
          <h1>レッスン完了</h1>
          <p>
            {screen.session.questionIds.length} 問 ・ 間違い {screen.session.wrongCount} 回
          </p>
          <p className="meta">今日 {todayCount} 問</p>
          <div className="footer-bar">
            <button type="button" className="btn primary" onClick={() => setScreen({ name: 'home' })}>
              ホームへ
            </button>
          </div>
        </main>
      );
    default:
      return (
        <Home
          lib={lib}
          states={states}
          today={today}
          todayCount={todayCount}
          size={size}
          {...(resumable ? { resumable } : {})}
          onResume={() => {
            if (!resumable) return;
            // 回答前の問題は表示時刻を今に直す
            const s = resumable.pending ? resumable : { ...resumable, shownAt: new Date().toISOString() };
            if (lib.byId.has(s.queue[0] ?? '')) setScreen({ name: 'lesson', session: s });
            else void clearSession();
          }}
          onStart={(p) => void start(p)}
          onSettings={() => setScreen({ name: 'settings' })}
        />
      );
  }
}
