import { useState } from 'react';
import { exportBackup, restoreBackup, type RestoreResult } from '../../db/backup';
import { db } from '../../db/db';
import { DAILY_GOALS } from '../../domain/progress';
import { importJson, setMeta, type ImportResult } from '../../db/repo';
import { LESSON_SIZES, type LessonSize } from '../data';

interface FilesResult {
  /** 読み込めたファイルの数 */
  files: number;
  added: number;
  updated: number;
  failed: { name: string; errors: string[] }[];
}

interface Props {
  size: LessonSize;
  goal: number;
  onBack: () => void;
  onChanged: () => void;
}

export function Settings({ size, goal, onBack, onChanged }: Props) {
  const [result, setResult] = useState<FilesResult | null>(null);
  const [busy, setBusy] = useState(false);

  /** 選んだファイルを順に読み込む。1つが失敗しても残りは読み込む */
  const onFiles = async (list: FileList | null) => {
    const files = list ? [...list] : [];
    if (!files.length) return;
    setBusy(true);
    const total: FilesResult = { files: 0, added: 0, updated: 0, failed: [] };
    for (const file of files) {
      let r: ImportResult;
      try {
        r = await importJson(await file.text());
      } catch {
        r = { ok: false, added: 0, updated: 0, errors: ['ファイルを読めませんでした'] };
      }
      if (r.ok) {
        total.files += 1;
        total.added += r.added;
        total.updated += r.updated;
      } else total.failed.push({ name: file.name, errors: r.errors });
    }
    setResult(total);
    if (total.files) onChanged();
    setBusy(false);
  };

  return (
    <main className="app settings">
      <header className="home-head">
        <h1>設定</h1>
        <button type="button" className="btn ghost" onClick={onBack}>
          戻る
        </button>
      </header>

      <section>
        <h2>問題の読み込み</h2>
        <p className="meta">
          validate で作った JSON を選びます（まとめて選べます）。同じ ID
          の問題は上書きし、回答の記録は残します。
        </p>
        <label className="btn file">
          {busy ? '読み込み中…' : 'ファイルを選ぶ'}
          <input
            type="file"
            accept="application/json,.json"
            multiple
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
        {result && result.files > 0 && (
          <p role="status">
            {result.files + result.failed.length > 1 ? `${result.files} ファイルを` : ''}
            読み込みました（新規 {result.added} 問、更新 {result.updated} 問）
          </p>
        )}
        {result && result.failed.length > 0 && (
          <div role="alert" className="error">
            <p>
              読み込めませんでした{result.failed.length > 1 ? `（${result.failed.length} ファイル）` : ''}。
            </p>
            <ul>
              {result.failed.flatMap((f) =>
                f.errors.slice(0, 10).map((e, i) => (
                  <li key={`${f.name}-${i}`}>
                    {result.files + result.failed.length > 1 ? `${f.name}: ` : ''}
                    {e}
                  </li>
                )),
              )}
            </ul>
          </div>
        )}
      </section>

      <section>
        <h2>1レッスンの問題数</h2>
        <div className="segmented" role="radiogroup" aria-label="1レッスンの問題数">
          {LESSON_SIZES.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={n === size}
              className={`btn ${n === size ? 'primary' : 'ghost'}`}
              onClick={() => void setMeta('lessonSize', n).then(onChanged)}
            >
              {n} 問
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>1日の目標</h2>
        <div className="segmented" role="radiogroup" aria-label="1日の目標">
          {DAILY_GOALS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={n === goal}
              className={`btn ${n === goal ? 'primary' : 'ghost'}`}
              onClick={() => void setMeta('dailyGoal', n).then(onChanged)}
            >
              {n} レッスン
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>バックアップと復元</h2>
        <Backup onChanged={onChanged} />
      </section>

      <section>
        <h2>保存の状態</h2>
        <StorageInfo />
      </section>
    </main>
  );
}

function StorageInfo() {
  const [info, setInfo] = useState<string>('');
  return (
    <>
      <button
        type="button"
        className="btn ghost"
        onClick={() =>
          void (async () => {
            const [q, a] = await Promise.all([db.questions.count(), db.attempts.count()]);
            const persisted = (await navigator.storage?.persisted?.()) ?? false;
            setInfo(`問題 ${q} 問、回答 ${a} 件、永続化 ${persisted ? 'あり' : 'なし'}`);
          })()
        }
      >
        確認する
      </button>
      {info && <p role="status">{info}</p>}
    </>
  );
}

function Backup({ onChanged }: { onChanged: () => void }) {
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [saved, setSaved] = useState('');

  const save = async () => {
    const now = new Date();
    const data = await exportBackup(now);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `kakomon-quest-backup-${now.toISOString().slice(0, 10)}.json`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setSaved(`書き出しました（回答 ${data.attempts.length} 件、ボス戦 ${data.battles.length} 件）`);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const r = await restoreBackup(await file.text());
    setResult(r);
    if (r.ok) onChanged();
  };

  return (
    <>
      <p className="meta">
        回答、ボス戦、レッスンの記録、設定を書き出します。問題は含みません。復元は記録を追加するだけで、端末の記録は消しません。
      </p>
      <div className="row">
        <button type="button" className="btn ghost" onClick={() => void save()}>
          書き出す
        </button>
        <label className="btn file">
          復元する
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
      </div>
      {saved && <p role="status">{saved}</p>}
      {result?.ok && (
        <p role="status">
          復元しました（回答 {result.added.attempts} 件、ボス戦 {result.added.battles} 件、レッスン{' '}
          {result.added.lessonLog} 件を追加）
        </p>
      )}
      {result && !result.ok && (
        <div role="alert" className="error">
          <p>復元できませんでした。</p>
          <ul>
            {result.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
