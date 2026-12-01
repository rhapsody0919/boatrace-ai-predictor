# 会場ページの「今節のモーター」（plan）

- Linear: [BOA-1744](https://linear.app/boat-ai/issue/BOA-1744)。数え方は [BOA-1743](https://linear.app/boat-ai/issue/BOA-1743) とそろえる
- 見せ方はオーナーが 2026-12-01 にモック第2版で承認した（票のコメント「オーナー承認」が正本）。この文書は作り方だけを決める
- 推移の図は、レーン A の共通の部品（#3977、`src/components/common/TrendLegend.jsx`・`src/pure/endLabelLayout.js`）の上に作る
- 元にした物: 2026-12-01 の X の投稿（びわこ G3）。ファン4人の議論とモックは非公開の置き場にある（`~/.config/ryujin/private/boa-1744/`）

## 承認された形（要約）

```
会場ページ（/venue/:venueCode）
├ 見出し・今日の概要
│   └ ページ内リンク「今節のモーター（3つの率の上位・下位と推移）を見る ↓」  ← 足す
├ 節の帯（VenueMeetBanner。今のまま）
├ レース一覧（今のまま）
├ 今節のモーター  ← 新しい節（id="venue-meet-motors"）
│   ├ 表: 号機｜使用者＋級｜1着率%｜2連率%｜3連率%｜走数｜今日の出番（R・締切・号艇の丸い札）
│   │      既定は3つの率のどれかで上位・下位5機に入った機。並びは2連率の高い順。「全N機を見る」で開く
│   │      375px は走数と出番を名前の下へ
│   ├ 「3つの率の推移を見る ↓」
│   └ 推移の図: タブ［2連率｜1着率｜3連率］既定は2連率。月ごとの通算。上位5機は茶、下位5機は灰、ほかは薄い灰
├ コースの節（今のまま）
└ 記事
節の外の日: 新しい節は出さず「全機の2連率の順位 →」の1行だけ
```

## 数の定義

| 値 | 定義 | 出典・理由 |
|---|---|---|
| 対象の機 | 今節に使われる機（前検の行 ∪ 今節の出走表）。`getVenueMotorList` の `usedMotors` と同じ | `src/services/motorQueries4.js` |
| 使用者・級 | 今節の出走表で直近に乗った選手。まだ走っていなければ前検の選手。級は `race_entries.grade`（無ければ `racer_profiles`） | 同上の `makeUserOf`。級は 12/1 のオーナーの決定 |
| 期間 | 今の世代の初め（`venue_motor_start_dates`）から**前節まで**（今節の初日より前） | X の投稿と同じ。公式の2連率も節の終わりに更新されるので、節の間は値が動かない |
| 1着率・2連率・3連率 | 使用履歴の着順から集計。分母は着の付かない走（欠場・失格等）も含む走数 | BOA-1743 と同じ。`getMotorUsageHistory` の v3（BOA-549）と同じ数え方 |
| 上位・下位5機 | その率の前節までの通算で選ぶ。率ごとに選び直す。同じ値は機番の小さい方を先に | 12/1 のオーナーの決定 |
| 推移の点 | 月末ごとの通算。走数30未満の月は描かない | 30 は目安（根拠なし）。オーナー承認 |
| 今日の出番 | 今日の会場の出走表で、その機が出るレース（R・締切・艇番） | 1日最大72行 |

「前節まで」の通算なので、節の初日の前に分かることだけを使う（AGENTS.md「そのレースの時点で分からない値を使わない」）。

## データの取り方

**テーブル・列・マイグレーション・API は足さない。** 画面から既存のテーブルを匿名で読む。

```
VenueMeetMotorsSection（節が出たときだけ、画面に近づいてから取得）
  └ getVenueMeetMotors(venueCode)            src/services/motorQueries9.js（新）
      ├ getVenueMotorList(venueCode)          今節の機・使用者・節の範囲（既存）
      ├ getMotorGenerationStart(venueCode)    世代の初め（既存）
      ├ getRacesForVenueSince(venue, start, 初日の race_id)  前節までのレース（既存）
      ├ fetchAllByIn race_entries   race_id, boat_number, motor_number   （対象の機で絞る）
      ├ fetchAllByIn race_results   race_id, rank1〜rank6
      └ race_entries（今日の会場）  race_id, boat_number, motor_number, grade  ＋ races の締切
          ↓ 行のまま渡す
  src/pure/venueMeetMotors.js（新）
      ├ motorMeetRates(runs)          機ごとの走数と3つの率
      ├ motorMonthlyCumulative(runs)  月末ごとの通算（30走未満は null）
      ├ pickHighLow(motors, key, 5)   率ごとの上位・下位
      └ tableRowsOf(...)              表の既定の行（3つの率のどれかで上位・下位）と並び
```

### 画面で取る案を選んだ理由

| 案 | 取得 | 新しい物 | 判定 |
|---|---|---|---|
| A 画面で取る（推す） | 世代の全走。徳山で約2,100レース（`motorQueries.js` の注釈）×6艇＝約1.3万行。`race_id` 150件ずつの並列の取得で約15回 | 無し | レースページのモーターの推移（`motorQueries8.js` の `getMotorGenerationRuns`）が同じ回数をもう投げている。行は多いが、節が画面に近づいてからだけ取る |
| B API で集計して CDN に置く | 1会場1日1回 | `api/` の関数1本。新しい関数の費用（Vercel） | 画面の取得が遅いと分かってから。ADR-0103 の関門の内側に入る |
| C 夜の集計をテーブルに置く | 1回 | マイグレーション・夜の処理・db-apply | 重い。節の間は値が動かないので得が小さい |

- 行の数は見積もりで、本番では測っていない（未検証）。A で出したあと、取得にかかる時間が長ければ B に移す。B に移しても画面と `src/pure` はそのまま使える
- 1000行で黙って切れる（AGENTS.md「落とし穴」）ので、レース・出走表・結果は全部 `fetchAllByIn`・`.range()` の輪で取る
- 取得の失敗は throw し、節は `InlineFetchError` を出す。「データなし」にしない。世代が分からない会場（`venue_motor_start_dates` に行が無い）は、節を出さず全機の順位へのリンクだけを出す

## 推移の図と共通の部品

レーン A との合意（2026-12-01）。

- 系列の形は `{id, points, tone, label: {badge, value, sub}}`。`TrendSeries` に `tone` を足す（`boat` の代わり）。クラスは `tl-s-hi1`〜`hi5`・`tl-s-lo1`〜`lo5`・`tl-s-muted`。線の色は CSS 変数 `--tl-core`・`--tl-edge`
- 色のトークン（`src/styles/design-tokens.css`）を足す。値はモックの物

| 段 | ライト（上位 茶） | ダーク（上位 茶） | ライト（下位 灰） | ダーク（下位 灰） |
|---|---|---|---|---|
| 1 | #5a3410 | #f0c88e | #3d454f | #e3e6ea |
| 2 | #7a4a1c | #e2b175 | #545c66 | #c6cbd1 |
| 3 | #986128 | #d39b5e | #6c747d | #aab0b8 |
| 4 | #b47a3a | #c0864a | #858c94 | #8f969f |
| 5 | #cc9550 | #a9723b | #9ea4ab | #767e88 |

  ほかの機（muted）はライト #cfc8ba、ダーク #34445c。上位・下位の表の地は茶・灰の薄い塗り（セルの内側の角丸。行の罫線を残す）
- 右端の札は号機（数字だけ、艇の丸い札ではない）・値・sub（使用者と級）。375px は sub を隠す。`endLabelLayout` の `group`（hi・lo）と `groupGap` で群の間をあける。ずらした札には引き出し線
- 押したときは `TrendPickFrame`（図の下の決まった枠）に、その月の10機の号機と値。灰の機は「ほか N 機」と数だけ
- 縦軸は率ごとに描く点の最小・最大を10刻みで外へ丸める（design-system 7番）

## PR の分け方（1つ 300行・5ファイルまで）

| # | 中身 | 主なファイル | 試験 |
|---|---|---|---|
| 1 | この設計 | `docs/design/venue-meet-motors/plan.md`・`content-index.json` | — |
| 2 | 計算 | `src/pure/venueMeetMotors.js` | `scripts/maintenance/verify-venue-meet-motors.js`（率の分母・30走・上位下位の選び直し・同じ値の並び・前節までの切り方） |
| 3 | 取得と表と置き場 | `src/services/motorQueries9.js`・`src/components/venue/VenueMeetMotorsSection.jsx`・同 `.css`・`src/pages/VenueRaceListPageView.jsx`・`src/locales/ja/common.json` | `e2e/venue-meet-motors.spec.js`（表の行・上位下位の印・全機を開く・節の外の1行・取得の失敗の表示）。録画の追加が要るか（e2e/fixtures の録画）は作るときに確かめる |
| 4 | 推移の図 | `src/components/venue/VenueMeetMotorsTrend.jsx`・`TrendLegend.jsx`（tone・号機の札・sub）・`TrendLegend.css`・`design-tokens.css` | 同じ e2e に図の試験を足すと既存の変更になるので、`e2e/venue-meet-motors-trend.spec.js` を新しく。`npm run test:layout` |
| 5 | ページ内リンク | `src/pages/VenueRaceListPageParts.jsx`・`common.json` | e2e（リンクで節へ飛ぶ） |

- 3 は5ファイルちょうどで、行数が 300 を超えそうなら「全機を見る」を 5 に回す
- 2 と 4 は並べて作れる。3 は 2 の後、5 は 3 の後
- 画面の PR（3・4）は before/after（375・1440、ライト・ダーク）を窓口へ。モックとの差は mock-diff-checker で見る
- i18n: 新しい節は ja だけ（`TRANSLATED_PATHS` は変えない）。選手名に `translate="no"`

## 断りと言葉

- 予測を出す UI ではない（過去の実績の割合）。断りは既存の定型（ja common.json の「過去の実績の割合で、今日の結果を保証するものではありません。」）
- 注: 「率は使用履歴の着順から当サイトが集計した通算（走数30未満の月は描かない）で、会場公式の値と少し違うことがある。モーターの値で、乗った選手の級の差も含む。」（「数える」は禁止語なので使わない、glossary.md）

## 範囲の外（別の票の候補）

- ST の列: データは `race_entries` と `race_start_timings` を突き合わせて取れるが、モーターが ST に効くかが未検証。data-scientist で確かめてから
- 節のページ（`/venue/:code/meet/:startDate`）への複製
- 取得が遅いときの B（API）への移行
