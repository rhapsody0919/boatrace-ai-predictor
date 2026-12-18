# 会場ページの「今節のモーター」（plan）

- Linear: [BOA-1744](https://linear.app/boat-ai/issue/BOA-1744)。率の数え方は [BOA-1743](https://linear.app/boat-ai/issue/BOA-1743)（レーン A が持つ）と共有する
- 見せ方はオーナーが 2026-12-01 にモック第2版で承認した（票のコメント「オーナー承認」が正本）。この文書は作り方だけを決める
- 推移の図は、レーン A の共通の部品（#3977、`src/components/common/TrendLegend.jsx`・`src/pure/endLabelLayout.js`）の上に作る
- 審査: system-architect・design-reviewer（2026-12-01）の指摘を反映した版。本番 DB には繋いでいないので、行数・時間は未検証

## 承認された形（要約）

```
会場ページ（/venue/:venueCode）
├ 見出し・今日の概要
│   └ ページ内リンク「今節のモーター（3つの率の上位・下位と推移）を見る ↓」  ← 足す
├ 節の帯（VenueMeetBanner。今のまま。SG・G1・G2 の日だけ出る）
├ レース一覧（今のまま）
├ 今節のモーター  ← 新しい節（id="venue-meet-motors"）
│   ├ 表: 号機｜使用者＋級｜1着率%｜2連率%｜3連率%｜走数｜今日の出番（R・締切・号艇の丸い札）
│   │      既定は3つの率のどれかで上位・下位5機に入った機。並びは2連率の高い順。「全N機を見る」で開く
│   │      375px は走数と出番を名前の下へ
│   ├ 「3つの率の推移を見る ↓」
│   └ 推移の図: タブ［2連率｜1着率｜3連率］既定は2連率。各節の終わりまでの通算（2026-12-18 に月末ごとから変更）。上位5機は茶、下位5機は灰、ほかは薄い灰
├ コースの節（今のまま）
└ 記事
節の外の日・走の少ない節: 新しい節は出さず「全機の2連率の順位 →」の1行だけ
```

## 状態の決め方

| 状態 | 判定 | 出す物 |
|---|---|---|
| 節の中 | `getSeriesOfDate(venue, 今日)` が節を返す（`race_series`。順延も込み。帯と同じ取得だが、帯は SG〜G2 しか出さないので帯の有無では決めない） | 節 |
| 節の外 | 節を返さない | 1行（全機の順位へのリンク） |
| 走が少ない | 選べる機（前節までの走数が下限以上）が10機未満。新しい世代の最初の節は全機0走 | 1行＋「入れ替え後の走がまだ少ないため」 |
| 世代が分からない | `venue_motor_start_dates` に初日の時点の行が無い | 1行 |
| 取得の失敗 | どれかの取得が throw | `InlineFetchError`（「データなし」にしない） |

節の初日（`meetStart`）は画面の層で `getSeriesOfDate` から取り、取得の関数に引数で渡す。`getVenueMotorList` の `seriesRange`（出走表の連続した日。中止の日で途切れる、`src/utils/venueMotorRanking.js:113,133`）は使わない。帯と節の切れ目の正本を1つにするため。データ層から schedule の領域を直に読むと `domain-direct` に当たるので、引数で渡す。

## 数の定義

| 値 | 定義 | 出典・理由 |
|---|---|---|
| 対象の機 | `getVenueMotorList` の行のうち使用者（`racerId`）がある機（前検 ∪ 今節の出走表）。会場サイトの値がある会場は返す行に全機が入るので、この絞りが要る | `motorQueries4.js:194-216,299` |
| 使用者 | 今節の出走表で直近に乗った選手、無ければ前検の選手（`makeUserOf`） | 同上 |
| 級 | 今節の出走表の `race_entries.grade`（"A1"）。まだ走っていない選手は `racer_profiles.grade_at_scrape`（"A1級"）から「級」を外す | `makeUserOf` は級を返さない。docs/knowledge/data-columns.md の級の行 |
| 期間の起点 | max（初日の時点の世代の初め `motorGenerationStartAsOf`, 読めるデータの最古）。起点の日を注に出す | レースページ（`motorQueries8.js:14-28`）とそろえる。races の最古は 2025-12 で、それより前に入れ替えた会場は通算の頭が欠けるため（該当の会場の有無は未確認） |
| 期間の終わり | 今節の初日より前（`getRacesForVenueSince(venue, 起点, "${meetStart}-VV-00")`） | 「前節まで」。節の間は値が動かない。そのレースの時点で分からない値を使わない（AGENTS.md） |
| 1走の数え方 | 走ごとに `{finish, counted}`。`counted` は、レースが `isUsableRaceResult`（`src/utils/raceResultUsable.js`、`race_status` を見る）で使える結果で、**かつ欠場でない**（`race_results.actual_course_<艇番>` がある）走（部品化の取りまとめが 2026-12-01 に確定。3回目の確かめで、欠場を除くと7会場中6会場で公式に近づいた）。失格等の着の付かない走は分母に入れる | 欠場を除くのは部品化の取りまとめの調べ（2026-12-01、official-data-spec。2回目の確かめで公式の分母の方が小さいずれが残った。例 02 の63号機 公式 4/9・自前 4/11）による。画面の注か「?」に、モーター調子の節ごとの2連率と数え方が違うことを書く。`getMotorUsageHistory` v3 は欠場も分母に入れるので、モーター調子の使用履歴とは数え方が違う。判定は src/utils にあり src/pure から読めない（`pure-no-up`）ので、サービスの層で付けてから pure に渡す |
| 1着率・2連率・3連率 | `counted` の走のうち着が1以下・2以下・3以下の割合 | BOA-1743 と同じ |
| 走数0の機 | 率は「—」、上位・下位の対象外 | design-system 6番（少ない母数は強調から外す） |
| 上位・下位5機 | 前節までの走数が下限以上の機から、その率の通算で選ぶ。率ごとに選び直す。同じ値は機番の小さい方を先に | 下限は30走（目安（根拠なし）。線の描き始めと同じ値） |
| 推移の点 | 各節の終わりまでの通算（節の最終日は `race_series.end_date`。世代の初め以降で今節の初日より前に終わった節だけ。今節は点にしない）。**その節の最終日までの通算の走数**が30未満なら点を描かない。横軸は点のある最初の節から、縦軸は描く値（点・帯・平均）の最小・最大に5pt の余白を足して10刻みで外へ丸め、0 から始めない | 30 はオーナー承認（目安（根拠なし））。節ごとにしたのはオーナー決定 2026-12-18「案E」（月ごとの通算にする理由は記録に無かった。決まり motor-trend-window.md「公式の累積を節ごとの点で」に合わせた） |
| 今日の出番 | 今日の会場の出走表で、その機が出るレース（R・締切・艇番） | 1日最大72行 |

### 公式の2連率との食い違い（節の初日に限れば合う。2026-12-01 解けた）

窓口が本番を読んだ結果（2026-12-01、世代の初めが 6/1 以降の7会場）では、使用履歴から集計した通算の2連率が、出走表の公式のモーター2連率（`race_entries.motor_2rate`）と ±0.1 に入るのは15〜20%で、平均の差は2.2〜4.8点だった。ずれの元は部品化の取りまとめが official-data-spec で調べている。

- 会場ページのレース一覧のカードには、公式のモーター2連率（「モーター」の行）が既に出ている。この節の2連率と同じ画面に並ぶので、ずれは目に見える
- ずれの元（取りまとめの調べ、official-data-spec、未照合）: 出走表の `motor_2rate` は節の初日に固まる前節までの通算（docs/knowledge/data-definitions.md、BOA-830）で、前日までの通算と比べていたのが最有力。ほかに欠場を分母に入れていた（上の「1走の数え方」で除いた）。この節は「前節まで」なので、比べるなら**節の初日の出走表の `motor_2rate`** と、初日より前の通算を比べる。比べ直しは窓口の本番の読み取りで行う
- 窓口の2回目の確かめ（本番の読み取り、2026-12-01）: 節の初日の `motor_2rate` と前節までの通算を比べると、7会場で ±0.1 に75〜93%、平均の差0.11〜0.32点。この節は「前節まで」なので、レース一覧のカードの公式の2連率と並べても食い違わない見込み。画面の PR（3〜5）の止めは解いた（部品化の取りまとめ）
- 残っていたずれ（公式の分母の方が小さい）は欠場で、3回目の確かめで欠場を除くと7会場中6会場で差が下がった（例 04 は 0.13→0.08 点）。`counted` は上の「1走の数え方」で確定

### レースページの推移との違い

レースページのモーターの推移（`src/pure/motorGenerationTrend.js`）は公式の累計を節の点で描き、下限は20走。こちらは自前の集計を各節の終わりの点で描き（2026-12-18 に月の点から変更）、下限は30走。合わせないのは次の理由。

- 1着率は走ごとの公式の値が無い。3つの率を同じ物差しで並べるには自前で集計するしかない
- 数十機を1枚に描くので、機ごとの節（その機が走った節）で点を打つと横の位置がばらばらになる。会場の節の最終日（`race_series.end_date`）で全機を同じ日に切ってそろえる（月の点は決まり「節ごとの点」と合わず、オーナーが2026-12-18 に差し戻した）
- 注に「当サイトが集計した通算で、会場公式の値と少し違うことがある」を出す（オーナー承認の文）

## データの取り方

**テーブル・列・マイグレーション・API は足さない。** 画面から既存のテーブルを匿名で読む。

```
VenueMeetMotorsSection（節の中の日だけ。画面に近づいてから取得）
  meetStart = getSeriesOfDate(venue, today).start_date   （画面の層）
  └ getVenueMeetMotors(venueCode, meetStart)   src/services/motorQueries9.js（新）
      ├ getVenueMotorList(venueCode)               対象の機・使用者（{state:"error"} は throw に変える）
      ├ venue_motor_start_dates → motorGenerationStartAsOf(初日)
      ├ getRacesForVenueSince(venue, 起点, `${meetStart}-VV-00`)   前節までのレース
      ├ fetchAllByIn race_entries   race_id, boat_number, motor_number（機では絞らない。今節の機はほぼ全機）
      ├ fetchAllByIn race_results   race_id, race_status, rank1〜rank6
      ├ race_entries（今節の会場）    race_id, motor_number, racer_id, grade
      └ racer_profiles              racer_id, grade_at_scrape（まだ走っていない選手だけ）
          ↓ 走ごとに {motor, month, finish, counted} を作って渡す
  src/pure/motorFinishRates.js（新。BOA-1743 と共有）
      └ finishRates(runs)              {runs, rate1, rate2, rate3}。runs は {finish, counted} の並び
  src/pure/venueMeetMotors.js（新）
      ├ motorRates(runsByMotor)        機ごとの走数と3つの率
      ├ meetCumulative(runs, meetEnds, key) 各節の最終日までの通算（30走未満は null。2026-12-18 に月末の monthlyCumulative から置き換え）
      ├ pickHighLow(rates, key, 5, minRuns)
      └ tableRows(...)                 表の既定の行と並び
  今日の出番: getTodaySlots(venueCode)  別の取得・別のキャッシュ（鍵に日付）
```

- キャッシュ: `withCache` は 500KB を超える値を localStorage に置かない（`core.js:116-124`）。生の行は包まず、集計の後の結果を `venue-meet-motors-v1-${venue}-${meetStart}` で包む。前節までの値は節の間は変わらない
- 世代の全部の取得は `fetchAllByIn`（300件ずつ・ページ送り、`core.js:264-296`）。`in()` は1列にしか掛けられないので機では絞らない
- 取得の回数の見積もりは約25〜30回、行は徳山の約2,100レース×6艇で約1.3万行（`motorQueries.js:117` の注釈から。未検証）。レースページの推移（6基に絞る、推移を開いたときだけ）より行は多く、引き金も違う

### 画面で取る案を選んだ理由と、移る線

| 案 | 新しい物 | 判定 |
|---|---|---|
| A 画面で取る（採る） | 無し | ADR と矛盾しない。書き込みが無い |
| B API で集計して CDN に置く（前例 `api/analogy/contribution.js`） | `api/` の関数1本と費用。ADR-0103 の関門の内側 | A が遅いと分かってから |
| C 夜の集計をテーブルに置く | マイグレーション・夜の処理・db-apply | 節の間は値が動かないので得が小さい |

公開の後に測ること: 手元の Playwright で本番の会場ページを読むだけで開き、節が出るまでの時間と取得の回数を、世代の長い会場（徳山等）で測る。3秒を超える会場があれば B に移る（3秒は目安（根拠なし））。B に移っても `src/pure` と画面はそのまま使える。

## 推移の図と共通の部品

レーン A との合意（2026-12-01）と、審査で見つけた今の部品の足りない所。

- `TrendSeries` は `boat` から `tl-s-N` を作る。`tone`（`hi1`〜`hi5`・`lo1`〜`lo5`・`muted`）を受ける形を足す
- `TrendBadge`・`PickRow` は `BOAT_COLORS[boat]` を読むので、号機（例 45）を渡すと落ちる（`TrendLegend.jsx:17,88`）。号機は丸い札でなく数字の札にする口を足す
- `EndLegend` は `groupGap` を `endLabelLayout` に渡していない（`TrendLegend.jsx:51`）。`group` と `groupGap` を渡し、sub（使用者と級）を足す。375px は sub を隠す
- 色: この図にしか使わないので、`design-tokens.css` でなく既存の `tl-s-N` と同じ `TrendLegend.css` に置く（design-system の「2か所以上で使う物をトークンに」）。値はモックの物

| 段 | ライト（上位 茶） | ダーク（上位 茶） | ライト（下位 灰） | ダーク（下位 灰） |
|---|---|---|---|---|
| 1 | #5a3410 | #f0c88e | #3d454f | #e3e6ea |
| 2 | #7a4a1c | #e2b175 | #545c66 | #c6cbd1 |
| 3 | #986128 | #d39b5e | #6c747d | #aab0b8 |
| 4 | #b47a3a | #c0864a | #858c94 | #8f969f |
| 5 | #cc9550 | #a9723b | #9ea4ab | #767e88 |

  ほかの機（muted）はライト #cfc8ba、ダーク #34445c。表の地は茶・灰の薄い塗りをセルの内側の角丸にし、行の罫線を残す
- 押したときは `TrendPickFrame` に、その節の終わりまでの10機の号機と値。灰の機は「ほか N 機」と数だけ
- 縦軸は率ごとに、描く点の最小・最大に合わせる（design-system 7番）。目盛りは10刻み（この図の決め）

## PR の分け方（1つ 300行・5ファイルまで。新しい spec・verify は数えない、`prSize.js`）

| # | 中身 | 主なファイル | 試験 |
|---|---|---|---|
| 1 | この設計 | `docs/design/venue-meet-motors/plan.md`・`content-index.json` | — |
| 2 | 計算 | `src/pure/motorFinishRates.js`（BOA-1743 がこの上に作る）・`src/pure/venueMeetMotors.js` | `scripts/maintenance/verify-venue-meet-motors.js`（頭の注釈の1行目に守る物。分母の counted・走数0・下限・上位下位の選び直し・同じ値の並び・月末の通算・30走） |
| 3 | 取得と表（節の中だけ、全機の表） | `src/services/motorQueries9.js`・`src/components/venue/VenueMeetMotorsSection.jsx`・同 `.css`・`src/pages/VenueRaceListPageView.jsx`・`src/locales/ja/common.json` | `e2e/venue-meet-motors.spec.js`（新）。`page.route` で作り物の応答を返し、節の中・節の外・失敗の3状態を作る（前例 `basic-info-trend-motor-band.spec.js`。`route.continue`・`route.fetch` は使わない） |
| 4 | 推移の図 | `src/components/venue/VenueMeetMotorsTrend.jsx`・`TrendLegend.jsx`・`TrendLegend.css`・`common.json` | `e2e/venue-meet-motors-trend.spec.js`（新）。`npm run test:layout` |
| 5 | 上位・下位の既定の行と「全機を見る」、走が少ない状態、ページ内リンク | `VenueMeetMotorsSection.jsx`・`src/pages/VenueRaceListPageParts.jsx`・`common.json` | 3 の spec と別の新しい spec |

- 3 が 300 行を超えるなら、今日の出番の列を 5 に回す
- 2 と 4 は並べて作れる。3 は 2 の後、5 は 3 の後
- 既存の会場の e2e（`e2e/venue-*.spec.js`）は、スクロールで節に近づくと録画に無い取得が本番へ素通しする。3 で `E2E_REPLAY_STRICT=1` で回し、素通しが増えていないかを確かめる
- 画面の PR（3〜5）は before/after（375・1440、ライト・ダーク）を窓口へ。モックとの差は mock-diff-checker で見る
- i18n: 新しい節は ja だけ（`TRANSLATED_PATHS` は変えない）。選手名に `translate="no"`

## 断りと言葉

- 予測を出す UI ではない（過去の実績の割合）。断りは既存の定型（ja common.json の「過去の実績の割合で、今日の結果を保証するものではありません。」）
- 注: 「率は使用履歴の着順から当サイトが集計した通算（起点 YYYY/M/D、通算30走未満の月は描かない）で、会場公式の値と少し違うことがある。モーターの値で、乗った選手の級の差も含む。」（「数える」は禁止語なので使わない、glossary.md）

## 範囲の外（別の票の候補）

- ST の列: データは `race_entries` と `race_start_timings` を突き合わせて取れるが、モーターが ST に効くかが未検証。data-scientist で確かめてから
- 節のページ（`/venue/:code/meet/:startDate`）への複製
- 取得が遅いときの B（API）への移行
