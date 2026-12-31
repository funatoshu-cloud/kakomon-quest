import type { MilestoneState, Title, Xp } from '../../domain/rewards';

interface Props {
  xp: Xp;
  titles: Title[];
  milestones: MilestoneState[];
  onBack: () => void;
}

const md = (day: string) => {
  const [, m, d] = day.split('-');
  return `${Number(m)}月${Number(d)}日`;
};

/** 記録: レベルと経験値、称号、マイルストーン（PLAN.md §3「報酬」「マイルストーン」）。 */
export function Records({ xp, titles, milestones, onBack }: Props) {
  return (
    <main className="app records">
      <header className="home-head">
        <h1>記録</h1>
        <button type="button" className="btn ghost" onClick={onBack}>
          戻る
        </button>
      </header>

      <section>
        <h2>レベル {xp.level}</h2>
        <p>
          経験値 {xp.total}（次のレベルまで {xp.toNext}）・ 今日 +{xp.today}
        </p>
        <p className="meta">経験値は、初めて正解した問題と、期限が来た復習の正解だけに付きます。</p>
      </section>

      <section>
        <h2>称号（{titles.length}）</h2>
        {titles.length === 0 ? (
          <p className="meta">ボスを撃破すると称号が付きます。大ボスは9割以上で金の称号です。</p>
        ) : (
          <ul className="titles">
            {titles.map((t) => (
              <li key={t.targetId} className={t.gold ? 'gold' : ''}>
                <span aria-hidden="true">{t.gold ? '🥇' : '🏅'}</span> {t.name} 撃破
                <small>
                  {md(t.wonAt.slice(0, 10))} ・ 最高 {Math.round(t.best * 100)}%{t.gold ? ' ・ 金' : ''}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>マイルストーン</h2>
        <ol className="milestones">
          {milestones.map((m) => (
            <li key={m.label} className={m.done ? 'done' : m.overdue ? 'overdue' : ''}>
              <span className="when">{md(m.due)}</span>
              <span>{m.label}</span>
              <small>{m.done ? '達成' : m.overdue ? '期限を過ぎました' : ''}</small>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
