# CLAUDE.md

- 仕様は PLAN.md。矛盾や不足があれば、実装前に質問する。
- iPhone 縦持ちを先に作り、375px と 390px で確認する。
- content/private/ の内容を、コミット、ログ、テスト、サンプルに含めない。
- 令和7・8年度とボス用の問題は、本人への報告に問題番号と件数だけを出す。令和7・8年度を作問の材料にしない。
- 正解は公式の正解表だけから取る。推測しない。
- AI が書いた解説は status: "draft"。条文番号を推測しない。
- 問題 ID とグループ ID を変更しない。Attempt は追記のみ。
- src/domain/ では Date.now() と Math.random() を直接呼ばない。
- 完了報告の前に lint、型検査、テストを実行し、結果を示す。
- 計画と仕様の文書は日本語で書く。本人との会話、質問、報告は英語で行う。
- 英語で話すときも、試験用語は日本語のまま使う。
- アプリの画面、問題、解説は日本語にする。
- 運賃と時差の正解はコードで計算する。AI に計算させない。
- 出典を確認できない問題は出題しない。
- 自作問題は、どの分野も最初は10問だけ作り、本人の確認を待つ。過去問（令和4〜6年度）は全問を一度に取り込んでよい（PLAN §15 決定12）。

## 決定事項（PLAN.md の補足）

- `explanation.perOption` のキー: single / multi は choices の全 ID、combination は statements（a〜d）の全 ID。過不足はスキーマで拒否する。
- `status: 'void'` は全員正解の設問。通常戦に出さず、ボス戦では回答に関係なく配点を加点する。
- 自作サンプルの ID は `sample-` で始め、`source.kind: 'original'` にする。過去問の ID は `r{年度}-{科目}-q{番号}`。
- スキーマは `src/content/schema.ts`、グループ定義は `src/config/areas.ts`。
- 復習キー: 省略時は `q:<問題ID>`。旧形式の Attempt も同じ規則で補い、記録は書き換えない（`src/domain/reviewKey.ts`）。
- `content/law/`（法令と告示の原文）はコミットする。モデル宿泊約款、運送約款、JR の規則は `content/private/`。
- 公開データは取得してよい。出典 URL、取得日、ライセンスを記録する。
- 公開データから作る自作問題は `content/original/`（コミットする）。ID は `geo-` / `code-` で始める。正解は照合表から計算し、別解がないことを検査する。本人が確認するまで `needs_review`。確認したら `content/original/checked.json` に日付を書いて作り直す。
  - 照合表を作る: `npx tsx scripts/original/tables.ts`（入力は `content/private/public/raw/`）
  - 主要都市の表を作る: `npx tsx scripts/original/past-codes.ts` → `npx tsx scripts/original/fetch-wikidata.ts` → `npx tsx scripts/original/cities.ts`（コード問題はこの表の都市と空港だけを使う）
  - 問題を作る: `npx tsx scripts/original/questions.ts`
  - 観光資源の基本リスト（PLAN §6-7）: `npx tsx scripts/original/fetch-kanko.ts` → `npx tsx scripts/original/kanko.ts`。問題: `npx tsx scripts/original/kanko-questions.ts`（`BATCHES` の順に `kanko-first10.json`、`kanko-batch2.json`、`kanko-batch3.json`…。前の問題集で主題にした名所は使わない。苦手リストがあれば照合の件数を出す）
  - 地理総合の大ボス（30問）: `npx tsx scripts/original/boss-geo.ts`。ボス用で生成器が作った問題は、確認日なしで active にする（自動検査だけ。`tests/unit/boss-geo.test.ts` が正解を照合表から計算し直す）
  - 照合用ページ: `npx tsx scripts/review.ts content/original/<name>.json`
  - JR の運賃・料金の生成問題（決定23）: 生成器は `src/domain/generators/jr.ts`（運賃表は架空）。問題集（各10問、`BANKS` の順）: `npx tsx scripts/original/jr-first10.ts` → `npx tsx scripts/review.ts content/private/review/<fare-jr-first10 | fare-jr-express-first10>.json`。前の問題集の ID は変えない。ID の一覧は `content/original/generated.json`（問題そのものは保存しない）。規則の出典は `content/private/rules/`（JR 東海「きっぷのルール」、本人が保存する JR 東日本の旅客営業規則）
- 地理（PLAN §6-7、決定16）: 本人の教材はユーキャンの観光資源の本。その問題、解説、地図、イラスト、ページの写真を取り込まない。基本リスト `content/original/tables/kanko-base.json` は公的な一覧からコードで作る。苦手リスト `content/private/geo/weak.txt`（`*` は間違えた名称）から作った問題と `focus` は `content/private/` に出す。名称があいまいなら本人に聞く。大ボスは現行の `geo-boss.json` を使い、通常戦で同じ問題（名所と形式の組）を作らない。
- 生成問題の ID は `gen.<生成器ID>.v<版>.<種>`。DB の questions には保存しない。
- 読み仮名（PLAN §6-9）: 長押しで吹き出しに出す。読みはビルド時に付け、問題集の `readings` に入れる。台帳は `content/original/readings.json`（コミット）、`content/sample/readings.json`（コミット）、`content/private/readings.json`。辞書の読みは推測なので、本人が確認するまで未確認と表示する。読みの誤りは本人の指示で `from: 'manual'` に直す。照合用ページの例文にボス用の問題を使わない。報告では過去問の語を出さず件数だけを出す。
  - 地名の読み: `npx tsx scripts/original/fetch-kana.ts`（Wikidata P1814）
  - 台帳を作り直して問題集に入れる: `npx tsx scripts/readings.ts <台帳> <問題集>...`
  - 照合用ページ: `npx tsx scripts/readings-review.ts <台帳> <問題集>...`

## 過去問データの作り方（Phase 1 で確立）

1. PDF を `content/private/pdf/` に置く。
2. `npm run extract:text` でテキスト化する。令和4〜6年度は数字が対応表のない埋め込みフォントで印字されていて、そのままでは数字が抜ける。
   - `npx tsx scripts/glyph-specimen.ts <PDF名>` で見本画像（`content/private/glyphs/`）を作り、**目で見て** `content/private/glyphmap.json` に書く。推測で書かない。
   - フォントの識別子（f13 など）は読み込み順で決まる。名前が同じでも符号の割り当てが違うフォントがあるので、名前では分けない。
   - 未解決の字が残ると extract:text は終了コード 1 になる。
3. `npx tsx scripts/extract.ts <年度> <科目> <問題テキスト> <正解表PDF>` で設問と公式の正解を `content/private/raw/` に出す。正解表は文字の位置で列を決める。引数はファイル名だけ（パスでない）。
   - 国内・海外は運賃や資料の大問が形の違う設問なので、`--only=1-20` のように番号を絞る（出力は `r{年度}-{科目}-only.json`）。
   - 同じ科目で別の範囲を出すときは `--out=r4-kokunai-fare` のように名前を付ける（`-only` を上書きしない）。
   - 字が抜けたら `npx tsx scripts/page-image.ts <PDF名> <ページ>` でページを画像にして目で確かめる。記号フォントで字が誤って対応している場合（例: 或 → →）は、glyphmap にその字をキーにして書く。
   - JR・国内航空は `"hold"` を付けて needs_review にする（決定15）。画像（券面・時刻表）が要る設問も hold。時差の設問は生成器ができるまで hold。
   - 地理などから、問題文と選択肢だけで解ける設問を選ぶ: `npx tsx scripts/pick-plain.ts <出力名> <raw名>... [--exclude=<raw名>]`（下線部・写真・行程表の問題を除き、消えた空欄の枠を入れる）。
   - 約款の正誤形式（問21〜30）は、選択肢 a. 正しい / b. 誤り を作る。
4. 解説の下書きを `content/private/explanations/<name>.json` に書く（category も決める）。理由の書き出しは「正しい。」「誤り。」「該当する。」などで始める。
5. `npx tsx scripts/assemble.ts <name>` で組み立てる。解説から読み取った正解が公式と違えば needs_review になる。ボス用は解説ファイルに `"pool": "midBoss"` などを書く。
   - ボス用の問題は本人が戦う前に見ないので、確認は自動検査だけ（公式の正解、未解決の字がない、設問数と配点が正解表と一致）。
   - 科目の大ボス（令和7年度、決定17）: `npx tsx scripts/extract.ts 7 <科目> <テキスト> 2025_examsogo_correctan.pdf --out=r7-<科目>-all` → `npx tsx scripts/boss-past.ts`（解説は公式の正解だけ、キーワードでグループ、出せない問題は `outdated`）→ `npx tsx scripts/assemble.ts r7-<科目>-all`。令和7・8年度の問題文、選択肢、正解をコマンドの出力に出さない（件数と問題番号だけ）。読みの照合用ページにも、ボス用の問題にしか出ない語は載せない。
6. `npm run validate` で検査し `content/private/dist/` に出す。`npx tsx scripts/review.ts <name>` で照合用ページを作る。

業法のグループ分け:

- 登録・管理者: 目的、定義・登録の要否、登録、営業保証金、旅行業務取扱管理者（選任・職務）
- 取引・書面: 料金、旅行業約款、取引条件の説明、書面、広告・誇大広告、標識、外務員、旅程管理
- 禁止行為・協会: 禁止行為、業務改善命令、登録の取消し、受託契約、旅行業者代理業、旅行サービス手配業、旅行業協会

## コマンド

| 目的                           | コマンド                                 |
| ------------------------------ | ---------------------------------------- |
| lint                           | `npm run lint`                           |
| 型検査                         | `npm run typecheck`                      |
| 単体テスト                     | `npm test`                               |
| E2E（WebKit 375/390）          | `npm run e2e`                            |
| サンプルの検査                 | `npm run validate:sample`                |
| 自作問題の検査                 | `npm run validate:original`              |
| 過去問の混入検査（build の後） | `npm run build && npm run check:private` |
| CI と同じ一式                  | `npm run ci`                             |
