/**
 * raw（抽出結果・公式の正解）と explanations（解説の下書き）を合わせて
 * content/private/questions/<name>.json を作る。正解は raw からだけ取り、解説に合わせて変えない。
 *
 * 解説と正解の照合: 各理由の書き出し（「正しい。」「誤り。」「該当する。」など）から、
 * その選択肢を選ぶべきかを読み取り、公式の正解と一致しなければ needs_review にする。
 * 画面には問題 ID と件数だけを出す。
 *
 * 使い方: npx tsx scripts/assemble.ts r5-gyoho
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const POSITIVE = /^(正しい|定められている|該当する|登録が必要|記載事項である|拒否事由に該当する)[。、]/;
const NEGATIVE = /^(誤り|定められていない|該当しない|登録は不要|記載事項ではない|拒否事由に該当しない)[。、]/;
/** 設問文が「誤っているもの」「該当しないもの」を選ばせるか */
const ASKS_NEGATIVE = /(誤っているもの|該当しないもの|定められていないもの|誤りであるもの)/;

export function impliedAnswer(prompt: string, perOption: Record<string, string>): string[] | null {
  // 「誤っているものだけをすべて選んでいるもの」は、正しい組合せの選択肢を選ぶ問題（選択肢の理由は「該当する。」で書く）
  const negative = ASKS_NEGATIVE.test(prompt) && !/だけをすべて選んでいるもの/.test(prompt);
  const picked: string[] = [];
  for (const [id, text] of Object.entries(perOption)) {
    const t = text.trim();
    const pos = POSITIVE.test(t) && !NEGATIVE.test(t);
    const neg = NEGATIVE.test(t);
    if (!pos && !neg) return null; // 判定できない書き出し
    if (pos !== negative) picked.push(id);
  }
  return picked.sort();
}

interface Raw {
  exam: string;
  /** 問題 PDF の取得日（extract が記録） */
  retrievedAt?: string;
  year: number;
  questions: {
    id: string;
    no: number;
    format: 'single' | 'multi';
    prompt: string;
    choices: { id: string; text: string }[];
    answer: string[];
    points: number;
    status: string;
  }[];
}
interface Expl {
  lawBasisDate?: string;
  /** ボス用なら midBoss など（省略時は practice） */
  pool?: 'practice' | 'midBoss' | 'areaBoss' | 'finalBoss';
  /** 大ボス（pool: areaBoss）のエリア ID */
  bossTarget?: string;
  /** 本人が PDF と照合した日。キーは設問番号 */
  checkedAt?: Record<string, string>;
  explanations: Record<
    string,
    {
      category: string;
      keyPoint: string;
      perOption: Record<string, string>;
      reference: string;
      steps?: string[];
      /** 問題ごとの pool（ファイルの pool より優先。中ボスの10問を超えた分を通常戦に回すときなど） */
      pool?: 'practice' | 'midBoss' | 'areaBoss' | 'finalBoss';
      /** 出題を止める理由（needs_review にする）。現在の規則で確かめていない JR・国内航空など（PLAN §15 決定15） */
      hold?: string;
      /** 出題しない理由（outdated にする）。大ボスで、文字だけでは出せない・確かめられない問題など（PLAN §15 決定14・17） */
      outdated?: string;
    }
  >;
}

function main(): void {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const name = process.argv[2];
  if (!name) throw new Error('使い方: assemble.ts <name>');
  const raw = JSON.parse(readFileSync(join(root, 'content/private/raw', `${name}.json`), 'utf8')) as Raw;
  const ex = JSON.parse(
    readFileSync(join(root, 'content/private/explanations', `${name}.json`), 'utf8'),
  ) as Expl;

  const notes: string[] = [];
  // outdated で選択肢も取れない問題（図の中に選択肢があるなど）は、問題集に入れない
  const dropped = raw.questions.filter((q) => ex.explanations[q.id]?.outdated && q.choices.length < 2);
  const questions = raw.questions
    .filter((q) => !dropped.includes(q))
    .map((q) => {
      const e = ex.explanations[q.id];
      if (!e) throw new Error(`${q.id}: 解説がない`);
      let status = q.status;
      const implied = impliedAnswer(q.prompt, e.perOption);
      const official = [...q.answer].sort();
      if (implied === null) {
        status = 'needs_review';
        notes.push(`${q.id}: 理由の書き出しから正誤を読み取れない → needs_review`);
      } else if (implied.join() !== official.join()) {
        status = 'needs_review';
        notes.push(`${q.id}: 解説が公式の正解と食い違う → needs_review`);
      }
      if (e.hold) status = 'needs_review';
      if (e.outdated) status = 'outdated';
      return {
        id: q.id,
        format: q.format,
        category: e.category,
        prompt: q.prompt,
        choices: q.choices,
        answer: q.answer,
        points: q.points,
        explanation: {
          keyPoint: e.keyPoint,
          perOption: e.perOption,
          ...(e.steps ? { steps: e.steps } : {}),
          reference: e.reference,
          status: 'draft' as const,
        },
        pool: e.pool ?? ex.pool ?? ('practice' as const),
        ...(ex.bossTarget ? { bossTarget: ex.bossTarget } : {}),
        source: {
          kind: 'past' as const,
          exam: raw.exam,
          year: raw.year,
          questionNo: q.no,
          url: 'https://www.jata-net.or.jp/seminar/',
          method: 'paper' as const,
          ...(raw.retrievedAt ? { retrievedAt: raw.retrievedAt } : {}),
          ...(ex.checkedAt?.[String(q.no)] ? { checkedAt: ex.checkedAt[String(q.no)] } : {}),
        },
        status,
        ...(ex.lawBasisDate ? { lawBasisDate: ex.lawBasisDate } : {}),
        shuffleable: true,
      };
    });
  mkdirSync(join(root, 'content/private/questions'), { recursive: true });
  writeFileSync(
    join(root, 'content/private/questions', `${name}.json`),
    JSON.stringify({ version: 1, contexts: [], questions }, null, 2) + '\n',
  );
  const review = questions.filter((q) => q.status === 'needs_review').length;
  const held = Object.values(ex.explanations).filter((e) => e.hold).length;
  const outdated = questions.filter((q) => q.status === 'outdated').length;
  console.log(
    `${name}: ${questions.length} 問を組み立て（needs_review ${review}${held ? `、うち保留 ${held}` : ''}${outdated ? `、outdated ${outdated}` : ''}）`,
  );
  if (dropped.length)
    console.log(`  選択肢が取れない outdated の問題は入れない: 問${dropped.map((q) => q.no).join('・')}`);
  for (const n of notes) if (!dropped.some((q) => n.startsWith(`${q.id}:`))) console.log(`  ${n}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
