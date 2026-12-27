/**
 * 本人が元の PDF と照合するための確認用ページを content/private/review/<name>.html に作る。
 * Git の対象外。公開しない。
 * 使い方: npx tsx scripts/review.ts r5-gyoho
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { QuestionBank } from '../src/content/schema';
import { CATEGORY_LABELS } from '../src/config/areas';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const name = process.argv[2];
if (!name) throw new Error('使い方: review.ts <name>');
const bank = JSON.parse(
  readFileSync(join(root, 'content/private/dist', `${name}.json`), 'utf8'),
) as QuestionBank;
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

const cards = bank.questions
  .map((q) => {
    const choices = q.choices
      .map((c) => {
        const ok = q.answer.includes(c.id);
        return `<li class="${ok ? 'ok' : ''}"><b>${esc(c.id)}.</b> ${esc(c.text)}${ok ? ' <span class="tag">正解</span>' : ''}
          <div class="why">${esc(q.explanation.perOption[c.id] ?? '（理由なし）')}</div></li>`;
      })
      .join('');
    return `<section id="${q.id}">
      <h2>問${q.source.questionNo} <small>${q.format === 'multi' ? 'すべて選ぶ' : '一つ選ぶ'} ・ ${q.points}点 ・ ${esc(CATEGORY_LABELS[q.category])} ・ ${q.status}</small></h2>
      <p class="prompt">${esc(q.prompt)}</p>
      <ul>${choices}</ul>
      <p class="key">覚える規則: ${esc(q.explanation.keyPoint)}</p>
      <p class="ref">参照: ${esc(q.explanation.reference)}（解説は未確認の下書き）</p>
      <p class="check">
        <label><input type="checkbox"> 問題文・選択肢が PDF と一致</label>
        <label><input type="checkbox"> 正解が正解表と一致</label>
        <label><input type="checkbox"> 解説が理由として役立つ</label>
      </p>
    </section>`;
  })
  .join('\n');

const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>照合用 ${esc(name)}</title>
<style>
:root{color-scheme:light dark;font-family:-apple-system,'Hiragino Sans',sans-serif;line-height:1.65}
body{max-width:820px;margin:0 auto;padding:16px}
section{border-top:1px solid #8884;padding:12px 0}
h2{font-size:1.05rem;margin:0 0 6px}h2 small{font-weight:normal;color:#888}
ul{padding-left:0;list-style:none}li{margin:8px 0;padding:6px 8px;border-radius:6px}
li.ok{background:#2e7d3222}.tag{font-size:.75rem;background:#2e7d32;color:#fff;padding:1px 6px;border-radius:8px}
.why{color:#666;font-size:.92rem;margin-top:2px}@media (prefers-color-scheme:dark){.why{color:#aaa}}
.key{font-weight:600}.ref{color:#888;font-size:.85rem}.check label{display:block;font-size:.9rem}
</style></head><body>
<h1>照合用: ${esc(name)}（${bank.questions.length} 問）</h1>
<p>元の PDF と照合してください。正解は公式の正解表から取っています。解説は AI の下書きで、条文番号は未確認です。</p>
${cards}
</body></html>`;
mkdirSync(join(root, 'content/private/review'), { recursive: true });
writeFileSync(join(root, 'content/private/review', `${name}.html`), html);
console.log(`content/private/review/${name}.html を作成（${bank.questions.length} 問）`);
