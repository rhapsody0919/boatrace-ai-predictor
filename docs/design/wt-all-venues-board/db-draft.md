# 未審査の案。適用の根拠にしない

候補④ 段3「スリット隊形×コースの1着率・2着以内・3着以内」の前集計の表・読み・バッチの案。オーナーの決定（2026-12-04、窓口経由）: 全国だけで始める（期間と1号艇の級で切り替える。会場での切り替えは、見たいとなったときに月ごとに丸めた表を ADR の追記つきで作る）。同着は data-scientist の推奨（finish_order の順）。マイグレーションは作り手が作らない（AGENTS.md 安全の3）。審査を経た後、窓口が番号を付けて PR にする。審査: system-architect 2026-12-04（P1 2・P2 6・P3 8。直した所は末尾「審査で直した所」）。仕様は [spec.md](./spec.md)「作る順」の段3。本番 DB には接続していない（数は既存の文書の値と推測。推測は「推測」「未検証」と書く）。

## 目的と、言われた案が最短か
- 目的: 「スリット7形（＋形を問わない）×1〜6コース」の1着・2着以内・3着以内の率を、期間（直近90日・直近365日・全期間）と1号艇の級（全て・A1・A2・B級）で切り替えて出す。率の元の件数を毎晩数えておき、画面は数えない
- 言われた案（日・会場・級・形・コースの日ごとのセル）は最短に近いが、直す所が3つ。(1) コースを行でなく列にして、1行1（日・級・形）にする。(2) **会場の軸は匿名が読む大きい表から外す**（ADR-0113 決定4 の末尾「月ごと・軸1つずつ」と、約40万行＝1レース1行に近づく問題。1-4）。会場は印の表 `slit_course_days` だけに持つ。(3) 書きかけ・止まりを読み手が見つける印の表を足す。期間ごとの行は今は作らない（下の比較）
- 同じ原因で直す物: 先の2つの表（outcome_distribution・venue_technique_period_stats）の「会場ごとに消してから入れ直す・トランザクションなし・読み手が欠けを見る」を、この表では upsert＋書き終わりの印＋読みの整合の確認で防ぐ（spec「書き直しの最中・止まった会場への守り」）。先の2つの書き手の直しは範囲外（持ち主へ）

## 1. 表の形

### 1-1. 数える物（母集団と数え方。data-scientist 2026-12-04 の決め事）
| 項目 | 決め |
|---|---|
| レース | `race_facts.has_result = true` かつ `race_status IS DISTINCT FROM 'no_race'`（`races_total`） |
| 母集団（`races_judged`） | 上のうち、`run_facts` が6艇で、コース1〜6が1つずつ、全艇に本番の `start_timing` があり、`is_flying`・`is_late_start` が true の艇がいない（F・出遅れ・欠場のレースを除く）。分析（slit-pattern-rates.md、v16 の layer_ok）の母集団は、これに加えて1〜3着がそろうことを条件にする（v16_pool.py）。**この案は条件にしない**（data-scientist の決め事は「6艇の本番 ST がそろうレース」）。件数は分析と少しずれうる（4-3） |
| 除いた理由（`excluded`） | 重ならない順に `flying_or_late`・`st_missing`・`course_invalid`（6艇でない・コースが欠ける・重なる）。件数は日・会場ごとに `slit_course_days.excluded`（jsonb）に残す |
| 形 | `slitForms(コース順の ST, 1)`（1段目だけ。spec「スリットの判定」）。1レースが複数の形に当たる。`all`（形を問わない）は母集団の全レース。「その形でないレース」は `all` − その形の件数で読み手が出せる |
| 1号艇の級 | `boat_number = 1` の `racer_class`。`A1`・`A2`・`B1`・`B2`、NULL は `none`。それ以外の文字は throw（形式が変わったのを黙って none にしない）。「B級」＝B1＋B2、「全て」＝none を含む5つの和は読み手（RPC）で足す |
| 着 | コース N の艇が `race_facts.finish_order`（着のある艇を（着, 艇番）の順に並べた艇番）の何番目かで数える。`first_cN`＝1番目、`top2_cN`＝2番目以内、`top3_cN`＝3番目以内。`finish_rank` が NULL の艇（非完走）は `finish_order` に無いので着に数えない。同着は艇番の小さい方を先にする（会場のコース別1着率・v16 の pool と同じ。行の1着の和は着のあるレース数に等しく、100%を超えない。data-scientist 2026-12-04）。同着の件数はごくわずか（本体の12か月で「同着あり」18件・1着の同着1件〔docs/knowledge/data-columns.md 47行〕、kb の期間は未検証）。本体の `run_facts.finish_rank` にも1着の重なりがありうる（2025-12-11-17-01、同 47行）ので、どちらの期間も `finish_order` から数える |
| 分母 | `races`（その日・会場・級・形のレース数）。率＝`first_cN ÷ races`。コースごとに同じ分母 |

### 1-2. 表（SQL は下の「SQL の案」）
| 表 | 1行 | 主キー | 中身 |
|---|---|---|---|
| `slit_course_daily` | 日・1号艇の級・形（`all` または7形）。**全国（会場を持たない）** | (race_date, boat1_class, form) | `races`、`first_c1..c6`・`top2_c1..c6`・`top3_c1..c6`（smallint の19列）。行の無い組は0件（後で消えた組は0で上書き、下の書き手） |
| `slit_course_days` | 日・会場 | (race_date, venue_code) | `races_total`・`races_judged`・`excluded`（jsonb）・`rule_version`・`computed_at`（書き手が渡す）。**書き終わりの印**で、会場ごとの欠け・止まりの見張り。書き手は `slit_course_daily` を書いた後にこの行を書く。**不変条件: 1日の `slit_course_daily` は1回の要求で書く**（最大 5級×8形＝40行で `upsertChangedRows` の1回に収まる。verify で守る） |

- 配列でなく19個の列にした理由: `upsertChangedRows` の比較が配列で「変更あり」に倒れうる（unchangedRows.js は迷ったら書く側）のを避け、SQL の和・CHECK も素直にするため。整合の CHECK はコースごとに `0 ≤ first ≤ top2 ≤ top3 ≤ races`
- 行数の見積もり（**推測・未検証**。本番を読んでいない）: 全期間は 2019-04〜2026-09 で約2,740日。1日の升は 5級×8形＝40 で、全国ならほぼ埋まる（級によっては出ない日がある）ので `slit_course_daily` は **約11万行以下**。1行は約100バイトで表は十数MB（推測）。`slit_course_days` は開催日×会場で、1開催日・1会場のレースを12とすると約3.3万行（推測。母集団 398,587R〔slit-pattern-rates.md〕÷12）。会場の軸を `daily` に持つと約3.6倍（約40万行、ほぼ1レース1行）になり、ADR-0113 の細かさの線に当たる
- 日ごとの追加は最大40行。毎晩書く量は直近7日の再計算のうち値の変わった行だけ

### 1-3. 期間の窓の比較と推奨
| 案 | 中身 | 良い点 | 悪い点 |
|---|---|---|---|
| **A（推奨）日ごとの行を読み手の RPC で足す** | 窓＝「表の最新の日まで N 日」。90・365・全期間を `get_slit_course_board(p_class, p_days)` が足す | 表は1つ。期間の追加・窓の終わりの変更が表の作り直しにならない。取り逃しの取り直しは日単位。1000行の上限に掛からない（RPC は jsonb 1つを返す。get_racer_runs と同じ） | 全期間の1回の読みが約11万行×6コースの集計（未測。下の「測る」） |
| B 期間ごとの行 | (期間, 級, 形, 会場)ごとの行を毎晩作り直す。90日・365日の窓は毎晩動くので全行が毎晩変わる | 読みが軽い | 毎晩全行を書く（変わらない行は書かない規則に反する）。取り逃しの窓の直しが全期間の作り直し。会場別・窓の追加が表の作り直し |
| C A＋期間の要約の表 | A の日ごとの表から、(期間, 級, 形)の要約（3×4×8＝約100行）を毎晩 SQL で作る | 読みが最も軽い | 表とバッチが1つ増える。A で足りれば不要（YAGNI） |

推奨は A。**測る**（画面の PR〔手順8〕の前の関門）: オーナーの SQL Editor で `BEGIN READ ONLY; SET LOCAL ROLE anon; SET LOCAL statement_timeout = '3s'; EXPLAIN (ANALYZE, BUFFERS) SELECT public.get_slit_course_board('all', NULL); ROLLBACK;`（claude_ro は BYPASSRLS で匿名の見え方を表さない。ADR-0113）。匿名の timeout は 3秒（docs/operation/db-operations.md）。**1.5秒を超えたら案 C（期間の要約の表）を最初から足す**（1.5秒は匿名の3秒の半分の目安、根拠なし）。C は追加だけで、日ごとの表と RPC は変わらない

- 窓の終わり＝`slit_course_days` の最新の日。90日＝その日を含む90日。画面の札に `window_from`・`window_to` を出す（今日−90〜昨日の決まり手と日がずれうる。spec「全場の決まり手」の注）。`p_days` は 90・365・NULL（全期間）だけ受け付け、ほかは例外（画面の組み合わせを固定して、読みの形を増やさない）

### 1-4. 会場の軸
- 匿名が読む表に会場を入れない。会場×日×級×形は約40万行でほぼ1レース1行になり、kb の期間のレースごとの形・コース別の着が `.range()` で全件取れる（1000行の上限は1回の要求の上限で、歯止めにならない）。ADR-0113 決定4 の「会場・全国の集計は件数の表に（月ごと・条件の軸1つずつ）」の細かさを超える。日ごと・級・形の全国は、公開されている結果の集計で、1升に数十レース入る
- 会場は `slit_course_days`（日×会場の件数と除いた理由だけ。形・着を持たない）に持つ。「24会場がそろったか・止まった会場」はここで見つける。後で会場別の画面を作る判断は YAGNI（そのときに別の ADR・表）
- 日ごとにする点（期間の窓を読み手が足す）は、ADR-0113 に1段落の追記が要る（マイグレーションの PR で。窓口）

### 1-5. RLS と権限
先の前例（`venue_technique_period_stats`・`popularity_finish_distribution`）と同じ。公開してよい集計の数だけで、選手・個人の値は入らない。
- 2表とも RLS 有効、`SELECT` のポリシーは `TO anon, authenticated USING (true)`、`REVOKE ALL FROM anon, authenticated` の後に `GRANT SELECT`（076 以降は既定の権限が無い）、`service_role` は SELECT・INSERT・UPDATE・DELETE
- RPC は SECURITY INVOKER（verify-migration-rls 7 が禁じるのは DEFINER の関数を anon・authenticated・PUBLIC へ開くこと。ここは INVOKER で足りる）。表の SELECT が匿名に付くので INVOKER で読める。`REVOKE ALL FROM PUBLIC` の後に anon・authenticated・service_role へ EXECUTE。表は匿名が直に読める（`.range()` で全件）が、上の細かさなら公開の集計の範囲。画面は RPC だけを使う
- 書けるのは service_role（Vercel の Cron と CLI）だけ。匿名の INSERT・UPDATE は PGlite で拒否されるのを確かめた

## 2. 読み手（画面）の取得の形
- `getSlitCourseBoard(cls, days)`（置き場は段3 の画面の PR で決める。venueQueries3.js は271行で、実質400行の枠に余裕が少ない）が `rpc("get_slit_course_board", { p_class: cls, p_days: days })` を `throwOnError` で呼ぶ。戻りは jsonb: `{ window_from, window_to, days_expected, days_counted, days_inconsistent, venue_days, rule_versions, forms: [{ form, races, first[6], top2[6], top3[6] }] }`。1000行の上限は RPC の戻りが1つの jsonb なので掛からない
- RPC の中で、次の日は数えない: その日の全会場の `races_judged` の和 ≠ `slit_course_daily` の `all` 行の `races` の和（書きかけ）。`slit_course_days` に行が無い日は `days_counted` が `days_expected` より少なくなって見える（取り逃し。`window_from`＝窓の定義の始め。全期間は最古の `days` の日）。会場が欠けた日は `venue_days`（数えた日×会場）で見る。表だけでは見つからない欠けの全部は、毎晩の書き手が race_facts の開催日・会場と `days` を比べて見張る（3-3）
- 画面の規則（段3 の画面の PR の側。ここは案）:
  - `days_inconsistent > 0`・`days_counted < days_expected`・`rule_versions` が2つ以上のどれかのときは、表は出すが「更新中」の札を付け、`withCache` に入れない（spec の第4引数）。取得の失敗（throw）は `InlineFetchError`・`DataFetchError` で出す。`forms` が空は「失敗」でなく「まだ数えていない」と書き分ける（失敗を「データなし」にしない）
  - `window_to` が JST の今日より3日以上前なら「{日付}で止まっている」を出す（3日は目安、根拠なし）
  - 率の色は「その形」対「その形でないレース」（`all` − 形）の差で |z|>3.24（42セルの Bonferroni、data-scientist 2026-12-04）。30R 未満（`races` < 30）は灰の字。どちらも件数から画面で出す（表には率も z も持たない）
- 全て・A1・A2・B級の4つ×3つの期間＝12通りの呼び。30分のキャッシュ（spec）。取る量は1回数KB（推測）

## 3. バッチ

### 3-1. 前段 PR（形の判定を共用する）
二重の実装は作らない。Node のバッチは `src/utils` を読まない（凍結。`src/pure` だけ許される）。
| ファイル | 内容 |
|---|---|
| `src/pure/slitForms.js`（新） | `analogyScenario.js` から `SLIT_FORMS`・`SLIT_LEVELS`・`slitForms`・`stCent` と下請け（`roundHalfUp`・`isMissing`）を移し、下請けも export する。中身は1字も変えない |
| `src/utils/analogyScenario.js` | 移した物を `import` して `export { … } from "../pure/slitForms.js"` で再公開（既存の import 元 20 ファイル超を変えない）。`isMissing`・`roundHalfUp` は同ファイルの他の関数も使うので import で受け戻す（二重の実装を作らない） |
| `scripts/maintenance/verify-past-rate-count.js`（既存） | 変異検査が `analogyScenario.js` のソースから `"dent: 8"` を探す（28・326・393-397行）。`SLIT_LEVELS` を移すと見つからず throw するので、`TARGETS.scenario` の向け先を `src/pure/slitForms.js` に変える1行。条件・期待は緩めない（H5 の扱い。PR 本文に書く） |
| `scripts/maintenance/verify-slit-forms-pure.js`（新） | Node で `src/pure/slitForms.js` を import でき（Vite の構文なし）、`analogyScenario.js` の再公開が同じ関数の参照で、7形の線ちょうどの行（0.15/0.10 等、差が浮動小数で割れる組）が1段目・2段目で期待どおりになる。既存の `verify-analogy-facts.js`（Python との照合）は変えず、そのまま通ることを PR 本文に書く |
差分は約150行・4ファイルの見込み（推測。新しい verify は数えない）。AGENTS の300行・5ファイルに収まる。同じ原因: `scripts/analysis/full-picture-answer-stage/` の3ファイルが `slitForms` を src/utils から読む（`dependency-exceptions.json`）。前段の後に向け直せば例外が減る（別の PR）。`verify-analogy-facts.js` が落ちたら移し方が誤り（期待は変えない）。

### 3-2. 数える純関数（バッチの PR に入る）
- `src/pure/slitCourseTally.js`（新）: `tallySlitCourseDay({ races, runs }, ruleVersion)` → `{ dailyRows, dayRows }`。入力は `race_facts` の行（race_id・venue_code・has_result・race_status）と `run_facts` の行（race_id・boat_number・course・start_timing・is_flying・is_late_start・finish_rank・racer_class）。形は `slitForms`（1段目）。外部の入出力なし
- 定数 `SLIT_COURSE_RULE_VERSION = 1`（上の1-1 のどれかを変えたら上げる。上げたら全期間の取り直し）

### 3-3. 毎晩の書き手（Vercel Cron、ADR-0066 改訂1）
外部サイトへの通信は無く、DB の読み書きと Node の数え（1日あたり数千行）だけなので、実測の実行時間の線（`maxDuration` 300秒に余裕）に収まる見込み（**所要は未測**。shadow の report の `ms` で確かめる）。
| 項目 | 決め |
|---|---|
| 入口 | `api/cron/slit-course-daily.js`（`createScrapeCronHandler`、popularity-finish-distribution.js と同じ形）、実装 `scripts/lib/slitCourseDailyJob.js`、registry に `slit_course_daily: { kind: "daily", targetTimeJst: "07:50", leaseSec: 300, maxDurationSec: 300 }`。モードは scrape_job_state（off → shadow → live、切り替えはオーナー） |
| 時刻（cron は UTC、JST を注釈） | `50 22 * * *`（07:50 JST。kfile_sync 07:00 の結果が race_facts_main の30分ごとの回に載った後）と `50 3 * * *`（12:50 JST、補足）。vercel.json は人が足す（AGENTS 安全の4） |
| 窓 | [JST の昨日−6, 昨日] の7日。毎回同じ7日を数え直すので、取り逃した日・結果の訂正は次の回で取り直される（再実行で二重にならない） |
| 入力 | 日ごとに `race_facts`（race_id・venue_code・has_result・race_status）と `run_facts`（上の列）を `fetchAll` で読む（1日約300レース・約1,800艇。1000行の輪で2〜3回）。**絞りは race_id の範囲**（`gte(D)`・`lt(D-99)`、PK の順。factsWindowGuard.js と同じ）。race_date の索引は無く、race_date で絞ると run_facts の全件を舐める（212・213〜223 に無い）。窓の前に `checkFactsCoverWindow`・`checkRunFactsCoverWindow`（factsWindowGuard.js）を呼び、facts が窓を埋めていなければ throw |
| 結果の届き待ち | 日ごとに `race_results` の結果ありの件数 > `race_facts.has_result = true` の件数なら、その日は書かず前の値を残す。1日でもあれば `incomplete: true`（補足の回が取り直す） |
| 書き方 | 1日ずつ、(1) `slit_course_daily` を `upsertChangedRows`（keyColumns `race_date,boat1_class,form`、chunkColumn `race_date`）で書く。前回あって今回無い組は、`races` と19列を0にした行を書く（消さない。0の行は SUM に効かない）。既存の行の読みは `filterUnchangedRows` の既定だと失敗時に黙って全行を書き、0の行が作られず古い形が残るので、`failOnFetchError: true`・`fullPageRows: 1000`・`chunkSize: 1`（1日1回）を付け、0にする組の一覧も同じ読みから作る（読めなければ throw）。`computed_at` は書き手が渡し `ignoreColumns` に入れる。(2) 最後に `slit_course_days` を同じく upsert。値の変わらない日は何も書かない |
| 失敗 | 書きの失敗は `continue` で握りつぶさず、`outcome: "error"`（先の outcome_distribution の書き手の轍を踏まない）。途中で落ちたら、書きかけの日は `days` の印が古いままか整合が合わず、RPC が数えない。次の回が同じ日をやり直す |
| 0件の関門 | `rowsParsed` に窓の `races_judged` の合計。0なら error（窓に開催日は必ずある）。ただし7日すべてが結果の届き待ちで書かれなかったときは error でなく `incomplete`。`rowsWritten` が0なのは正常 |
| 欠けの見張り | 窓の race_facts の開催日×会場の集合と、書いた `days` の集合を比べ、欠けがあれば error。止まりを知らせる仕組みは `data_health_nightly_freshness`（170・207、`scripts/lib/dataHealth/checks.js`）に1項目足す（マイグレーションの PR か後の PR） |
| report | 窓・日数・`races_total`・`races_judged`・除いた理由の合計・`none` 級の数・書いた行数・所要 ms |

### 3-4. 過去分の埋め方（2019-04〜）
- CLI `scripts/maintenance/slit-course-backfill.js`（`--from`・`--to`・`--apply`。既定は書かない。race-facts-backfill.js・racer-career-backfill.js と同じ置き場と形）。同じ `tallySlitCourseDay`・同じ書き方を呼ぶ（過去分と毎晩で数え方を分けない）。月ごとに区切って回し、`slit_course_days` の `races_total` が race_facts のその日の件数と一致し、同じ `rule_version` の日だけ飛ばす（訂正・届き遅れの日は取り直す。`--force` で全部）。1か月でも約30日×会場の読みで、手で回す回数は約90回（推測）。夜間 JST 01〜05 時は facts の古い半月の組み立てが走るので避ける
- 読む量: 全期間で `run_facts` 約240万艇（推測。母集団 約41万R×6）。取得の通信量・所要は**未測**（1日2〜3回の読み×約2,800日）。重ければ「レースごとに ST・着をコース順に並べるだけの RPC」（判定を含まない）に替える。形の判定は SQL に書かない
- **前提（未検証）**: kb の期間（〜2025-12-02）の `race_facts`・`run_facts` が2019-04-01まで入っていること。`facts_coverage` の行（`first_date`・`last_date`）で CLI の最初に確かめ、足りなければ止まる。入っていなければ、先に kb 層の CLI（オーナーが `--apply`、ADR-0113）
- 本体の期間（2025-12-03〜）は毎晩の書き手と同じ窓の検査（`checkFactsCoverWindow`）を日ごとに通す

## 4. 試験

### 4-1. SQL（PGlite、本番に接続しない）
`scripts/maintenance/verify-slit-course-daily.js`（新、popularity-finish の verify と同じ形。頭の注釈の1行目に守る物を書く）。PGlite に役（anon・authenticated・service_role）を作り、マイグレーションを2回流して見る。
- 2回流して落ちない。匿名は SELECT できて INSERT・UPDATE できない。`CHECK`（first ≤ top2 ≤ top3 ≤ races）が破れた行を拒否
- RPC の例（下の数字は作業用の一時スクリプトで PGlite 0.5.8 に流して確かめた。5行の例）: `all`・90 の和が期待どおり（`races`=10、`first`=[5,3,1,1,0,0]）、B級＝B1＋B2 の和、A1・全期間、`days` の `races_judged` が合わない日が `days_inconsistent` に数えられ和に入らない、`days` の行が無い日が `days_counted` に入らない、`p_class`・`p_days` の不正は例外、空の表は `forms: []`
- 加えて入れる場面（欠けた日、書きかけの日〔形の行だけ新しい〕、0で上書きした行、同着、1日の行が1回の要求に収まる）: 90日・365日の窓の端（`window_from` の日が入り、その前の日が入らない）、`rule_versions` が2つの窓、0で上書きした行が和に効かない、`form` ≤ `all`（各 (日,会場,級) で、どの形の `races` も `all` 以下）
- マイグレーションは `inspectMigration`（dbApplySql.js）の検査も通す（verify-db-apply が見る）

### 4-2. 純関数
`scripts/maintenance/verify-slit-course-tally.js`（新）。固定の入力で、`flying_or_late`・`st_missing`・`course_invalid` の各理由（優先の順に重ならない）、1レースが2形に当たる、`all` の和と各形の包含、1号艇の級が NULL → `none`・未知の文字 → throw、着の NULL（転覆）が数えられない、差が線ちょうどの ST（0.15/0.10 等）、同着、窓の前に消えた組が0行で出る、を見る。同着は、kb の 1,1,3（1着は艇番の小さい艇だけ・2着以内は両艇）、2着の同着 1,2,2,4（艇番の大きい方は3番目）、3着の同着 1,2,3,3（艇番の大きい方は3着以内から外れる）、本体の期間の finish_rank 1,1（finish_order から数えて kb と同じ）、非完走のある5艇完走、のどれでも Σfirst_cN＝着のあるレース数・first ≤ top2 ≤ top3 を見る。**検査の期待は slitForms の再実装でなく、手で数えた件数**にする（guard-weakening の「製品の中を文字で照らす」形を避ける）。
- 終わりまでの検査: tally の出力を PGlite の表に入れ、RPC の和が入力から直に数えた件数と一致する（同じ入力2通り）

### 4-3. 本番での確かめ（読み取りだけ・人）
- 全期間の `SELECT sum(races_judged) FROM slit_course_days WHERE race_date BETWEEN '2019-04-01' AND '2026-09-30'` が slit-pattern-rates.md の 398,587R に近い（export は約1.3%の欠けがあるので、DB の方が少し多い見込み。ずれが大きければ母集団の作りを疑う）
- 形ごとの出現率（`sum(races) FILTER (WHERE form='d2') / sum(races) FILTER (WHERE form='all')`、全期間・全級）が同ファイルの1段目（横一線14.24・内3艇そろう15.14・2コース凹み8.88・カド受け凹み6.32・カド一撃14.91・イン凹み12.12・ダッシュ勢先行15.25）と小数1桁で近い
- 整合: `slit_course_days` の `races_judged` と `slit_course_daily` の `all` の和が合わない日・会場が0行（下の確認 SQL）

## 5. 適用と戻し（オーナーの db-apply が前提）
| 順 | 内容 | 誰 |
|---|---|---|
| 1 | 前段 PR（`src/pure/slitForms.js`）をマージ | 窓口（画面なし） |
| 2 | マイグレーションの PR（番号は PR のとき origin/master の最大＋1。表2つと RPC）。審査: system-architect | 窓口 |
| 3 | db-apply を起動（`docs/db-migration/NNN_slit_course_daily.sql` のパスを1行のコードブロックで渡す）。トランザクションに包み、`lock_timeout` 10秒。新しい表と関数を作るだけで、既存の物に触れない | オーナー（承認） |
| 4 | 適用直後の確認（下の SQL、0行） | 窓口 |
| 5 | 書き手の PR（`src/pure/slitCourseTally.js`・job・api・registry・CLI・verify）をマージ。mode は off | 窓口 |
| 6 | mode を shadow（report の `ms`・件数を見る）→ CLI を `--apply` なしで1か月分 → 数の確かめ（4-3）→ live | オーナー |
| 7 | CLI を月ごとに `--apply`（2019-04〜）。進みは `slit_course_days` の行 | オーナー（夜間以外） |
| 8 | 読み手（画面）の PR | 窓口 |

適用直後の確認（読み取り）:
```sql
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.slit_course_daily (
  race_date   date     NOT NULL,
  boat1_class text     NOT NULL CHECK (boat1_class IN ('A1', 'A2', 'B1', 'B2', 'none')),
  form        text     NOT NULL CHECK (form IN ('all', 'flat', 'wall', 'd2', 'd3', 'kado', 'd1', 'dash')),
  races       smallint NOT NULL CHECK (races >= 0),
  first_c1 smallint NOT NULL, first_c2 smallint NOT NULL, first_c3 smallint NOT NULL,
  first_c4 smallint NOT NULL, first_c5 smallint NOT NULL, first_c6 smallint NOT NULL,
  top2_c1  smallint NOT NULL, top2_c2  smallint NOT NULL, top2_c3  smallint NOT NULL,
  top2_c4  smallint NOT NULL, top2_c5  smallint NOT NULL, top2_c6  smallint NOT NULL,
  top3_c1  smallint NOT NULL, top3_c2  smallint NOT NULL, top3_c3  smallint NOT NULL,
  top3_c4  smallint NOT NULL, top3_c5  smallint NOT NULL, top3_c6  smallint NOT NULL,
  PRIMARY KEY (race_date, boat1_class, form),
  CHECK (0 <= first_c1 AND first_c1 <= top2_c1 AND top2_c1 <= top3_c1 AND top3_c1 <= races),
  CHECK (0 <= first_c2 AND first_c2 <= top2_c2 AND top2_c2 <= top3_c2 AND top3_c2 <= races),
  CHECK (0 <= first_c3 AND first_c3 <= top2_c3 AND top2_c3 <= top3_c3 AND top3_c3 <= races),
  CHECK (0 <= first_c4 AND first_c4 <= top2_c4 AND top2_c4 <= top3_c4 AND top3_c4 <= races),
  CHECK (0 <= first_c5 AND first_c5 <= top2_c5 AND top2_c5 <= top3_c5 AND top3_c5 <= races),
  CHECK (0 <= first_c6 AND first_c6 <= top2_c6 AND top2_c6 <= top3_c6 AND top3_c6 <= races)
);

CREATE TABLE IF NOT EXISTS public.slit_course_days (
  race_date     date     NOT NULL,
  venue_code    smallint NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  races_total   smallint NOT NULL CHECK (races_total >= 0),
  races_judged  smallint NOT NULL CHECK (races_judged >= 0 AND races_judged <= races_total),
  excluded      jsonb    NOT NULL,
  rule_version  smallint NOT NULL,
  computed_at   timestamptz NOT NULL,
  PRIMARY KEY (race_date, venue_code)
);

ALTER TABLE public.slit_course_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slit_course_days  ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS slit_course_daily_read ON public.slit_course_daily;
CREATE POLICY slit_course_daily_read ON public.slit_course_daily FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS slit_course_days_read ON public.slit_course_days;
CREATE POLICY slit_course_days_read ON public.slit_course_days FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.slit_course_daily FROM anon, authenticated;
REVOKE ALL ON public.slit_course_days FROM anon, authenticated;
GRANT SELECT ON public.slit_course_daily TO anon, authenticated;
GRANT SELECT ON public.slit_course_days TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_days TO service_role;

CREATE OR REPLACE FUNCTION public.get_slit_course_board(p_class text, p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_classes text[];
  v_to date;
  v_from date;
  v_result jsonb;
BEGIN
  v_classes := CASE p_class
    WHEN 'all' THEN ARRAY['A1','A2','B1','B2','none']
    WHEN 'A1' THEN ARRAY['A1']
    WHEN 'A2' THEN ARRAY['A2']
    WHEN 'B'  THEN ARRAY['B1','B2']
    ELSE NULL END;
  IF v_classes IS NULL THEN
    RAISE EXCEPTION 'get_slit_course_board: p_class は all・A1・A2・B のどれか（%）', p_class;
  END IF;
  IF p_days IS NOT NULL AND p_days NOT IN (90, 365) THEN
    RAISE EXCEPTION 'get_slit_course_board: p_days は 90・365・NULL（全期間）のどれか（%）', p_days;
  END IF;
  SELECT max(race_date) INTO v_to FROM public.slit_course_days;
  IF v_to IS NULL THEN
    RETURN jsonb_build_object('window_from', NULL, 'window_to', NULL, 'days_expected', 0, 'days_counted', 0, 'days_inconsistent', 0, 'venue_days', 0,
                              'rule_versions', '[]'::jsonb, 'forms', '[]'::jsonb);
  END IF;
  v_from := CASE WHEN p_days IS NULL THEN (SELECT min(race_date) FROM public.slit_course_days) ELSE v_to - (p_days - 1) END;
  WITH d AS (  -- 日ごと。全会場の races_judged の和が、全国の all 行の和と合う日だけ数える
    SELECT s.race_date, count(*) AS venues, sum(s.races_judged) AS judged, min(s.rule_version) AS vmin, max(s.rule_version) AS vmax,
           COALESCE((SELECT sum(c.races) FROM public.slit_course_daily c WHERE c.race_date = s.race_date AND c.form = 'all'), 0) AS n_all
      FROM public.slit_course_days s
     WHERE s.race_date BETWEEN v_from AND v_to
     GROUP BY s.race_date
  ), good AS (
    SELECT race_date, venues FROM d WHERE n_all = judged
  ), cells AS (
    SELECT c.form, k.course, sum(c.races)::bigint AS races,
           sum(k.f)::bigint AS first_count, sum(k.t2)::bigint AS top2_count, sum(k.t3)::bigint AS top3_count
      FROM public.slit_course_daily c
      JOIN good g ON g.race_date = c.race_date
      CROSS JOIN LATERAL (VALUES
        (1, c.first_c1, c.top2_c1, c.top3_c1), (2, c.first_c2, c.top2_c2, c.top3_c2),
        (3, c.first_c3, c.top2_c3, c.top3_c3), (4, c.first_c4, c.top2_c4, c.top3_c4),
        (5, c.first_c5, c.top2_c5, c.top3_c5), (6, c.first_c6, c.top2_c6, c.top3_c6)
      ) AS k(course, f, t2, t3)
     WHERE c.boat1_class = ANY (v_classes) AND c.race_date BETWEEN v_from AND v_to
     GROUP BY c.form, k.course
  ), by_form AS (
    SELECT form, max(races) AS races,
           jsonb_agg(first_count ORDER BY course) AS first, jsonb_agg(top2_count ORDER BY course) AS top2,
           jsonb_agg(top3_count ORDER BY course) AS top3
      FROM cells GROUP BY form
  )
  SELECT jsonb_build_object(
    'window_from', v_from,
    'window_to', v_to,
    'days_expected', (v_to - v_from + 1),
    'days_counted', (SELECT count(*) FROM good),
    'days_inconsistent', (SELECT count(*) FROM d) - (SELECT count(*) FROM good),
    'venue_days', COALESCE((SELECT sum(venues) FROM good), 0),
    'rule_versions', COALESCE((SELECT jsonb_agg(DISTINCT v) FROM (SELECT vmin AS v FROM d UNION SELECT vmax FROM d) x), '[]'::jsonb),
    'forms', COALESCE((SELECT jsonb_agg(jsonb_build_object('form', form, 'races', races, 'first', first, 'top2', top2, 'top3', top3)
                                         ORDER BY form) FROM by_form), '[]'::jsonb))
    INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_slit_course_board(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO service_role;
COMMIT;
```

## 6. 決まっていないこと・確かめていないこと
決まっていない（オーナー・窓口の判断）:
- ADR-0113 への追記（日ごと・全国の細かさ）。期間の要約の表 C を最初から足すか（推奨は測ってから）
- 1日分を1つのトランザクションで差し替える service_role 専用の関数（0で上書きが要らなくなる）を採るか（今は upsert。採るなら追記）
- 「B級」は表では B1・B2 を分けて持つ（推奨）。読み手が足す
- 版を主キーに入れて2つの版を並べるか（今は上書き＋「更新中」の札。YAGNI）
- 2段目（約半艇身）の形は持たない（spec「スリットの判定」は1段目だけ）。後で足すなら `form` の CHECK を広げ、全期間の取り直しが要る
- 画面の取得関数の置き場、「止まっている」の日数（3日は目安）、画面の「更新中」の見せ方（段3 の画面の PR で）

確かめていない（本番の DB を読まないと分からない。**未検証**）:
- 約11万行・約3.3万開催日×会場の見積もり（1開催日・1会場のレース数12、全国の1日の升が埋まる割合は推測）
- 全期間の RPC の所要（匿名の timeout は 3秒）。vercel.json の crons は今85本で、Vercel の上限は未検証（人が2行足す前に確かめる）
- `run_facts.racer_class` の形式（A1・A2・B1・B2 の4つだけか。kb と本体で違わないか）と、1号艇が NULL の割合
- `is_flying`・`is_late_start` が NULL の艇の扱い（NULL＋ST ありは正常とみなす。分析 slit-pattern-rates.md の「F・出遅れ・欠場の艇は ST が null」と同じ結果になるか。4-3 の件数の照合で確かめる）
- kb の期間の `race_facts`・`run_facts` が 2019-04-01 から入っているか（`facts_coverage`）
- 過去分を読む通信量と時間（上の3-4）、Vercel の関数の7日分の所要
- 毎晩の時刻（07:50・12:50）が race_facts_main の回の後に収まるか（shadow で確かめる）
- 母集団の件数が 398,587R（2019-04〜2026-09）と近いか（4-3）

範囲外で気づいた物（直さない、持ち主へ）: outcome_distribution・venue_technique_period_stats の書き手の delete→insert・失敗の握りつぶし（spec に既出）。

## 審査で直した所（system-architect、2026-12-04）
- P1 前段 PR で verify-past-rate-count.js の変異検査が落ちる → 前段に向け先の1行を入れた（3-1）
- P1 匿名が読む表の細かさが ADR-0113 決定4 の末尾とずれる → 大きい表から会場を外し、会場は印の表だけに（1-4）。SQL・RPC・試験を直して PGlite で再確認
- P2 取り逃し・書きかけ・0上書き・facts の読み・重さ・鮮度の見張り → RPC に日数、CLI の飛ばし条件、`failOnFetchError` 等、race_id の範囲、匿名3秒の測り方、見張りの項目を足した
- P3 母集団・同着の食い違い、`window_from`、`computed_at`、`isMissing` の export、BEGIN/COMMIT、`pg_temp`、`incomplete`、cron の本数 → 本文に反映
- 残した物: 1日分を1つのトランザクションで差し替える関数（決まっていないこと）、印の表に全行の和を持たせる案（不変条件「1日1回の要求」で代える）

## 7. 追記（2026-12-22）: 案 C（期間の要約の表）を足す

審査: system-architect 2026-12-22（P1 1・P2 4・P3 5。全部を下に織り込んだ）。

### 7-1. なぜ今足すか
- 1-3 の関門（全期間の1回の所要 1.5秒）は通った: 全期間を埋めた後（slit_course_days 36,006行・2,822日・欠け0、2表で 19MB）、匿名の役で `get_slit_course_board('all', NULL)` の2回目が 782ms（`shared hit=29891`、約234MB）。1回目は前回の 1,405ms（20日分の時点）。オーナーの SQL Editor、12/21〜12/22
- ただし関門の線を「1回の所要」だけで引いたのが甘かった。答えは1日に1回（07:50 JST の書き手。12:50 は 07:50 が失敗・途中のときだけ）しか変わらず、12通り（級4×期間3）しかないのに、**新しい端末が開くたび・切り替えるたびに約0.8秒の集計を DB が繰り返す**。localStorage の `withCache` は同じ端末の2回目以降にしか効かない。この表は X に出す前提なので、同時に数十人が開くと集計が並び、DB を共有する他のページ（出走表等）も遅くなる（同時の何人で詰まるかは未測）
- 比べた案

| 案 | 判定 | 理由 |
|---|---|---|
| 問い合わせの書き直し（1回の走査で12通り） | 今は不要 | 速くなるが人数に比例するのは同じ。数え方を二重に持つ危険 |
| CDN のキャッシュ（API を挟む） | 不採用 | Vercel に固有の仕組みが増え、AWS へ移るときに作り直し |
| マテリアライズドビュー | 不採用 | RLS を持てない。REFRESH は所有者だけで、CONCURRENTLY でなければ読みを止める。12通りで約10秒は PostgREST の 8秒を超える |
| SQL 1関数で12通りをまとめて作る | 不採用 | PostgREST 経由の service_role は authenticator の statement_timeout 8秒で切られる |
| **C 表＋12回の rpc（採用）** | 推奨 | 人数に依らず1回の読みが主キーの1行。数え方は 226 の本体をそのまま使う |

### 7-2. 形
| 物 | 中身 |
|---|---|
| 表 `slit_course_board_cache` | 1行＝(board_class, period)。board_class は `all`・`A1`・`A2`・`B`、period は `90`・`365`・`all`（text、CHECK）。列は `payload jsonb NOT NULL`（今の RPC の戻りと同じ形）・`source_to date`（payload の window_to）・`refreshed_at timestamptz NOT NULL`。12行で固定 |
| 関数 `compute_slit_course_board(p_class, p_days)` | 226 の `get_slit_course_board` の本体をそのまま移す（数え方・整合の確かめ・戻りの形を変えない）。SECURITY INVOKER・STABLE。EXECUTE は **service_role だけ**（匿名から重い集計の入口を外す） |
| 関数 `get_slit_course_board(p_class, p_days)` | 名前・引数・戻りの形は変えない（出ている版の画面がそのまま読む。`venueQueries3.js` の `getSlitCourseBoard`・`src/pure/slitCourseBoard.js`）。引数の検査は今と同じ。本体は `slit_course_board_cache` の1行の payload を返すだけ。**行が無ければ 226 と同じ「まだ数えていない」の形**（`forms: []`、window は NULL）を返し、その場で集計しない（画面は `empty` で「集計の準備中」を出し、`forms.length > 0` でないのでキャッシュしない） |
| 権限 | cache は RLS 有効・`SELECT TO anon, authenticated USING (true)`・`REVOKE ALL FROM anon, authenticated` の後に `GRANT SELECT`、service_role は SELECT・INSERT・UPDATE・DELETE。関数は1文に1関数で（verify-migration-rls 6、db-operations.md）: compute は `REVOKE ALL … FROM PUBLIC;`・`FROM anon;`・`FROM authenticated;`・`GRANT EXECUTE … TO service_role;`。get は 226 と同じ `REVOKE ALL … FROM PUBLIC;` と anon・authenticated・service_role への `GRANT EXECUTE` を書き直す |

### 7-3. 書き手
- 作り直しを `scripts/lib/slitCourseDailyJob.js` に `refreshSlitCourseBoard(client, { dryRun })` として1つ置き、Cron と CLI で共用する。12通りを1つずつ `rpc("compute_slit_course_board")` で作り、12行を `upsertChangedRows`（`ignoreColumns: ["refreshed_at"]`）で書く。変わらない行は書かない（AGENTS の決まり）。作り直した時刻・各回の ms は report（scrape_job_state.last_report）に出す。画面の鮮度は payload の window_to が担う
  - 1回ずつ分ける理由: PostgREST 経由は 8秒で切られる。全期間の1回が約0.8〜1.4秒なので、1回ずつなら余裕がある。12回で合計10〜17秒（推測。shadow の report の ms で確かめる）で、関数の 300秒に収まる
  - 1回でも throw・12通りそろわないときは書かずに outcome:"error"。日ごとの表の書き込みは済んでいるので、次の回で作り直される。それまで画面は前の payload を出し、window_to が4日以上前なら画面が「止まっている」を出す（#4321 の stale）
- 毎晩の書き手（`runSlitCourseDailyJob`）: live のとき、窓の7日を書いた**後**に作り直す。shadow は作るだけで書かない。窓に届き待ちの日があっても作る（payload の `days_inconsistent` は今と同じく画面が「更新中」と書き分ける）。kind:"daily" なので、12:50 の回は 07:50 が error か incomplete のときだけ走り、そのときだけ作り直す（`cronWrapper.js` の alreadyDone。要るときだけ作るので正しい）
- 過去分の CLI（`slit-course-backfill.js`）: `--apply` の最後に1回だけ作り直す（古い日を書いても window_to は変わらないので、作り直さないと全期間・365日の payload が古いまま）。CLI は lease を取らないので、注釈に「07:50・12:50 JST の前後は避ける」を書く（重なると12通りの window_to が揃わないことがある。次の回で揃う）
- それ以外の経路で表を書いたとき（人の SQL 等）は、作り直しを手で呼ぶ。今は人が SQL で書く経路が無いので `--refresh-only` は足さない（YAGNI）

### 7-4. 適用の順と互換
1. 事前（読み取り、claude_ro）: `SELECT to_regclass('public.slit_course_board_cache'), to_regprocedure('public.compute_slit_course_board(text,integer)');` が NULL, NULL。226 の get の `md5(prosrc)` がファイルの本文と一致する（土台の確認）
2. マイグレーション（番号は PR を作るときの origin/master の最大＋1）: `SET LOCAL lock_timeout = '10s'`・`SET LOCAL statement_timeout = '60s'`（db-apply は自動の経路が 120s・手動が 10min で、ファイルの SET LOCAL は 120s 以下なら許される。dbApplySql.js・dbApplyClassifyParts.js）。表・compute・get の差し替えと各関数の GRANT・REVOKE、**適用の中で12行を1回作る**（`INSERT … SELECT compute_slit_course_board(c, d) … ON CONFLICT DO UPDATE`）、最後に DO ブロックで「12行そろう」を確かめて落とす。1つのトランザクションなので、get の差し替えと12行は COMMIT で同時に見え、cache が空の get が見える瞬間は無い。ロックは新しい表と pg_proc の行だけで、出走表等の表には読みの共有ロックだけ。INSERT を含むので db-apply は heavy（オーナーの承認）
3. 適用の後の確かめ（7-6）が済んでから、書き手の PR をマージする。書き手が先に本番に出ると compute が無く（PGRST202）毎回 error になり、3回で通知が鳴る（データは失わない）。マージの順でなく本番に効く順で切る（ADR-0106 の1日3回の定時）
- 適用から書き手が本番に出るまで、cache は作り直されず window_to が1日ずつ古くなる（4日以上で画面が「止まっている」）。間を空けない
- 出ている古い版の画面: RPC の名前・引数・戻りの形が同じなので、そのまま読める。画面の変更は要らない
- ADR-0113 の追記（2026-12-04）は「期間の窓は RPC `get_slit_course_board`（SECURITY INVOKER）が足す」と書く。マイグレーションの PR で1段落を足す: 窓の和は毎晩 12行の要約表に作り、匿名は要約表を SELECT する（中身は RPC の戻りと同じ公開の集計）、集計の入口は service_role だけ、鮮度は payload の window_to で画面が見る
- 匿名が `slit_course_daily` を直に `.range()` で読む道は残る（1-5 のとおり公開の集計の範囲）。主キーの順の読みで RPC の集計より軽いので、ここでは変えない

### 7-5. 試験（PGlite、本番に接続しない）
- 既存の `verify-slit-course-daily-migration.js` の期待は変えず、新しい verify を足す: (1) 作り直しの後、`get_slit_course_board` の戻りが `compute_slit_course_board` の戻りと12通りとも同じ (2) cache が空なら `forms: []` の形を返し、compute を呼ばない (3) anon は compute を EXECUTE できず、cache に INSERT・UPDATE できない (4) 不正な引数は今と同じ例外
- 書き手: `refreshSlitCourseBoard` が12回呼んで書く・1回でも throw したら書かずに error・dryRun は書かない（io を差し替えた数えない試験）
- **`verify-rpc-key-regression.js` が赤になる**: get の本体から `'form'`・`'races'`・`'first'`・`'top2'`・`'top3'` の文字列が消える（compute へ移る）。`ALLOWED_KEY_REMOVALS` に5行を理由つきで足す（理由: キーは compute へ移した。get は compute の戻りを保存して返す。同値は上の (1) が保証する）。既存の verify の許しを広げるので AGENTS 安全の4（H5）の扱い: マイグレーションの PR 本文に明記し、窓口が判断する。`OR REPLACE` を外して検査をすり抜ける形は取らない

### 7-6. 本番での確かめ（読み取り・人）
- 適用の直後: `SELECT board_class, period, source_to, refreshed_at FROM slit_course_board_cache ORDER BY 1, 2;` が12行
- 権限: `SELECT has_function_privilege('anon', 'public.compute_slit_course_board(text,integer)', 'execute'), has_table_privilege('anon', 'public.slit_course_board_cache', 'insert');` が false, false
- 匿名の所要: 1-3 と同じ `EXPLAIN (ANALYZE, BUFFERS) SELECT public.get_slit_course_board('all', NULL);` が数 ms（目安、根拠なし）

### 7-7. 戻し
1. 書き手の PR を戻し、**戻した版が定時で本番に出るのを待つ**（マージの時でなく、本番に効いた時で切る）
2. `get_slit_course_board` を 226 の本体に戻す（CREATE OR REPLACE と、関数ごとの GRANT・REVOKE。キーが戻るので key-regression は緑）→ `DROP FUNCTION compute_slit_course_board(text, integer)` → `DROP TABLE slit_course_board_cache`
- 2 だけを先に当てても画面は壊れない（匿名の集計に戻るだけ）。書き手は cache が無いと error になるので 1 を先にする

### 7-8. 決まっていないこと・確かめていないこと
- 12回の作り直しの所要（10〜17秒の見込みは推測）。マイグレーションの中の初回は遅い見込み（60秒の内の見込み、未検証）
- 鮮度の見張り: data_health に slit 系の項目が無い（3-3 の「1項目足す」は未着手）。今の見え方は scrape_job_state の連続失敗（3回で通知、1日1〜2回の起動なので約1.5〜3日）と画面の「止まっている」だけ。cache の `source_to` を data_health の鮮度に足す票を別に残す

### 7-9. マイグレーションの SQL の全文（案。番号 NNN は PR のときの origin/master の最大＋1）
`compute_slit_course_board` は 226 の `get_slit_course_board` の本体を、関数名と例外の文の頭だけ置き換えて写した（ほかは1字も変えない）。検証: `SLIT_BOARD_CACHE_SQL=<この SQL のファイル> node scripts/maintenance/verify-slit-course-board-cache-migration.js` が5件 pass（12/22、PGlite）。get の分岐を「集計に戻す」に変えた写しでは落ちる（変異の確かめ）。key-regression で消えるキーは `form`・`races`・`first`・`top2`・`top3` の5つ（226 の get と比べて数えた）。

```sql
-- NNN: スリット隊形×コースの表（226）に、毎晩作る12通りの答えの表を足し、匿名の RPC は表の1行を返すだけにする
--
-- 背景: get_slit_course_board は匿名が開くたび・切り替えるたびに全期間（2,822日・112,880行）を集計していた（2回目 782ms・
--   1回目 1,405ms）。答えは1日1回しか変わらず12通り（級4×期間3）しかない。db-draft wt-all-venues-board §7（system-architect 2026-12-22）
--
-- 変更: 表 slit_course_board_cache を足す。226 の get_slit_course_board の本体をそのまま compute_slit_course_board に移し、
--   service_role だけが呼べるようにする。get_slit_course_board は名前・引数・戻りの形を変えず、cache の1行を返す（無ければ 226 の
--   「まだ数えていない」の形）。適用の中で12行を1回作る（1つのトランザクションなので、空の cache が見える瞬間は無い）。
--
-- 適用前の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.slit_course_board_cache'), to_regprocedure('public.compute_slit_course_board(text,integer)');  -> NULL, NULL
--
-- 適用後の確認（読み取りのみ）:
--   SELECT board_class, period, source_to, refreshed_at FROM slit_course_board_cache ORDER BY 1, 2;  -> 12行
--   SELECT has_function_privilege('anon', 'public.compute_slit_course_board(text,integer)', 'execute'),
--          has_table_privilege('anon', 'public.slit_course_board_cache', 'insert');  -> false, false
--
-- 適用の後: 書き手の PR（毎晩の Cron と過去分の CLI が作り直す）を、上の確かめの後にマージする（先に本番に出ると毎回 error）
--
-- 戻し: db-draft wt-all-venues-board §7-7（書き手を戻した版が本番に出た後に当てる）
--
-- 検証: scripts/maintenance の verify-slit-course-board-cache-migration.js（PGlite、本番には接続しない）

SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE IF NOT EXISTS public.slit_course_board_cache (
  board_class  text        NOT NULL CHECK (board_class IN ('all', 'A1', 'A2', 'B')),
  period       text        NOT NULL CHECK (period IN ('90', '365', 'all')),
  payload      jsonb       NOT NULL,
  source_to    date,
  refreshed_at timestamptz NOT NULL,
  PRIMARY KEY (board_class, period)
);

ALTER TABLE public.slit_course_board_cache ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS slit_course_board_cache_read ON public.slit_course_board_cache;
CREATE POLICY slit_course_board_cache_read ON public.slit_course_board_cache FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.slit_course_board_cache FROM anon, authenticated;
GRANT SELECT ON public.slit_course_board_cache TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.slit_course_board_cache TO service_role;

-- 226 の get_slit_course_board の本体をそのまま（関数名と例外の文の頭だけ変える）
CREATE OR REPLACE FUNCTION public.compute_slit_course_board(p_class text, p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_classes text[];
  v_to date;
  v_from date;
  v_result jsonb;
BEGIN
  v_classes := CASE p_class
    WHEN 'all' THEN ARRAY['A1','A2','B1','B2','none']
    WHEN 'A1' THEN ARRAY['A1']
    WHEN 'A2' THEN ARRAY['A2']
    WHEN 'B'  THEN ARRAY['B1','B2']
    ELSE NULL END;
  IF v_classes IS NULL THEN
    RAISE EXCEPTION 'compute_slit_course_board: p_class は all・A1・A2・B のどれか（%）', p_class;
  END IF;
  IF p_days IS NOT NULL AND p_days NOT IN (90, 365) THEN
    RAISE EXCEPTION 'compute_slit_course_board: p_days は 90・365・NULL（全期間）のどれか（%）', p_days;
  END IF;
  SELECT max(race_date) INTO v_to FROM public.slit_course_days;
  IF v_to IS NULL THEN
    RETURN jsonb_build_object('window_from', NULL, 'window_to', NULL, 'days_expected', 0, 'days_counted', 0, 'days_inconsistent', 0, 'venue_days', 0,
                              'rule_versions', '[]'::jsonb, 'forms', '[]'::jsonb);
  END IF;
  v_from := CASE WHEN p_days IS NULL THEN (SELECT min(race_date) FROM public.slit_course_days) ELSE v_to - (p_days - 1) END;
  WITH d AS (  -- 日ごと。全会場の races_judged の和が、全国の all 行の和と合う日だけ数える
    SELECT s.race_date, count(*) AS venues, sum(s.races_judged) AS judged, min(s.rule_version) AS vmin, max(s.rule_version) AS vmax,
           COALESCE((SELECT sum(c.races) FROM public.slit_course_daily c WHERE c.race_date = s.race_date AND c.form = 'all'), 0) AS n_all
      FROM public.slit_course_days s
     WHERE s.race_date BETWEEN v_from AND v_to
     GROUP BY s.race_date
  ), good AS (
    SELECT race_date, venues FROM d WHERE n_all = judged
  ), cells AS (
    SELECT c.form, k.course, sum(c.races)::bigint AS races,
           sum(k.f)::bigint AS first_count, sum(k.t2)::bigint AS top2_count, sum(k.t3)::bigint AS top3_count
      FROM public.slit_course_daily c
      JOIN good g ON g.race_date = c.race_date
      CROSS JOIN LATERAL (VALUES
        (1, c.first_c1, c.top2_c1, c.top3_c1), (2, c.first_c2, c.top2_c2, c.top3_c2),
        (3, c.first_c3, c.top2_c3, c.top3_c3), (4, c.first_c4, c.top2_c4, c.top3_c4),
        (5, c.first_c5, c.top2_c5, c.top3_c5), (6, c.first_c6, c.top2_c6, c.top3_c6)
      ) AS k(course, f, t2, t3)
     WHERE c.boat1_class = ANY (v_classes) AND c.race_date BETWEEN v_from AND v_to
     GROUP BY c.form, k.course
  ), by_form AS (
    SELECT form, max(races) AS races,
           jsonb_agg(first_count ORDER BY course) AS first, jsonb_agg(top2_count ORDER BY course) AS top2,
           jsonb_agg(top3_count ORDER BY course) AS top3
      FROM cells GROUP BY form
  )
  SELECT jsonb_build_object(
    'window_from', v_from,
    'window_to', v_to,
    'days_expected', (v_to - v_from + 1),
    'days_counted', (SELECT count(*) FROM good),
    'days_inconsistent', (SELECT count(*) FROM d) - (SELECT count(*) FROM good),
    'venue_days', COALESCE((SELECT sum(venues) FROM good), 0),
    'rule_versions', COALESCE((SELECT jsonb_agg(DISTINCT v) FROM (SELECT vmin AS v FROM d UNION SELECT vmax FROM d) x), '[]'::jsonb),
    'forms', COALESCE((SELECT jsonb_agg(jsonb_build_object('form', form, 'races', races, 'first', first, 'top2', top2, 'top3', top3)
                                         ORDER BY form) FROM by_form), '[]'::jsonb))
    INTO v_result;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_slit_course_board(text, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_slit_course_board(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.get_slit_course_board(p_class text, p_days integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_classes text[];
  v_result jsonb;
BEGIN
  -- 引数の検査は 226 と同じ（画面の組み合わせを固定する）
  v_classes := CASE p_class
    WHEN 'all' THEN ARRAY['A1','A2','B1','B2','none']
    WHEN 'A1' THEN ARRAY['A1']
    WHEN 'A2' THEN ARRAY['A2']
    WHEN 'B'  THEN ARRAY['B1','B2']
    ELSE NULL END;
  IF v_classes IS NULL THEN
    RAISE EXCEPTION 'get_slit_course_board: p_class は all・A1・A2・B のどれか（%）', p_class;
  END IF;
  IF p_days IS NOT NULL AND p_days NOT IN (90, 365) THEN
    RAISE EXCEPTION 'get_slit_course_board: p_days は 90・365・NULL（全期間）のどれか（%）', p_days;
  END IF;
  SELECT payload INTO v_result FROM public.slit_course_board_cache
   WHERE board_class = p_class AND period = COALESCE(p_days::text, 'all');
  IF v_result IS NULL THEN
    -- まだ作っていない。その場で集計せず、226 の「まだ数えていない」の形を返す（画面は「集計の準備中」を出し、キャッシュしない）
    RETURN jsonb_build_object('window_from', NULL, 'window_to', NULL, 'days_expected', 0, 'days_counted', 0, 'days_inconsistent', 0, 'venue_days', 0,
                              'rule_versions', '[]'::jsonb, 'forms', '[]'::jsonb);
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_slit_course_board(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_slit_course_board(text, integer) TO service_role;

-- 12行を1回作る（以後は毎晩の書き手が作り直す）
INSERT INTO public.slit_course_board_cache (board_class, period, payload, source_to, refreshed_at)
SELECT c.board_class, p.period, b.payload, (b.payload->>'window_to')::date, now()
  FROM (VALUES ('all'), ('A1'), ('A2'), ('B')) AS c(board_class)
 CROSS JOIN (VALUES ('90', 90), ('365', 365), ('all', NULL::integer)) AS p(period, days)
 CROSS JOIN LATERAL (SELECT public.compute_slit_course_board(c.board_class, p.days) AS payload) AS b
ON CONFLICT (board_class, period) DO UPDATE
   SET payload = excluded.payload, source_to = excluded.source_to, refreshed_at = excluded.refreshed_at;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.slit_course_board_cache) <> 12 THEN
    RAISE EXCEPTION 'slit_course_board_cache が12行でない（%）', (SELECT count(*) FROM public.slit_course_board_cache);
  END IF;
END;
$$;
```

### 7-10. 戻しの SQL の全文（書き手を戻した版が本番に出た後に当てる）
`get_slit_course_board` を 226 の本体に戻す。本文は `docs/db-migration/226_slit_course_daily.sql` の `CREATE OR REPLACE FUNCTION public.get_slit_course_board` から `$$;` までと、その後の `REVOKE`・`GRANT` の4行を**そのまま**当てる（写しを2つ持たないため、ここに本文を重ねない）。続けて:

```sql
BEGIN;
SET LOCAL lock_timeout = '10s';
-- ここに 226 の get_slit_course_board の CREATE OR REPLACE と、REVOKE・GRANT の4行をそのまま入れる
DROP FUNCTION IF EXISTS public.compute_slit_course_board(text, integer);
DROP TABLE IF EXISTS public.slit_course_board_cache;
COMMIT;
```
- 戻した後の確かめ: `SELECT to_regclass('public.slit_course_board_cache'), to_regprocedure('public.compute_slit_course_board(text,integer)');` が NULL, NULL、`SELECT public.get_slit_course_board('all', 90)` が forms の入った jsonb（匿名の集計に戻る）
