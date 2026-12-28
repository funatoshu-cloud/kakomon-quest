import { CATEGORY_LABELS } from '../../config/areas';
import { EXAM_DAY } from '../../config/exam';
import { daysBetween, type DayKey } from '../../domain/day';
import { groupLesson, progressByGroup, recommend, reviewLesson, type LessonPlan } from '../../domain/lesson';
import type { LessonSession } from '../../domain/session';
import type { ReviewState } from '../../domain/srs';
import type { Library, LessonSize } from '../data';

interface Props {
  lib: Library;
  states: Map<string, ReviewState>;
  today: DayKey;
  todayCount: number;
  size: LessonSize;
  resumable?: LessonSession;
  onResume: () => void;
  onStart: (plan: LessonPlan) => void;
  onSettings: () => void;
}

export function Home({
  lib,
  states,
  today,
  todayCount,
  size,
  resumable,
  onResume,
  onStart,
  onSettings,
}: Props) {
  const plan = recommend(lib.lessonPool, states, today, size);
  const groups = progressByGroup(lib.lessonPool, states, today).filter((g) => g.total > 0);
  const review = reviewLesson(lib.lessonPool, states, today, size);
  const dueTotal = groups.reduce((s, g) => s + g.due, 0);
  const daysLeft = daysBetween(today, EXAM_DAY);

  return (
    <main className="app home">
      <header className="home-head">
        <div>
          <h1>過去問クエスト</h1>
          <p className="meta">
            試験まで {daysLeft} 日 ・ 今日 {todayCount} 問
          </p>
        </div>
        <button type="button" className="btn ghost" onClick={onSettings}>
          設定
        </button>
      </header>

      {!lib.hasPast && (
        <p className="notice">自作のサンプル問題で動いています。過去問は「設定」から読み込みます。</p>
      )}

      <div className="continue">
        {resumable ? (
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

      {dueTotal > 0 && !resumable && (
        <button type="button" className="btn review" onClick={() => onStart(review)}>
          復習レッスン（期限 {dueTotal} 問）
        </button>
      )}

      <ol className="path" aria-label="グループ">
        {groups.map((g) => {
          const crowns = g.total
            ? Math.floor(
                (3 *
                  [...states.entries()].filter(
                    ([id, s]) =>
                      s.box >= 3 && lib.lessonPool.some((q) => q.id === id && q.category === g.groupId),
                  ).length) /
                  g.total,
              )
            : 0;
          return (
            <li key={g.groupId}>
              <button
                type="button"
                className="node"
                disabled={!!resumable}
                onClick={() => onStart(groupLesson(g.groupId, lib.lessonPool, states, today, size))}
              >
                <span className="node-title">{CATEGORY_LABELS[g.groupId]}</span>
                <span className="node-meta">
                  {g.answered}/{g.total} 問{g.due > 0 && ` ・ 復習 ${g.due}`}
                  <span aria-label={`王冠 ${crowns}`}> {'♛'.repeat(crowns)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
