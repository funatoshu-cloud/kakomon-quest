/**
 * 読み仮名を本人が確認するページを content/private/review/readings-<台帳名>.html に作る（§6-9）。Git の対象外。
 * 使い方: npx tsx scripts/readings-review.ts <台帳.json> <問題集.json>...
 * 例文はボス用でない問題からだけ取る（ボス用の問題文を見せない）。
 * ボス用の問題にしか出ない語は、語そのものが手がかりになるので載せない（件数だけ出す）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { QuestionBank } from '../src/content/schema';
import { bankTexts, type ReadingStore, type StoredReading } from './lib/readings';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const [storeArg, ...bankArgs] = process.argv.slice(2);
if (!storeArg) throw new Error('使い方: readings-review.ts <台帳.json> <問題集.json>...');
const store = JSON.parse(readFileSync(storeArg, 'utf8')) as ReadingStore;
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

// 例文（ボス用を除く）
const texts: { id: string; text: string }[] = [];
for (const p of bankArgs) {
  const bank = JSON.parse(readFileSync(p, 'utf8')) as QuestionBank;
  const practice = new Set(bank.questions.filter((q) => q.pool === 'practice').map((q) => q.id));
  // 資料（contexts）は、ボス用の問題が使うものなら例文にしない
  const bossContexts = new Set(
    bank.questions.filter((q) => q.pool !== 'practice' && q.contextId).map((q) => q.contextId),
  );
  for (const t of bankTexts(bank))
    if (t.questionId && practice.has(t.questionId)) texts.push({ id: t.questionId, text: t.text });
  for (const c of bank.contexts)
    if (!bossContexts.has(c.id)) texts.push({ id: c.id, text: `${c.title}\n${c.body}` });
}
function example(word: string): string {
  for (const t of texts) {
    const i = t.text.indexOf(word);
    if (i < 0) continue;
    const a = Math.max(0, i - 14);
    const b = Math.min(t.text.length, i + word.length + 14);
    return `${a > 0 ? '…' : ''}${esc(t.text.slice(a, i))}<mark>${esc(word)}</mark>${esc(t.text.slice(i + word.length, b))}${b < t.text.length ? '…' : ''} <small>${esc(t.id)}</small>`;
  }
  return '<small>（例文なし）</small>';
}

const unchecked = Object.entries(store.words).filter(([, r]) => !r.checkedAt);
const entries = unchecked.filter(([w]) => texts.some((t) => t.text.includes(w)));
const bossOnly = unchecked.length - entries.length;
const groups: [string, string, [string, StoredReading][]][] = [
  ['split', '読みが割れた語（文によって読みが違うかもしれない）', entries.filter(([, r]) => r.alt?.length)],
  [
    'one',
    '漢字1字の語（文によって読みが変わりやすい）',
    entries.filter(([w, r]) => !r.alt?.length && [...w].length === 1),
  ],
  [
    'dict',
    '辞書の読み（推測）',
    entries.filter(([w, r]) => !r.alt?.length && [...w].length > 1 && r.from === 'dict'),
  ],
  [
    'wd',
    'Wikidata の読み（出典あり）',
    entries.filter(([w, r]) => !r.alt?.length && [...w].length > 1 && r.from !== 'dict'),
  ],
];

const rows = (list: [string, StoredReading][]) =>
  list
    .map(
      ([w, r]) => `<tr data-word="${esc(w)}">
  <td class="w">${esc(w)}</td>
  <td class="k">${esc(r.kana)}${r.alt?.length ? `<div class="alt">ほかの読み: ${r.alt.map(esc).join('、')}</div>` : ''}</td>
  <td class="ex">${example(w)}</td>
  <td class="fix"><label><input type="checkbox" class="ng"> 違う</label><input type="text" class="right" placeholder="正しい読み" lang="ja"></td>
</tr>`,
    )
    .join('\n');

// content/original/readings.json → original、content/private/readings.json → past
const dir = basename(resolve(storeArg, '..'));
const name = dir === 'private' ? 'past' : dir;
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>読みの確認 ${esc(name)}</title>
<style>
:root{color-scheme:light dark;font-family:-apple-system,'Hiragino Sans',sans-serif;line-height:1.6}
body{max-width:900px;margin:0 auto;padding:16px 12px 96px}
table{border-collapse:collapse;width:100%}td{border-top:1px solid #8884;padding:6px 4px;vertical-align:top}
.w{font-size:1.15rem;white-space:nowrap}.k{font-size:1.05rem;font-weight:600}.alt{color:#c62828;font-size:.8rem;font-weight:normal}
.ex{color:#666;font-size:.85rem}@media (prefers-color-scheme:dark){.ex{color:#aaa}}mark{background:#fbc02d55;color:inherit}
.fix{white-space:nowrap;font-size:.85rem}.fix .right{display:none;width:9em;margin-top:4px;font-size:1rem}
tr.is-ng .fix .right{display:block}tr.is-ng{background:#c6282818}
@media (max-width:600px){.ex{display:none}}
footer{position:fixed;left:0;right:0;bottom:0;padding:10px 12px;background:Canvas;border-top:1px solid #8886;display:flex;gap:8px;align-items:center}
button{font-size:1rem;padding:8px 14px}textarea{width:100%;height:8em;margin-top:8px}
</style></head><body>
<h1>読みの確認: ${esc(name)}（未確認 ${entries.length} 語）</h1>
<p>読みが違う語に「違う」を付け、正しい読みをひらがなで書いてください。最後に「結果をコピー」を押して、チャットに貼ってください。「違う」を付けなかった語は確認済みにします。</p>
${groups
  .filter(([, , list]) => list.length)
  .map(
    ([id, title, list]) => `<h2 id="${id}">${esc(title)}（${list.length}）</h2><table>${rows(list)}</table>`,
  )
  .join('\n')}
<textarea id="out" readonly hidden></textarea>
<footer><button id="copy" type="button">結果をコピー</button><span id="count"></span></footer>
<script>
const count = () => { document.getElementById('count').textContent = '違う: ' + document.querySelectorAll('.ng:checked').length + ' 語'; };
document.addEventListener('change', (e) => {
  if (e.target.classList.contains('ng')) { e.target.closest('tr').classList.toggle('is-ng', e.target.checked); count(); }
});
document.getElementById('copy').addEventListener('click', async () => {
  const ng = [...document.querySelectorAll('tr.is-ng')].map((tr) => tr.dataset.word + '=' + (tr.querySelector('.right').value.trim() || '?'));
  const text = '読みの確認 ${esc(name)}: 確認 ${entries.length} 語、違う ' + ng.length + ' 語' + (ng.length ? '\\n' + ng.join('\\n') : '');
  const out = document.getElementById('out'); out.value = text; out.hidden = false;
  try { await navigator.clipboard.writeText(text); document.getElementById('copy').textContent = 'コピーしました'; } catch { out.select(); }
});
count();
</script>
</body></html>`;
mkdirSync(join(root, 'content/private/review'), { recursive: true });
const out = join(root, 'content/private/review', `readings-${name}.html`);
writeFileSync(out, html);
console.log(
  `${out.replace(root + '/', '')} を作成（未確認 ${entries.length} 語${bossOnly ? `、ボス用の問題にしか出ない ${bossOnly} 語は載せない` : ''}）`,
);
