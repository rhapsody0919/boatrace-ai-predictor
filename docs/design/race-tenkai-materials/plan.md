# 展開の材料カード — 設計（plan）

## 実装前にコードで確かめたこと（2026-12-20、origin/master 70f8ef329）
| 確かめ | 結果 | 出所 |
|---|---|---|
| `makuri_expected` はまくり1種か | まくりだけ（`winning_technique = 'まくり'` の基準を平均） | docs/db-migration/238_racer_technique_365.sql の `compute_racer_course_technique_stats` |
| まくり差し・差しの期待の列 | 無い（基準の表 `venue_course_technique_baseline` は nige・makuri・nigashi の率だけ） | 098_morning_data_digest.sql |
| 基準・期待の窓 | 表の全期間（`MIN/MAX(race_date)`、2025-12-02〜）。365日の窓は決まり手の件数の4列だけで期待は無い | 同上 |
| 勝った艇のコースが行にあるか | 無い。`result.actual_course_N` は行の組み立てで本人の分だけ読んでいる | src/services/racerScopedRaceRows.js `buildRowCourse` |
| 展示タイム・展示進入 | 有る。`useExhibitionCourseRows` の行（`exhibition_time`・`exhibition_course`）。追加の取得なし | src/hooks/useExhibitionCourseRows.js |
| 6艇の走の取得 | `scopedByRacer` を `recordsBeforeEachRace` でレース前に絞った物が `LowerCards` に既に渡る | RaceWakuInfoTabBody.jsx |

行にキーを足すと既存 verify の期待（ROW_KEYS・キャッシュの版）が変わる（design-reviewer 指摘1）。→ DB の変更は要らない（`db-draft.md` は作らない）。まくり差し・差しの期待も縦線にしたければ基準の表に列が要る（別の判断。今回は縦線をまくりだけと画面に明記する）。

## 構成
```
RaceWakuInfoTabBody → LowerCards → TenkaiMaterialsCard（新）
   scopedBefore（既存）              ├ buildTenkaiRows()  src/pure/tenkaiMaterials.js（新・純関数）
   （展示の行はカードが自分で取る。                └ useTenkaiInputs() 新 hook: getRaceMotorMaintenanceBreakdown（キャッシュ共有）の成否つき ＋ getRacerCourseExpected()
    LowerCards に渡る props は増やさない）
racerScopedRaceRows.js: 行に winnerCourse を足す
```
- `buildTenkaiRows({ players, scopedBefore, maintenanceRows, expectedByRacer })` → 行の配列（コース順）。画面は描くだけ
- `getRacerCourseExpected(racerIds)`: 既に同じ表を読む `racerQueries12.js` に足す。`racer_course_technique_stats` から `racer_id, course, runs, nige_expected, makuri_expected` を最大36行（1000行に届かない）。`withCache`
- 外のまくり系の目安の表は `src/pure/tenkaiMaterials.js` の定数（出典 wall-course23.md を注釈）

## PR の分け方（各300行・5ファイル以内、積まない）
| PR | 中身 |
|---|---|
| 1 docs | この4ファイル（content-index はここ。PR 4 には入れない） |
| 2a データの行（H5） | `winnerCourse`（racerScopedRaceRows.js）、キャッシュの版 v12→v13（racerQueries2.js。上げないと v12 の行で外のまくり系が黙って0走になる）、既存 verify の期待の更新2本（`verifyData/racer-scoped-race-rows.js` の ROW_KEYS・`racer-scoped-race-rows-scenes.js` の v12）。既存の期待を変えるので H5（窓口の判断）。緩めでなく項目の追加と版の更新 |
| 2b 計算 | `src/pure/tenkaiMaterials.js`（決まり手の順は引数で受ける。`src/pure` は `src/utils` を読めない）・`getRacerCourseExpected`（racerQueries12.js）・`verify-tenkai-materials.js` |
| 3 見た目 | `TenkaiMaterialsCard.jsx`・`.css`・hook。どこにも置かない |
| 4 登録 | `LowerCards` の末尾に全幅の1段、ja の訳（common.json）、新しい layout spec（既存 spec は変えない）。録画に無い取得は route で差し替える |

## 試験
- verify（PR 2）: 想定コース順・1コースの逃げ・2〜6コースの内訳・外のまくり系（winnerCourse が外かつまくり系だけ数える）・30走未満・展示順位の同順位・期待が無いとき縦線なし・実進入が想定と違う走を数えない
- e2e/layout（PR 4）: 375・1440 で横あふれなし、既存の3列のカードの数が3のまま、新カードがその下の全幅
- 撮り: ライト・ダーク × 375・1440 を `tenkai-shots/` へ

## 審査
design-reviewer（設計）→ 実装後 visual-designer・boatrace-fan-reviewer（P0・P1 を0に）・wording-editor・data-accuracy-verifier。

## 審査で出た未検証
- `makuri_expected`・`nige_expected` の実際の分布（コース別の大きさ）は本番に繋がず未検証。例の「11%」「55%」は例。縦線で全艇が「期待より上」に見えないかは、撮りの後に依頼元の読み取り経路で確かめる
- 縦線の見せ方（まくりの区間にだけ重ねる）は撮りで読み違えを確かめる
