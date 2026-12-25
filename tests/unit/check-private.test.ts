import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkPrivate, type CheckOptions } from '../../scripts/check-private';

let root: string;

const write = (rel: string, content: string) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
};

const opts = (trackedFiles: string[] = []): CheckOptions => ({
  root,
  trackedFiles,
  distDir: join(root, 'dist'),
  sampleDir: join(root, 'content/sample'),
  privateDistDir: join(root, 'content/private/dist'),
});

const PAST_PROMPT = 'これはテスト用に作った架空の過去問の問題文で、十分な長さがあります。';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'check-private-'));
  write(
    'content/sample/q.json',
    JSON.stringify({ questions: [{ id: 'sample-1', source: { kind: 'original' } }] }),
  );
  write('dist/index.html', '<html><body>ok</body></html>');
  write('dist/assets/app.js', 'const q={id:"sample-1",source:{kind:"original"}};');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('checkPrivate', () => {
  it('問題がなければ違反なし', () => {
    expect(checkPrivate(opts(['index.html', 'content/sample/q.json'])).violations).toEqual([]);
  });

  it('content/private が git 管理下にあれば違反', () => {
    const r = checkPrivate(opts(['content/private/r5.json']));
    expect(r.violations.join('\n')).toContain('git 管理下に私的データがある');
  });

  it('PDF が git 管理下にあれば違反', () => {
    const r = checkPrivate(opts(['docs/r5_gyoho.pdf']));
    expect(r.violations.join('\n')).toContain('PDF');
  });

  it('サンプルに過去問があれば違反', () => {
    write(
      'content/sample/bad.json',
      JSON.stringify({ questions: [{ id: 'r5-gyoho-q1', source: { kind: 'past' } }] }),
    );
    const v = checkPrivate(opts()).violations.join('\n');
    expect(v).toContain('自作以外');
    expect(v).toContain('sample- で始める');
  });

  it('成果物に kind: past があれば違反（JSON と圧縮後の JS の両方）', () => {
    write('dist/a.json', '{"source": {"kind": "past"}}');
    write('dist/b.js', 'x={source:{kind:"past"}}');
    const v = checkPrivate(opts()).violations;
    expect(v.filter((m) => m.includes('"past"'))).toHaveLength(2);
  });

  it('成果物に過去問の ID があれば違反', () => {
    write('dist/assets/c.js', 'const id="r6-yakkan-package-q23";');
    expect(checkPrivate(opts()).violations.join('\n')).toContain('過去問の ID');
  });

  it('成果物に content/private 由来のファイルがあれば違反', () => {
    write('dist/content/private/dist/r5.json', '{}');
    expect(checkPrivate(opts()).violations.join('\n')).toContain('私的データのファイル');
  });

  it('ローカルの過去問本文が成果物か git 管理下のファイルに出てきたら違反。本文は表示しない', () => {
    write(
      'content/private/dist/r5.json',
      JSON.stringify({ questions: [{ id: 'r5-gyoho-q1', prompt: PAST_PROMPT, choices: [] }] }),
    );
    write('dist/assets/leak.js', `const t="${PAST_PROMPT}";`);
    write('notes.md', `メモ: ${PAST_PROMPT}`);
    const v = checkPrivate(opts(['notes.md'])).violations;
    expect(v).toHaveLength(2);
    expect(v.join('\n')).toContain('r5-gyoho-q1');
    expect(v.join('\n')).not.toContain(PAST_PROMPT);
  });

  it('過去問データが無ければ本文照合は飛ばして note を残す', () => {
    const r = checkPrivate(opts());
    expect(r.notes.some((n) => n.includes('本文の照合を飛ばした'))).toBe(true);
  });
});
