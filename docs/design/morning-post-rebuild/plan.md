# 毎朝の /today の X 投稿の作り直し — plan

spec の「流れ」と「型の選び方」をどう作るか。DB の変更は無い（新しい表・列・マイグレーションを作らない）。vercel.json も変えない
（`sns-auto-plan` は JST 5:00〜22:55 の5分ごと、`sns-send` は 7:00〜22:58 の2分ごとに既に動いている）。

## 1. 差し替える所

```
api/cron/sns-auto-plan.js ─ runTodayPlan（snsTodayPlanner.js）
                              ├ 時刻の窓  todaySchedule ……………… 型ごとの時刻の組を渡せるようにする（§3）
                              ├ 型の決め  pickedType ……………………… config の current.body が "morning" の日は §4 の選び方
                              ├ 本文      prepareBody・chooseBody … body "morning" の分岐を足す → snsMorningPost.js
                              ├ 画像      captureImages ……………………… body "morning" は HTML を撮る → snsMorningImage*.js
                              └ 下書き    writeTodayDraft …………………… 変えない（source_data に morning の型・材料の要約を足すだけ）
```

- 切り替えは `config/today-variants.json` の `current` を `{ "id": "m", "body": "morning" }` にすること。v3 の組み手は残す（戻すときは config を戻すだけ）
- v3 の 07:00 と新しい 08:15 は同時に動かない（current は1つ）。切り替えの PR で 07:00 が止まり 08:15 が始まるので、投稿が0本の日を作らない

## 2. 材料（読み取りだけ。service_role の PostgREST、`createPostgrestReader`）

| 材料 | 表・列 | 使う型 |
|---|---|---|
| 今日の崩れやすさ | `morning_digest_days.notes.inCaution.races`（race_id・pct・level・start_time。`src/pure/todayInCautionNotes.js` の形） | 全部 |
| 昨日の崩れやすさ（朝に出ていた値） | 昨日の `morning_digest_days.notes.inCaution.races` のうち level が崩れやすい物 | 型2 |
| 今日のアラート | `outer_alert_predictions`（race_date=今日、`alert5_band` か `alert6_band` が非 NULL）、選手名・級は `race_entries` | 全部 |
| 昨日のアラートの結果 | `outer_alert_daily`（race_date=今日）の `alerts`（昨日の全件、excluded の印つき。/ai-prediction と同じ母数） | 型2 |
| 昨日の1号艇の着 | `race_results` の rank1〜rank6。数えるレースは `isCountedResult`（`src/pure/aiPredictionFavList.js`） | 型2 |
| 今日走る新人 | `rookie_daily`（race_date=今日）＋ `src/pure/outerAlertRookieToday.js` の `debutSpan`。月数は first_run_date を JST に直して数える | 全部 |
| 優勝戦 | `race_conditions.race_stage`（`V3_FINAL`）、グレードは `race_series.grade`（`snsTodayDigestV3.js` の `loadTodayV3Material` と同じ読み方） | 型4 |
| 優勝戦の6艇 | `outer_alert_predictions.p_win`（艇番の順）、今節の着順は同じ場の節の開始日〜昨日の `race_results`・`race_entries` | 型4 |

- 1000行で切れる表（outer_alert_predictions・race_results・race_entries）は `readAll` と同じ `limit`・`offset` の輪で読む
- 材料がそろったかの判定（§3 の「待つ」）: 今日の `outer_alert_predictions` が1行以上、今日の `rookie_daily` が書かれている（0人の日は outer_alert_daily の今日の行で代える）、
  今日の朝の一覧が公開済み（今の `digest.day.generated_at`）。そろわなければ throw せず `skipped: material_not_ready` で次の5分へ
- 昨日の結果がそろったか: 昨日の数えるレースが全部 `race_results` にあり、`outer_alert_daily` の今日の行がある（無ければ型2 を選ばない）

## 3. 時刻（型の組ごとの定数。v3 の値は変えない）

| 定数 | v3（今） | morning |
|---|---|---|
| 計画の開始 `plan_from`・`notify_by` | 06:30 | 07:50 |
| 送る時刻 `scheduled_at`・`veto_until` | 07:00 | 08:15（作れた時刻が後ならその時刻） |
| 作れる最後 `latest` | 08:00 | 09:00 |
| 失効 `expires_at` | 08:30 | 09:30 |
| 締切に見立てる `deadline_at` | 09:00 | 10:00 |

- 153 の CHECK（notify_by < veto_until < deadline_at）と expiry_minutes=30 を満たす
- `todaySchedule(date, now, times)` に組を渡す。runTodayPlan は窓を見る前に config の current.body を読んで組を決める
- 載せるレースは締切が送る時刻より後の物だけ（今と同じ）。送る直前の検査（欠場・中止）は本文に書いた全レースを picks に入れる

## 4. 型の選び方（純関数 `chooseMorningType`）

入力: 今日の材料の要約・昨日の型（昨日の today_digest の下書きの `source_data.morning.type`。無ければ null）・前回の型2/型3。
出力: 1〜4。spec の表の順に当てる。条件の値は定数で持つ（型4 のグレード `["SG","G1"]` は Q1 の答えで変える）。

## 5. 本文（純関数 `buildMorningPost`）

- 型ごとの見出しの節と、共通の節（アラート3件・新人3人＋応援の一言・締め・断り・タグ）を組み合わせる。文の型紙は引き渡しの全文から写す
- 応援の一言: `CHEERS[(日数(date − 2026-12-21) mod 5)]`
- 検査（`checkMorningPost`）: `xPostValid(text, { long: true })`、禁止語（`V3_BANNED_PHRASES` と同じ表）、行頭に番号が無い、断りがある、リンクがある
- 追跡の URL: `todayTrackingUrl(date, "m{型}")`（utm_content が `日付-m1` 等）

## 6. 画像（純関数 `morningImageHtml(type, data)` → HTML 文字列 → Chromium）

- 見本の HTML（gen-*.cjs）を、データを引数で受ける純関数に写す。CSS は同じファイルの中に持つ（外部の読み込みなし、フォントは端末の日本語フォント）
- `api/_lib/snsHeadless.js` に `screenshotHtml({ html, width })` を足す（`page.setContent` → `document.fonts.ready` → 要素の高さで撮る）。
  起動・回数の上限（maxInspections）・後始末は今の `open` と同じ物を使う
- 幅 1080・deviceScaleFactor 1。見出しと要の数字は上の 1350px に収める（型2・型3 は表を下に置く）
- 撮れなければ 09:00 までは次の5分にやり直し、過ぎたら「作れなかった」（今の TODAY_LATEST の知らせと同じ道）

## 7. 試験（CI が呼ぶ所、`scripts/maintenance/verify-*.js`）

| 試験 | 見ること |
|---|---|
| verify-morning-post-type.js | 型の選び方: 優勝戦の日→4、1位にアラート→1、2・3 の交互、昨日と同じ型を選ばない、結果の未そろいで型2 を外す、0本にしない |
| verify-morning-post-body.js | 4つの型の本文が 12/21 の見本の全文と一致する（材料を見本の値で与える）。アラートは締切が早い順・送る時刻より前を除く、応援の一言の回り、検査が落とす物 |
| verify-morning-post-image.js | HTML に見本の要の値（割合・締切・艇番・名前）が入る、断りの文、型4 に「20歳以上」が無い |
| verify-morning-post-schedule.js | morning の時刻の組が CHECK を満たし、v3 の値が変わっていない |

- 既存の verify の期待は変えない（v3 の組み手・時刻はそのまま残すため）
- Chromium で撮るのは本番と同じ起動の部品が要るので、CI（Linux）の `verify-sns-japanese-font.js` と同じく Linux だけで1枚撮って大きさを見る

## 8. 戻し

- config の current を v3 に戻す PR 1つで 07:00 の v3 に戻る（コードは両方残す）
