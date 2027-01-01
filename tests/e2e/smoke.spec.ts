import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

interface Q {
  id: string;
  category: string;
  prompt: string;
  format: string;
  choices: { id: string; text: string }[];
  answer: string[];
}
const sample = JSON.parse(readFileSync('content/sample/questions.json', 'utf8')) as { questions: Q[] };
const byPrompt = new Map(sample.questions.map((q) => [q.prompt, q]));

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function currentQuestion(page: Page): Promise<Q> {
  const prompt = (await page.locator('h1.prompt').textContent()) ?? '';
  const q = byPrompt.get(prompt);
  if (!q) throw new Error(`サンプルにない問題: ${prompt}`);
  return q;
}

/** 今の問題に答える。correct=false なら誤りの選択肢を選ぶ */
async function answerCurrent(page: Page, correct: boolean) {
  const q = await currentQuestion(page);
  const ids = correct ? q.answer : [q.choices.find((c) => !q.answer.includes(c.id))!.id];
  for (const id of ids) {
    const text = q.choices.find((c) => c.id === id)!.text;
    await page
      .getByRole(q.format === 'multi' ? 'checkbox' : 'radio', { name: text, exact: false })
      .first()
      .click();
  }
  await page.getByRole('button', { name: '回答する' }).click();
  await expect(page.getByRole('dialog', { name: '答え合わせ' })).toBeVisible();
}

/** 「次へ」を押し、結果シートが閉じるまで待つ */
async function goNext(page: Page) {
  await page.getByRole('dialog', { name: '答え合わせ' }).getByRole('button', { name: '次へ' }).click();
  await expect(page.getByRole('dialog', { name: '答え合わせ' })).toHaveCount(0);
}

test('2タップ以内に1問目が出て、間違えた問題は最後に再出題される', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('過去問クエスト');
  await noHorizontalScroll(page);
  await page.getByRole('button', { name: /続ける/ }).click();
  await expect(page.locator('h1.prompt')).toBeVisible();
  await noHorizontalScroll(page);
  // 「回答する」は画面内に固定
  const submit = page.getByRole('button', { name: '回答する' });
  const box = await submit.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  const first = await currentQuestion(page);
  await answerCurrent(page, false);
  const sheet = page.getByRole('dialog', { name: '答え合わせ' });
  await expect(sheet.getByText('不正解')).toBeVisible();
  await expect(sheet.getByText('あなたの答えが誤りである理由')).toBeVisible();
  await expect(sheet.getByText('正解の根拠')).toBeVisible();
  await expect(sheet.locator('.badge', { hasText: '未確認' })).toBeVisible();
  await noHorizontalScroll(page);
  await goNext(page);

  await answerCurrent(page, true);
  await goNext(page);
  await answerCurrent(page, true);
  await goNext(page);
  // 再出題
  await expect(page.getByText('もう一度')).toBeVisible();
  expect((await currentQuestion(page)).id).toBe(first.id);
  await answerCurrent(page, true);
  await goNext(page);
  await expect(page.getByRole('heading', { name: 'レッスン完了' })).toBeVisible();
  await expect(page.getByText('間違い 1 回')).toBeVisible();
});

test('漢字の語を長押しすると読みが出て、選択肢は選ばれない', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /続ける/ }).click();
  const word = page.locator('.choice .yomi').first();
  const kana = await word.getAttribute('data-kana');
  const box = (await word.boundingBox())!;
  const at = { pointerType: 'touch', isPrimary: true, clientX: box.x + 2, clientY: box.y + 2 };
  await word.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(600);
  await word.dispatchEvent('pointerup', at);
  await word.dispatchEvent('click');
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText(kana!);
  await expect(tip).toContainText('未確認');
  await expect(page.locator('.choice[aria-checked="true"]')).toHaveCount(0);
  const t = (await tip.boundingBox())!;
  expect(t.x).toBeGreaterThanOrEqual(0);
  expect(t.x + t.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await noHorizontalScroll(page);
  // 短いタップは今までどおり選択肢を選び、吹き出しを閉じる
  await word.dispatchEvent('pointerdown', at);
  await word.dispatchEvent('pointerup', at);
  await word.dispatchEvent('click');
  await expect(tip).toHaveCount(0);
  await expect(page.locator('.choice[aria-checked="true"]')).toHaveCount(1);
});

test('途中で閉じても続きから再開でき、履歴が残る', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /続ける/ }).click();
  const first = await currentQuestion(page);
  await answerCurrent(page, true);
  await goNext(page);
  const second = await currentQuestion(page);
  expect(second.id).not.toBe(first.id);

  await page.reload();
  await page.getByRole('button', { name: /続きから（1\/3）/ }).click();
  expect((await currentQuestion(page)).id).toBe(second.id);
});

test('結果シートの表示中に閉じても、同じ結果から再開できる', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /続ける/ }).click();
  await answerCurrent(page, false);
  await page.reload();
  await page.getByRole('button', { name: /続きから/ }).click();
  await expect(page.getByRole('dialog', { name: '答え合わせ' }).getByText('不正解')).toBeVisible();
});

test('オフラインでも3問解ける', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.active?.state;
  });
  // service worker が制御するまで再読み込み
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /続ける/ }).click();
  for (let i = 0; i < 3; i++) {
    await answerCurrent(page, true);
    await goNext(page);
  }
  await expect(page.getByRole('heading', { name: 'レッスン完了' })).toBeVisible();
  await context.setOffline(false);
});

test('問題の読み込み: 正しいファイルは上書き、壊れたファイルは拒否', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  const input = page.locator('input[type=file]').first();
  await input.setInputFiles('content/sample/questions.json');
  await expect(page.getByText('読み込みました（新規 0 問、更新 12 問）')).toBeVisible();
  await input.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":1}'),
  });
  await expect(page.getByRole('alert')).toContainText('読み込めませんでした');
  await noHorizontalScroll(page);
});

test('問題の読み込み: まとめて選ぶと全部読み、壊れたファイルだけ名前つきで報告する', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  const input = page.locator('input[type=file]').first();
  const sample = readFileSync('content/sample/questions.json');
  await input.setInputFiles([
    { name: 'a.json', mimeType: 'application/json', buffer: sample },
    { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') },
    { name: 'b.json', mimeType: 'application/json', buffer: sample },
  ]);
  await expect(page.getByRole('status')).toHaveText('2 ファイルを読み込みました（新規 0 問、更新 24 問）');
  await expect(page.getByRole('alert')).toContainText('bad.json: ');
  await noHorizontalScroll(page);
});

test('Phase 2 の端末データ（DB version 1）を開いても履歴が残る', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('過去問クエスト');
  // Phase 2 と同じ構造の DB を作り直す（Dexie の version 1 は IndexedDB の version 10）
  await page.evaluate(async () => {
    const all = await indexedDB.databases();
    for (const d of all) if (d.name) indexedDB.deleteDatabase(d.name);
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('kakomon-quest', 10);
      req.onupgradeneeded = () => {
        const db = req.result;
        const q = db.createObjectStore('questions', { keyPath: 'id' });
        for (const i of ['category', 'pool', 'status']) q.createIndex(i, i);
        db.createObjectStore('contexts', { keyPath: 'id' });
        const a = db.createObjectStore('attempts', { keyPath: 'id' });
        for (const i of ['questionId', 'answeredAt', 'battleId']) a.createIndex(i, i);
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('reports', { keyPath: 'id', autoIncrement: true }).createIndex(
          'questionId',
          'questionId',
        );
        db.createObjectStore('meta', { keyPath: 'key' });
        a.add({
          id: 'old-1',
          questionId: 'sample-kokunai-geo-001',
          selected: ['ritsurin'],
          correct: true,
          confident: true,
          elapsedMs: 3000,
          answeredAt: new Date().toISOString(),
        });
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  });
  await page.reload();
  await page.getByRole('button', { name: '設定' }).click();
  await page.getByRole('button', { name: '確認する' }).click();
  await expect(page.getByRole('status')).toContainText('回答 1 件');
  const kept = await page.evaluate(
    () =>
      new Promise<{ version: number; ids: string[] }>((resolve) => {
        const req = indexedDB.open('kakomon-quest');
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('attempts').objectStore('attempts').getAllKeys();
          get.onsuccess = () => {
            resolve({ version: db.version, ids: get.result as string[] });
            db.close();
          };
        };
      }),
  );
  // Dexie の最新 version 4 は IndexedDB の version 40
  expect(kept).toEqual({ version: 40, ids: ['old-1'] });
});

// ---- 中ボス（Phase 3）: 勝ち、負け、中断、時間切れ ----

/** サンプルの国内地理3問を写して、中ボスの問題集を作る（2点×3、勝利は5点 = 全問正解） */
const bossQuestions = sample.questions
  .filter((q) => q.category === 'kokunai.geo')
  .map((q, i) => ({ ...q, id: `sample-boss-kokunai-geo-00${i + 1}`, pool: 'midBoss' }));
const bossBank = Buffer.from(JSON.stringify({ version: 1, contexts: [], questions: bossQuestions }));
const bossByPrompt = new Map(bossQuestions.map((q) => [q.prompt, q]));

async function loadBoss(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'boss.json', mimeType: 'application/json', buffer: bossBank });
  await expect(page.getByText('読み込みました（新規 3 問')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
}

const bossNode = (page: Page) =>
  page.locator('.stage', { has: page.getByRole('heading', { name: '国内地理' }) }).locator('.dot.boss');

async function startBoss(page: Page) {
  await bossNode(page).click();
  await expect(page.getByRole('heading', { name: '中ボス: 国内地理' })).toBeVisible();
  await expect(page.getByText('3 問 ・ 15 分 ・ 6 点中 5 点で勝利')).toBeVisible();
  // 練習の8割に届いていないので飛び級（確認を出す）
  await page.getByRole('button', { name: '飛び級で挑戦する' }).click();
  await expect(page.getByText('練習が終わっていなくても挑戦します')).toBeVisible();
  await page.getByRole('button', { name: '飛び級で挑戦する' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
}

/** 今の問題を選ぶ（正誤は出ない） */
async function pickBoss(page: Page, correct: boolean) {
  const prompt = (await page.locator('h1.prompt').textContent()) ?? '';
  const q = bossByPrompt.get(prompt)!;
  const ids = correct ? q.answer : [q.choices.find((c) => !q.answer.includes(c.id))!.id];
  for (const id of ids) {
    await page
      .getByRole(q.format === 'multi' ? 'checkbox' : 'radio', {
        name: q.choices.find((c) => c.id === id)!.text,
      })
      .first()
      .click();
  }
  await expect(page.getByText(/○ 正解|× 誤り/)).toHaveCount(0);
}

async function submitBoss(page: Page, expectUnanswered?: number) {
  await page.getByRole('button', { name: '一覧' }).click();
  const list = page.getByRole('dialog', { name: '問題一覧' });
  await list.getByRole('button', { name: '提出する' }).click();
  if (expectUnanswered)
    await expect(list.getByRole('alert')).toContainText(`未回答が ${expectUnanswered} 問`);
  await list.getByRole('button', { name: '提出する' }).click();
}

test('中ボス: 勝つと撃破になり、問題が通常戦に加わる', async ({ page }) => {
  await loadBoss(page);
  await startBoss(page);
  await noHorizontalScroll(page);
  for (let i = 0; i < 3; i++) {
    await pickBoss(page, true);
    if (i < 2) await page.getByRole('button', { name: '次へ' }).click();
  }
  await submitBoss(page);
  await expect(page.getByRole('heading', { name: '中ボス 国内地理: 撃破' })).toBeVisible();
  await expect(page.getByText('初見')).toBeVisible();
  await expect(page.locator('.score')).toContainText('6 / 6 点');
  await noHorizontalScroll(page);
  await page.getByRole('button', { name: 'ホームへ' }).click();
  await expect(bossNode(page)).toContainText('撃破');
  await expect(page.getByText('1/2')).toBeVisible(); // ボス戦も1レッスンと数える
});

test('中ボス: 負けると修行リストができ、修行を終えても当日は再戦できない', async ({ page }) => {
  await loadBoss(page);
  await startBoss(page);
  await pickBoss(page, true);
  await page.getByRole('button', { name: '次へ' }).click();
  await pickBoss(page, false);
  await submitBoss(page, 1);
  await expect(page.getByRole('heading', { name: '中ボス 国内地理: 敗北' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '間違えた問題（2）' })).toBeVisible();
  await expect(page.getByText('未回答')).toBeVisible();
  await page.getByRole('button', { name: '中ボスへ' }).click();
  await page.getByRole('button', { name: '修行する（2 問）' }).click();
  for (let i = 0; i < 2; i++) {
    const prompt = (await page.locator('h1.prompt').textContent()) ?? '';
    const q = bossByPrompt.get(prompt)!;
    for (const id of q.answer) {
      await page
        .getByRole(q.format === 'multi' ? 'checkbox' : 'radio', {
          name: q.choices.find((c) => c.id === id)!.text,
        })
        .first()
        .click();
    }
    await page.getByRole('button', { name: '回答する' }).click();
    await goNext(page);
  }
  await page.getByRole('button', { name: '中ボスへ' }).click();
  await expect(page.getByText('翌日（午前4時以降）から再戦できます')).toBeVisible();
  await expect(page.getByRole('button', { name: '再戦する' })).toHaveCount(0);
});

test('中ボス: 中断して再読み込みしても選択が残り、中断中も時間が進む', async ({ page }) => {
  await page.clock.install();
  await loadBoss(page);
  await startBoss(page);
  await pickBoss(page, true);
  await page.getByRole('button', { name: '中断' }).click();
  await page.clock.fastForward('05:00');
  await page.reload();
  await page.getByRole('button', { name: /中ボス戦の続き/ }).click();
  await expect(page.locator('.choice[aria-checked="true"]')).toHaveCount(1);
  const t = (await page.getByRole('timer').textContent()) ?? '';
  expect(t).toMatch(/^(9|10):\d\d$/);
});

test('中ボス: 時間切れでは、そこまでの答えで自動的に提出する', async ({ page }) => {
  await page.clock.install();
  await loadBoss(page);
  await startBoss(page);
  for (let i = 0; i < 3; i++) {
    await pickBoss(page, true);
    if (i < 2) await page.getByRole('button', { name: '次へ' }).click();
  }
  await page.clock.fastForward('16:00');
  await expect(page.getByRole('heading', { name: '中ボス 国内地理: 撃破' })).toBeVisible();
  await expect(page.getByText('初見 ・ 時間切れ')).toBeVisible();
});

// ---- 大ボス（Phase 4）: エリアの中ボスを全て倒すと解放、9割以上で金の称号 ----

const geoBossBank = Buffer.from(
  JSON.stringify({
    version: 1,
    contexts: [],
    questions: [
      ...bossQuestions,
      ...bossQuestions.map((q, i) => ({
        ...q,
        id: `sample-boss-kaigai-geo-00${i + 1}`,
        category: 'kaigai.geo',
      })),
      ...bossQuestions.map((q, i) => ({
        ...q,
        id: `sample-areaboss-geo-00${i + 1}`,
        pool: 'areaBoss',
        bossTarget: 'geo',
      })),
    ],
  }),
);

async function winAll(page: Page) {
  for (let i = 0; i < 3; i++) {
    await pickBoss(page, true);
    if (i < 2) await page.getByRole('button', { name: '次へ' }).click();
  }
  await submitBoss(page);
}

test('大ボス: 中ボスを全て倒すと解放され、9割以上の撃破で金の称号とマイルストーン', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '設定' }).click();
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'geo-boss.json', mimeType: 'application/json', buffer: geoBossBank });
  await expect(page.getByText('読み込みました（新規 9 問')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();

  const areaNode = page.getByRole('button', { name: /^大ボス 地理総合/ });
  await expect(areaNode).toContainText('中ボス あと 2 体');
  await areaNode.click();
  await expect(page.getByRole('heading', { name: '大ボス: 地理総合' })).toBeVisible();
  await expect(page.getByText('中ボスを全て撃破すると解放されます（あと 2 体）')).toBeVisible();
  await expect(page.getByRole('button', { name: /挑戦する/ })).toHaveCount(0); // 飛び級はない
  await page.getByRole('button', { name: '戻る' }).click();

  for (const name of ['国内地理', '海外地理']) {
    await page
      .locator('.stage', { has: page.getByRole('heading', { name }) })
      .locator('.dot.boss')
      .click();
    await page.getByRole('button', { name: '飛び級で挑戦する' }).click();
    await page.getByRole('button', { name: '飛び級で挑戦する' }).click();
    await winAll(page);
    await expect(page.getByRole('heading', { name: `中ボス ${name}: 撃破` })).toBeVisible();
    await page.getByRole('button', { name: 'ホームへ' }).click();
  }

  await expect(areaNode).toContainText('挑戦できる');
  await areaNode.click();
  await expect(page.getByText('3 問 ・ 45 分 ・ 6 点中 5 点で勝利')).toBeVisible();
  await page.getByRole('button', { name: '挑戦する' }).click();
  await expect(page.getByText(/大ボス 地理総合 ・ 問 1\/3/)).toBeVisible();
  await noHorizontalScroll(page);
  await winAll(page);
  await expect(page.getByRole('heading', { name: '大ボス 地理総合: 撃破' })).toBeVisible();
  await expect(page.getByText('金の称号です')).toBeVisible();
  await noHorizontalScroll(page);
  await page.getByRole('button', { name: 'ホームへ' }).click();
  await expect(areaNode).toContainText('撃破');

  await page.getByRole('button', { name: '記録' }).click();
  await expect(page.locator('.titles li')).toHaveCount(3);
  await expect(page.locator('.titles li.gold')).toContainText('大ボス 地理総合 撃破');
  await expect(page.locator('.milestones li.done')).toContainText('地理の大ボス');
  await noHorizontalScroll(page);
});
