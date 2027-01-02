# 毎朝の /today の X 投稿の作り直し — plan

DB の変更は無い（表・列・マイグレーションを作らない）。vercel.json も変えない（`sns-auto-plan` は JST 5:00〜22:55 の5分ごと、
`sns-send` は 7:00〜22:58 の2分ごと。窓の中に収まる、design-reviewer が確かめた）。

## 1. 差し替える所

```
api/cron/sns-auto-plan.js ─ runTodayPlan（snsTodayPlanner.js）
   cursor.today_body ……………… "morning" なら新しい型（既定は今の v3。config/today-variants.json は変えない）
   ├ 時刻の窓  todaySchedule(date, now, times) …… 時刻の組を引数に。既定は v3（§3）。isTodayRebuild も組を受ける
   ├ 型の決め  pickedType ………………………………………… 保存済みの morning の型を尊重。無ければ chooseMorningType（§4）
   ├ 本文      prepareBody・chooseBody ……………… body "morning" の分岐 → buildMorningPost（§5）
   ├ 作り直し  existingOutcome ………………………………… morning は材料を読み直し、本文の sha が変われば作り直す（§5）
   ├ 画像      captureImages ……………………………………… body "morning" は HTML を撮る（§6）
   └ 下書き    writeTodayDraft・sourceDataOf ……… source_data.morning（型・材料の要約・本文の sha）を足す
middleware.js /x/today …………………………………………………… 札の正規表現を ([abc]|m[1-4]) に広げる
```

- v3 の 07:00 と新しい 08:15 は同時に動かない（cursor で1つ）。cursor を入れた日から 07:00 が止まり 08:15 が始まるので、投稿が0本の日を作らない
- v3 の既存の verify（config を直に読む `sns-today-plan-scenes-6/7/b-3`）は変えずに通る（config は変えない）

## 2. 材料（読み取りだけ。service_role の PostgREST、`createPostgrestReader`）

材料の形（PR1 が `scripts/lib/pure/morningMaterial.js` の JSDoc の typedef で決め、PR2〜4 はそれを受ける）:
`{ date, sendAt, races: [{race_id, venue, rno, start, pct, level, alert5, alert6}], racesTotal, racesLive, alerts: [...], rookies: [...], yesterday: {...}|null, final: {...}|null }`

| 材料 | 表・列 | 使う型 |
|---|---|---|
| 今日の崩れやすさ | `morning_digest_days.notes.inCaution`。`racesTotal`（「今日の144レース」）と `races` の level=high の数（「崩れやすい47」）は分けて持つ。`racesTotal` は中止を含むので、画像の総数は `racesLive`（今日の `races` から中止の確定を除いた数）を使う。締切は一覧の `start_time` でなく `races.start_time`（#5929） | 全部 |
| 昨日の崩れやすさ | 昨日の `morning_digest_days.notes.inCaution.races` の level=high | 型2 |
| 今日のアラート | `outer_alert_predictions`（race_date=今日、`alert5_band`・`alert6_band` が非 NULL）、名前・級は `race_entries` | 全部 |
| 昨日のアラートの結果 | `outer_alert_daily`（**race_date=昨日**、generated_at が今日）の `alerts`（excluded の印つき。/ai-prediction と同じ母数） | 型2 |
| 昨日の1号艇の着 | `race_results` の rank1〜rank6、数えるのは `isCountedResult`（`src/pure/aiPredictionFavList.js`） | 型2 |
| 今日走る新人 | `rookie_daily`（race_date=今日）。月数は `debutSpan(first_run_date, today)`（DATE 型なのでそのまま、`src/pure/outerAlertRookieToday.js`） | 全部 |
| 優勝戦 | `race_conditions.race_stage`（`V3_FINAL`）と `race_series.kind`（sg・g1・g2・g3、D72）。`races.race_grade` は使わない（QC シリーズが G1 で入る、`docs/knowledge/data-definitions.md`） | 型4 |
| 優勝戦の6艇 | `outer_alert_predictions.p_win`（艇番の順）、今節の着順は同じ場の節の開始日〜昨日の `race_results`・`race_entries` | 型4 |
| 欠場・中止 | 本文に書く全レースを `pickRaceStatus` で読み、欠場の艇・中止のレースを候補から外してから選ぶ（v3 と同じ） | 全部 |

- 1000行で切れる表は `limit`・`offset` の輪で読む（`snsTodayDigestV3.js` の `readAll` を export して使う）
- 材料がそろったか: 今日の朝の一覧が公開済み・今日の `outer_alert_predictions` が1行以上・`outer_alert_daily` の昨日の行の generated_at が今日。
  そろわなければ `skipped: material_not_ready` で次の5分へ（07:40 の回は直近10日すべて 07:47 までに終わった）
- 昨日の結果がそろったか: 昨日の数えるレースが全部 `race_results` にある。無ければ型2 を選ばない

## 3. 時刻（組ごとの定数。v3 の値は変えない）

| 定数 | v3（今） | morning |
|---|---|---|
| 計画の開始 `plan_from`・`notify_by` | 06:30 | 07:50 |
| 送る時刻 `scheduled_at`・`veto_until` | 07:00 | 08:15（作れた時刻が後ならその時刻） |
| 作れる最後 `latest` | 08:00 | 09:00 |
| 失効 `expires_at` | 08:30 | 09:30 |
| 締切に見立てる `deadline_at` | 09:00 | 10:00 |

- 153 の CHECK（notify_by < veto_until < deadline_at）と expiry_minutes=30、`max_source_age_seconds`（6時間）を満たす
- Slack の知らせの「08:00 までに」（`snsTodayPlannerStore.js`）は組の `latest` から作る

## 4. 型の選び方（純関数 `chooseMorningType`、`scripts/lib/pure/`）

入力: 材料の要約と、直近7日の today_digest の下書きの `source_data.morning.type`（store に読む口を足す）。出力: 1〜4。spec の表の順に当てる。
型4 の節の種類 `["sg","g1","g2","g3"]` は定数 `MORNING_FINAL_KINDS`（Q1 の答え D72）。

## 5. 本文（純関数 `buildMorningPost`、`scripts/lib/pure/`）と検査・作り直し（`scripts/lib/`）

- 型ごとの見出しの段と、共通の節を組み合わせる。文の型紙は引き渡しの全文から写す。件数の決まりは spec のとおり
- 応援の一言: `CHEERS[(日数(date − 2026-12-21) mod 5)]`
- 検査（`checkMorningPost`、pure からは xLength・禁止語の表を import できないので scripts/lib に置く）: 長文の長さ、禁止語、行頭の番号が無い、断り・リンクがある
- 作り直し: 下書きの後も送る時刻までは毎回、材料を読み直して本文を組み、`source_data.morning.sha` と違えば撮り直して書き換える（v3 の `checkV3Same` と同じ役）。
  送る直前の検査は picks のどれか1つでも欠場・中止なら全部を止める（`api/_lib/snsClaimCheckReaders.js`）ので、これが無いと欠場1つでその朝が落ちる
- 追跡の URL: `todayTrackingUrl(date, "m{型}")`

## 6. 画像（純関数 `morningImageHtml(type, data)`、`scripts/lib/pure/` → Chromium）

- 見本の HTML（gen-*.cjs）を、データを引数で受ける純関数に写す。CSS は同じ文字列の中に持つ（外部の読み込みなし）
- `api/_lib/snsHeadless.js` に `screenshotHtml({ html, width })` を足す（`page.setContent` → `document.fonts.ready` → 要素の高さで撮る）。起動・回数の上限・後始末は今の `open` と同じ物
- 幅 1080・deviceScaleFactor 1。見出しと要の数字を上の 1350px に置く（試験は、要の数字の要素の下端が 1350px より上かを Linux の CI で撮って見る）

## 7. 試験（新しい `scripts/maintenance/verify-*.js`。既存の verify は変えない）

| 試験 | 見ること |
|---|---|
| verify-morning-post-type.js | 型の選び方: 型4（SG〜G3・一般戦と QC を除く・複数の決め方）、型1（昨日が型1 なら外す）、2・3 の交互（7日を遡る）、結果の未そろいで型2 を外す、受け皿で0本にしない |
| verify-morning-post-body.js | 12/21 の材料（見本の data/ の値）で、見本の文の型＋規則で選んだ3件の本文になる。件数の決まり・応援の一言の回り・検査が落とす物・欠場の艇を外す |
| verify-morning-post-image.js | HTML に要の値が入る、断り、型4 に「20歳以上」が無い、「数え」が無い。Linux では1枚撮り、幅 1080 と要の数字が上の 1350px にあるか |
| verify-morning-post-plan.js | cursor が無い日は v3 の時刻と本文のまま、"morning" の日は 08:15 の組・型の保存・材料が変われば作り直す |
| verify-x-today-redirect-m.js | `/x/today?d=日付-m1` が utm_content を残す |

## 8. 戻しと、初日

- 戻し: cursor から today_body を消す（本番の SQL 1文）。次の5分から v3 に戻る（その日の 07:00 を過ぎていれば翌朝から）
- shadow では画像を撮らない（`runTodayPlan` は live でなければ本文だけで返る）。撮影は §7 の Linux の試験で確かめる。本番は x=manual で、下書きは Slack に届き、X へ出すのはオーナーの手（Q2、D71）
- 範囲外: `scripts/sns/today-picks.js` は course_win も digest_v3 も無い下書きを型 a と読み、思考投稿の対象の判定に使う。morning の下書きの扱いを持ち主へ知らせる
