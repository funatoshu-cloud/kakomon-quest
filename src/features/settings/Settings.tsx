import { useState } from 'react';
import { db } from '../../db/db';
import { importJson, setMeta, type ImportResult } from '../../db/repo';
import { LESSON_SIZES, type LessonSize } from '../data';

interface Props {
  size: LessonSize;
  onBack: () => void;
  onChanged: () => void;
}

export function Settings({ size, onBack, onChanged }: Props) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const r = await importJson(await file.text());
      setResult(r);
      if (r.ok) onChanged();
    } catch {
      setResult({ ok: false, added: 0, updated: 0, errors: ['ファイルを読めませんでした'] });
    } finally {
      setBusy(false);
    }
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
          validate で作った JSON を選びます。同じ ID の問題は上書きし、回答の記録は残します。
        </p>
        <label className="btn file">
          {busy ? '読み込み中…' : 'ファイルを選ぶ'}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        {result?.ok && (
          <p role="status">
            読み込みました（新規 {result.added} 問、更新 {result.updated} 問）
          </p>
        )}
        {result && !result.ok && (
          <div role="alert" className="error">
            <p>読み込めませんでした。</p>
            <ul>
              {result.errors.slice(0, 10).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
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
