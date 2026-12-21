# Supabase のログの誤りと時間切れ（2026-12-20 の1日）

調べた日: 2026-12-21。材料は Supabase の edge_logs・postgres_logs（窓口のセッションが読んだ件数）と、本番 DB の読みだけ（`scripts/db/ro-query.js`、claude_ro）。
ダッシュボードの「Database 46.6% errors」は Postgres のログの行のうちエラーの行の割合で、要求の失敗率ではない。

## まとめ

| # | 何が | 件数/日 | 出所 | 手当て |
|---|---|---|---|---|
| 1 | `race_entries?racer_id=in.(undefined)` の 400 | 377 | `getRaceRacerFormBreakdown`（`src/services/raceQueries.js`）が null だけを外し undefined を通す。日付の窓（6/17〜7/1）は E2E の固定のレース `2026-09-29-16-12` の90日前と合う（推定: E2E の素通し） | #5337 で直した（null・undefined を外す） |
| 2 | `racer_id=eq.abc` の 400 | 約90 | `/racer/abc`（`e2e/racer-page-seo.spec.js` が開く）で、出走履歴（`fetchRacerEntriesSince`）と F・L の材料（`getRacerFlyingMaterial`）が番号を検査せず読む。手元の E2E で2種3本を再現 | #5337 で直した（数字でない番号は読まない） |
| 3 | statement timeout | 94 | 下の「3 の見立て」 | コードの直しの案。DB の変更は要らない見込み |
| 4 | `outer_alert_predictions?race_date=eq.2026-12-05` の直の読み | 約2.3万 | E2E（推定。下の「4 の見立て」） | 録画の撮り直しか、素通しを止める（作り手が変えてはならない所なので人の判断） |

## 3 の見立て（時間切れ）

前提: `anon` の `statement_timeout` は 3s（`authenticated`・`authenticator` は 8s）。`api/predictions/[date].js` も anon の鍵で RPC を呼ぶので 3s で切れる。
DB は `shared_buffers` 512MB・`effective_cache_size` 1.5GB の小さい計算機で、メモリは7日で89%（窓口の読み）。
同じ時刻に重い読みが重なると、ふだん 0.1s の読みも 3s を超えうる。

### race_odds の like（主因の候補）

- `race_odds` は表で 283MB（行 約22万）。索引は `(race_id, captured_at)`・`(race_id, window_min)` で、DB の照合順序は `en_US.UTF-8`
- `like 'YYYY-MM-DD%'` は照合順序が C でない btree の範囲に変えられず、索引の全体を濾す。`select race_id from race_odds where race_id like '2026-12-20%'` で 763ms（74,217 ブロック、11万行を捨てる）。列を足すと本体の読みが増えてさらに遅く、キャッシュも追い出す
- 呼び手: `src/services/sherlockService.js` の `race_odds`・`race_entries`・`exhibition_data` の3本が `like("race_id", \`${targetDate}%\`)`
- 案（DB の変更なし）: `.gte("race_id", date).lt("race_id", 翌日)` の範囲で書く（同じ読みが 763ms → 55ms、1,008行で同じ件数。race_id は `YYYY-MM-DD-VV-RR`。照合順序が en_US では記号の並びが当てにならないので、`~` 等の番兵でなく翌日の日付で閉じる）。ほかに `like` で race_id の頭を引く所があれば同じく（`grep -rn 'like("race_id"' src api`）

### get_predictions_by_date・_light（500 が41・13）

- 本番で今日・昨日・過去の日を `explain analyze`: 全部入りは 73〜208ms（約1万ブロック、JSON 2.7MB）、light は 48〜54ms（JSON 1.0MB）。索引は全ての子の表で race_id が先頭にあり、計画は問題ない
- 1回は軽いので、時間切れは「同時の重い読み（上の like・朝夕のバッチの書き込み）と重なった時」か「キャッシュに無い日を読む時」と見る（推定。どの日付・時刻で切れたかは edge_logs で確かめていない）
- 返りが大きい（2.7MB）こと自体が重さの源。全部入りの読み手は画面の「直前情報」等に限られるかを見て、要らない欄（`turnPrediction`・`racerStats`）を light に寄せる案がある
- Edge（`/api/predictions`）が落ちると画面が同じ RPC を直に呼び直す（`src/services/predictionQueries2.js`）。混んでいる時に負荷が倍になる。Edge の 500 のときは直に呼ばない（または待ってから1回）が案
- 確かめの手順: 時間切れの行の時刻と `target_date` を edge_logs から出し、バッチ（scrape・generate）の時刻と重なるかを見る

### get_racer_front_taking_counts

- 6選手で 21ms（約1万ブロック・1,081走）。選手の数にほぼ比例する
- 一覧の札（`useRacerLabelsByRow`。外枠の警報・新人の一覧）は表示中の全レースの選手をまとめて1本で数える。100人なら約17万ブロックで、冷えていれば 3s に届きうる（推定）
- 案: 呼び手で選手を数十人ずつに分けて並べる。DB 側で足すなら `race_entries (racer_id, race_id) include (boat_number)` の索引で本体の読みを減らせるが、今の `(racer_id, race_id desc)` でも足りており優先は低い

## 4 の見立て（2026-12-05 の外枠の読み）

- E2E は録画の時刻に時計を固定し（`e2e/recording.json` の `recordedAt` が `2026-12-05T09:15:18Z`）、録画に無い `/rest/v1/*` は本番へ素通しする（AGENTS.md の E2E の項）
- `outer_alert_predictions` は 12/10 から行があり（本番で12/10〜12/21 を確認）、12/5 の録画に入っていない。よって E2E の中でホーム・一覧・レースの頁が開くたびに `race_date=eq.2026-12-05` を本番へ読みに行く。本物の利用者は今日の日付を読むので、12/5 を1日2.3万回読む者は E2E のほかに見当たらない
- 1 の `in.(undefined)` も E2E の固定のレースの日付の窓と合い、同じ素通しから出ていると見る（推定）
- 手当ての案: (a) 録画を撮り直す（12/10 以降の時刻にする）。(b) 素通しをやめ、録画に無い読みは空か失敗で返す。どちらも `e2e/fixtures.js`・録画の運用に触るので、作り手でなく人が決める

## 確かめていないこと

- 1 の undefined が E2E のどの試験から出るか（`racer_id` の欠けた行がどこで作られるか）は特定していない。コードの直しはどこから来ても効く
- 3 の時間切れの時刻・日付の分布（edge_logs を読めるセッションで要確認）
