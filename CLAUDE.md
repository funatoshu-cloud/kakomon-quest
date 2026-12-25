# CLAUDE.md

- 仕様は PLAN.md。矛盾や不足があれば、実装前に質問する。
- iPhone 縦持ちを先に作り、375px と 390px で確認する。
- content/private/ の内容を、コミット、ログ、テスト、サンプルに含めない。
- 令和8年度とボス用の問題文を、本人への報告に表示しない。
- 正解は公式の正解表だけから取る。推測しない。
- AI が書いた解説は status: "draft"。条文番号を推測しない。
- 問題 ID とグループ ID を変更しない。Attempt は追記のみ。
- src/domain/ では Date.now() と Math.random() を直接呼ばない。
- 完了報告の前に lint、型検査、テストを実行し、結果を示す。

## 決定事項（PLAN.md の補足）

- `explanation.perOption` のキー: single / multi は choices の全 ID、combination は statements（a〜d）の全 ID。過不足はスキーマで拒否する。
- `status: 'void'` は全員正解の設問。通常戦に出さず、ボス戦では回答に関係なく配点を加点する。
- 自作サンプルの ID は `sample-` で始め、`source.kind: 'original'` にする。過去問の ID は `r{年度}-{科目}-q{番号}`。
- スキーマは `src/content/schema.ts`、グループ定義は `src/config/areas.ts`。

## コマンド

| 目的                           | コマンド                                 |
| ------------------------------ | ---------------------------------------- |
| lint                           | `npm run lint`                           |
| 型検査                         | `npm run typecheck`                      |
| 単体テスト                     | `npm test`                               |
| E2E（WebKit 375/390）          | `npm run e2e`                            |
| サンプルの検査                 | `npm run validate:sample`                |
| 過去問の混入検査（build の後） | `npm run build && npm run check:private` |
| CI と同じ一式                  | `npm run ci`                             |
