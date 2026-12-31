/**
 * 過去問（content/private/）がリポジトリとビルド成果物に含まれていないことを検査する。
 * CI とローカルで同じものを実行する。違反時は終了コード 1。
 *
 * 違反を報告するときは、ファイル名と問題 ID だけを出し、問題文は表示しない。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CheckOptions {
  root: string;
  /** git 管理下のファイル（root からの相対パス、/ 区切り） */
  trackedFiles: string[];
  /** ビルド成果物のディレクトリ。無ければ検査を飛ばして警告する */
  distDir: string;
  sampleDir: string;
  /** 過去問の検査済みデータ。ローカルにだけ存在する */
  privateDistDir: string;
}

export interface CheckResult {
  violations: string[];
  notes: string[];
}

const PRIVATE_PREFIX = 'content/private/';
const PAST_KIND = /["']?kind["']?\s*:\s*["']past["']/;
/** 過去問の ID 規約（例: r5-gyoho-q12）。 */
const PAST_ID = /\br\d{1,2}-[a-z]+(?:-[a-z]+)*-q\d+\b/;
const FINGERPRINT_MIN = 20;
const TEXT_EXT = /\.(html|js|mjs|cjs|css|json|map|txt|svg|webmanifest|md|ts|tsx)$/i;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const toPosix = (p: string) => p.split(sep).join('/');
const normalize = (s: string) => s.replace(/\s+/g, '');

interface Fingerprint {
  questionId: string;
  text: string;
}

function collectFingerprints(privateDistDir: string): Fingerprint[] {
  const out: Fingerprint[] = [];
  for (const file of walk(privateDistDir).filter((f) => f.endsWith('.json'))) {
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    const questions = (data as { questions?: unknown }).questions;
    if (!Array.isArray(questions)) continue;
    for (const q of questions as Record<string, unknown>[]) {
      const id = String(q.id ?? '?');
      const texts: unknown[] = [q.prompt];
      for (const key of ['choices', 'statements']) {
        const arr = q[key];
        if (Array.isArray(arr)) texts.push(...arr.map((o: { text?: unknown }) => o.text));
      }
      for (const t of texts) {
        if (typeof t === 'string' && normalize(t).length >= FINGERPRINT_MIN) {
          out.push({ questionId: id, text: normalize(t) });
        }
      }
    }
  }
  return out;
}

export function checkPrivate(opts: CheckOptions): CheckResult {
  const violations: string[] = [];
  const notes: string[] = [];

  // 1. git 管理下に私的データが無い
  for (const f of opts.trackedFiles) {
    if (f.startsWith(PRIVATE_PREFIX)) violations.push(`git 管理下に私的データがある: ${f}`);
    else if (/\.pdf$/i.test(f)) violations.push(`git 管理下に PDF がある: ${f}`);
  }

  // 2. サンプルは自作だけ
  // readings.json は読みの台帳（問題集ではない）
  for (const file of walk(opts.sampleDir).filter(
    (f) => f.endsWith('.json') && !f.endsWith('/readings.json'),
  )) {
    const rel = toPosix(relative(opts.root, file));
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      violations.push(`サンプルが JSON として読めない: ${rel}`);
      continue;
    }
    const questions = (data as { questions?: unknown }).questions;
    if (!Array.isArray(questions)) continue;
    for (const q of questions as { id?: unknown; source?: { kind?: unknown } }[]) {
      const id = String(q.id ?? '?');
      if (q.source?.kind !== 'original') violations.push(`サンプルに自作以外の問題がある: ${rel} ${id}`);
      if (!id.startsWith('sample-')) violations.push(`サンプルの ID は sample- で始める: ${rel} ${id}`);
    }
  }

  // 3. ビルド成果物に過去問の痕跡が無い
  const distFiles = walk(opts.distDir);
  if (!existsSync(opts.distDir)) {
    notes.push(
      `${toPosix(relative(opts.root, opts.distDir))} が無いので成果物の検査を飛ばした（先に build する）`,
    );
  }
  const distTexts = new Map<string, string>();
  for (const file of distFiles) {
    const rel = toPosix(relative(opts.root, file));
    if (rel.includes('content/private') || /\.pdf$/i.test(rel)) {
      violations.push(`成果物に私的データのファイルがある: ${rel}`);
    }
    if (!TEXT_EXT.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    distTexts.set(rel, text);
    if (PAST_KIND.test(text)) violations.push(`成果物に source.kind "past" の問題がある: ${rel}`);
    const m = PAST_ID.exec(text);
    if (m) violations.push(`成果物に過去問の ID がある: ${rel} ${m[0]}`);
  }

  // 4. ローカルにある過去問の本文が、成果物と git 管理下のファイルに出てこない
  const fingerprints = collectFingerprints(opts.privateDistDir);
  if (fingerprints.length === 0) {
    notes.push('content/private/dist に過去問データが無いので本文の照合を飛ばした');
  } else {
    const targets = new Map(distTexts);
    for (const f of opts.trackedFiles) {
      const abs = join(opts.root, f);
      if (TEXT_EXT.test(f) && existsSync(abs)) targets.set(f, readFileSync(abs, 'utf8'));
    }
    for (const [rel, text] of targets) {
      const flat = normalize(text);
      const hit = fingerprints.find((fp) => flat.includes(fp.text));
      if (hit) violations.push(`過去問の本文が含まれている: ${rel}（問題 ${hit.questionId}）`);
    }
    notes.push(`過去問 ${new Set(fingerprints.map((f) => f.questionId)).size} 問の本文を照合した`);
  }

  return { violations, notes };
}

function gitTrackedFiles(root: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return out.split('\0').filter(Boolean);
}

function main(): void {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const result = checkPrivate({
    root,
    trackedFiles: gitTrackedFiles(root),
    distDir: join(root, 'dist'),
    sampleDir: join(root, 'content/sample'),
    privateDistDir: join(root, 'content/private/dist'),
  });
  for (const n of result.notes) console.log(`note: ${n}`);
  if (result.violations.length > 0) {
    for (const v of result.violations) console.error(`NG: ${v}`);
    console.error(`check:private 失敗（${result.violations.length} 件）`);
    process.exit(1);
  }
  console.log('check:private OK');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
