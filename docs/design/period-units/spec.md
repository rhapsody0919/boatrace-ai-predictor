# 集計の期間をキリの良い単位へ（設計、2026-12-22）

<!-- inventory: what=画面に出る集計の期間の単位と、その取得・負荷・キャッシュ; key=指標の族（A〜E）×取得の経路; as-of=2026-12-22 -->

状態: 単位はオーナーの決定（2026-12-22、取りまとめ経由。条件「DB に非効率な負荷がかからないこと、適切にキャッシュすること」）。この文書は取得の仕方と PR の分け方の設計。コードは書いていない。

## 0. 決まったこと

| 族 | 指標 | 単位（決定） | 外す |
|---|---|---|---|
| A | 選手のコース別（枠別情報タブの行・基本情報タブ） | 今期・前期・全期間（始まりの日つき） | 直近3ヶ月・1ヶ月 |
| B | 選手の勝率・2連率・平均ST（基本情報タブのチップ） | 公式（「過去6か月」と札に書く）・今期・前期 | 直近3ヶ月・1ヶ月 |
| C | 会場の傾向（分析ツールの決まり手・負けの決まり手・出目・逃げの出目・展示TOP・スタートTOP、会場ページの艇番別） | 直近1年（終わりの日つき） | 過去90日 |
| D | 選手の決まり手（分析ツール） | 今期・全期間 | 過去90日 |
| E | 展示の推移（分析ツール） | 直近30走 | 過去90日 |

- 経緯: ファン役4人（discussion-panel、2026-12-22）が、直近1ヶ月・3ヶ月・約1年・2年・今期・前期・今年・全期間・今節を指標ごとに比べた。短い窓は1コース3〜8走で偶然で動き、次の期を当てる力は長い窓より弱い（`docs/knowledge/stat-findings.md` の公式のコース別成績の行）。今の調子の効き目は今節の中にある（同、直近10走の行）。期は公式の勝率・級・F・事故率の単位なので、公式と見比べられる。窓の全体の棚卸しは [windows-inventory.md](../definition-unify/windows-inventory.md)（族 F-xxx）が正本で、ここでは作り直さない
- 少ない走は灰を増やさず、率と「N走中」を出す。灰の境は今の6走未満（`SMALL_SAMPLE_THRESHOLD`、`src/pure/basicInfoStats.js`）のまま
- 変えない: 今節・モーターの入れ替え後・公式の値（出走表・期別成績・直近3期）・予想のモデルの入力（`racer_aggregated_stats` の365日・イン崩れの会場内の順位・朝の一覧・v16、229 の `get_race_technique_profile`・`get_race_exhibition_trend`）・単勝回収率の180日（決定の外）
- データ表（`DataRaceTable`）の決まり手・展示の列は、予想のモデル（`scripts/lib/raceIndicatorData.js:42,47`）と同じ RPC の値。画面だけ今期にすると「画面に出す推定量＝評価した推定量」（AGENTS の落とし穴）から外れるので、この設計では90日のまま。変えるなら data-scientist の審査と評価のやり直しを別の票で

## 1. 単位の定義（公式、official-data-spec 2026-12-22）

- 期は級別審査の算出期: 前期 5/1〜10/31、後期 11/1〜翌4/30。名は適用の年で付けるが、画面では「今期（2026/11/1〜）」「前期（2026/5/1〜10/31）」と日付で出す
- 今期・前期はレースの日の属する期で決める（見た日でない）。今ある `currentTermStart`（`src/pure/basicInfoStats.js`）と `officialPeriodStart`（`src/pure/racerLatestEntry.js`）が同じ区切り。新しく関数を作らず、前期の範囲だけ足す
- 「公式」チップの値は出走表の勝率で、節の初日の月を含む過去6か月（今節を除く、公式 about.html）。今期の累積ではない
- 全期間の始まり: 当社の走の記録の最初の日（今は 2025-12-03）。値から出し、札に直書きしない（選手ページの「2025/12〜」「2025年12月以降」の直書きを外す。数と置き場は §5 の5）
- 直近1年: 集計日の前日を終わりとする365日。札に終わりの日を添える（`number-wording.md:104`）

### 1.1 全期間の長さ（案）

過去分の取り込み（BOA-1719）が進むと、走の記録は 2019 年まで伸びる。今の取得の窓は「見た日−730日」（`racerHistoryCutoff`、`src/utils/racerVenueBoatStats.js:25`）。

- 案: 取得の窓を「今期を含む直近4期の初日」（12/22 なら 2025-05-01）に替え、全期間の札は「直近4期（{初日}〜）」とする。記録が4期に満たない間は記録の最初の日を出す
- 理由: 4期（約2年）は選手ページの期別の表で決めた長さと同じ（`docs/design/racer-period-stats/fan-panel.md:51`）。行数は730日以下で、取り込みの後も増えない。前期は常に窓の中にある
- 引き換え: 4期より前のレースを開くと、そのレースの前期が窓の外になる（取り込みの後だけの話）。そのときは前期の行に「取得の範囲外」と出す
- 今（記録が約1年）は取る行数が変わらないので、1期目の PR では窓を替えない。替える時期は、選手の走の読み（RPC 203）が run_facts（`get_racer_runs`）に移り、記録が 2025-05 より前に伸びる PR と同時（今の 203 は race_entries の本体を読む）
- `racerHistoryCutoff` は選手ページ（`getRacerRaceHistory`、`racerQueries2.js:310`）・`racerQueries6.js:87`・`racerQueries2.js:39`・`scripts/sns/rank-data.js:145`・verify 3本も使う。替えるときは、レース詳細の走の記録だけの関数を分けるか、選手ページと番付も同じ窓になることを PR に書く
- 4期の窓は最長729日（4/30 の時点）で、730日以下に収まる

## 2. 今の取得と、新しい単位での増減

| 族 | 取得の経路 | 行数（1回） | 呼ぶ回数 | キャッシュ | 1000行の切り捨て | 新しい単位で |
|---|---|---|---|---|---|---|
| A・B | `getRacerScopedRaceStats`（`src/services/racerQueries2.js:246`）→ RPC `get_racer_scoped_race_rows`（203）。落ちたら6表 | 1走1行。1選手で約200行（1年分の記録、推定） | 1レースで6選手×1回。基本情報・枠別情報・直前情報・今節・/my が同じキーを使う | `withCache`（`src/services/core.js:213`）: メモリと localStorage、30分。キーは `racer-scoped-race-stats-v13-{racerId}`、同時の要求は1つにまとめる | `fetchAllPages`（`src/services/fetchAllPages.js:18`）で `.range()` の輪。6表の道も `fetchAllByIn`（BOA-1051） | **変わらない**。期の絞り込みはブラウザ（`filterRecords`）。今期・前期は取得の窓（730日）の中 |
| C（決まり手） | `venue_technique_period_stats`（134、夜の `update-winning-technique-stats.js`）の `period_days=365` の行 | 会場×決まり手で数行 | 会場を開くたび1回 | 夜の表が集計のキャッシュ。ブラウザは `withCache` 30分 | 1会場で1000行に遠い | **変わらない**。365日の行は既にある（思考アシストの会場シート・全会場の表が使用） |
| C（ほか6表） | `winning_technique_stats`・`losing_technique_stats`・`outcome_distribution`・`nige_outcome_distribution`・`top_start_stats`・`exhibition_time_top_stats`（020〜028）。夜の6本（GitHub Actions、JST 00:30〜00:44。出目の2本は Vercel Cron `api/cron/outcome-distribution-update.js` でも動く）。4本は ADR-0113 の facts（決まり手・負けの決まり手は race_facts を同じ読み `fetchTechniqueResultsFromFacts` で2回、展示TOP・スタートTOP は run_facts を艇ごと＝1レース6行）、2本（出目・逃げの出目）は race_results を読む | 画面: 1会場で最大120行（出目）。夜（90日）: 約1.4万レース、艇ごとの2本は約8.4万行（推定） | 画面: 会場を開くたび1回。夜: 6本が別々に読む | 夜の表。出目は Edge（`api/outcome-distribution/index.js`、`s-maxage=86400`）もある。ブラウザ `withCache` 30分 | 夜は `.range()` の輪（offset）。艇ごとの2本は後ろのページほど重い | **夜の読みが約4倍**（365日で約5.5万レース、艇ごとの2本は約33万行、推定）。画面の行数は変わらない。→ §3・db-draft §1 |
| D | RPC `get_race_technique_profile`（029→229、窓はレースの日−90日）。予想のモデル（`raceIndicatorData.js:42`）も呼ぶ | 6選手ぶんの集計（JSON の6要素） | レースの頁を開くと先読みで1回（`useRaceAnalysisData` の SOURCES、`PredictionSection.jsx:38`） | `withCache` `race-technique-profile-breakdown-{raceId}`、30分（過去のレースは7日。キーの末尾の race_id で決まる、`core.js:28`） | RPC は集計なので無し。RPC が無いときの代わりの道（`raceQueries3.js:318`）は `.in(racerIds).gte()` を輪無しで読む（範囲外、throwOnError が既定なので実際は通らない見込み、未検証） | 90日→今期・全期間。新しい関数を足す。→ §3 |
| E | RPC `get_race_exhibition_trend`（229、レースの日−90日）。予想のモデル（`raceIndicatorData.js:47`）も呼ぶ | 6選手それぞれの90日の展示タイムの平均と件数（JSON の6要素） | D と同じ先読み | `withCache` `race-exhibition-time-breakdown-{raceId}`。展示が1艇も無ければ保存しない | 同上 | 90日→直近30走。新しい関数を足す。→ §3 |

キャッシュのキーと期（審査で直した）:
- A・B: キーは `racer-scoped-race-stats-v13-{racerId}` のまま。期の区切りはレースの日から毎回計算する。取得の窓の初日は今の730日も毎日動くがキーに入っておらず、TTL 30分なので、4期の初日が 5/1・11/1 に変わってもずれは最大30分。版を上げるのは行の形が変わるときだけ
- D・E: 期はキーの raceId（レースの日）から決まるので、キーに期は要らない。新しいキーは `race-technique-profile-periods-v1-${raceId}`・`race-exhibition-last30-v1-${raceId}`。版は raceId より前に置く（末尾が race_id でないと過去のレースの7日の TTL が30分に縮む）
- C: 読み手の PR でキーに版を足す（`outcome-distribution-v2-{venueCode}` など）。Edge は `period_days` を問い合わせに含める。足さないと、札だけ「直近1年」で中身が90日のまま、最大30分（ブラウザ）・24時間（Edge）出る

## 3. DB の変更が要る所（案は [db-draft.md](db-draft.md)。マイグレーションは作らない）

system-architect の審査（2026-12-22）で決めた推す案:

- C（ほか6表）: **列 `period_days` を足して90日と365日を両方持つ**（134 と同じ形）。90日の行を読む人（レースの頁の出目の予告・全会場の表・`venuePlaceRates`・記事の材料・Edge・枠別の全国の線）は90日のまま、決定の範囲（分析ツール・会場ページ）だけ365日を読む。窓だけ365日に替える案は、決定の外の読み手の札と範囲を黙って変えるので採らない。夜の読みは、決まり手と負けの決まり手を1回にまとめ、展示TOP・スタートTOP は SQL の中で数える service_role の関数（233・235 の形）にする。出し方は「列を足す→全部の読み手に `period_days` の絞り→24時間待つ→書き手が365日を書く」の順
- D: **新しい RPC を足す**（今期と全期間を1回で返す）。旧の関数は予想のモデルが使うので残す。走の記録からブラウザで数える案は、レースの頁の先読みで6選手の走の読みを起こし、203 の Egress の直し（2026-11-19）を戻すので採らない
- E: **新しい RPC を足す**（選手ごとに `LATERAL … ORDER BY race_id DESC LIMIT 30`、索引 `idx_race_entries_racer_id_race_id`（055）を辿る）。今の90日より軽い見込み（EXPLAIN は未取得）
- 新しい RPC は src の supabase が throwOnError なので、「db-apply → 適用の後の確かめ → 画面の PR」の順。E2E の録画は適用の後に撮り直し、`scripts/maintenance/check-anon-access.js` の一覧に足す

## 4. 画面と札

- 枠別情報タブの行: 今期／前期／全期間（{初日}〜）／当地／一般戦／SG・G1。公式の直近3期の行は今のまま。セルを開いた文は「今期で」「前期で」
- 基本情報タブのチップ: 公式（過去6か月）／今期／前期。「公式」の札の「?」に「節の初日の月を含む過去6か月、今節を除く」を出す
- 今期が薄い時期（11〜12月・5〜6月）は、今期の行が数走になる。前期の行が比べ相手。灰の境は6走のまま
- 前後の比べの図（値は架空の例。画面の PR で 375px・1440px のライト・ダークの撮りに替える）

![枠別情報タブの行](before-after-waku.jpg)

![基本情報タブのチップ](before-after-chips.jpg)

## 5. コードの PR の分け方（各 300行5ファイル以内、src と docs を混ぜない）

画面だけで済む選手の2つ（A・B）を先に出す。

| 順 | PR | 主なファイル | 試験 | DB |
|---|---|---|---|---|
| 1 | 前期の範囲の純関数と、全期間の初日を記録から出す関数 | `src/pure/basicInfoStats.js`（`filterRecords` の期に `prevTerm` を足す）・verify 1本 | `verify-*.js`: 4/30→5/1・10/31→11/1 の境、レースの日で切ること、記録の最初の日 | 不要 |
| 2 | 訳のキー（前期・今期の日付・全期間の初日・公式の6か月）を4言語に | `src/locales/{ja,en,ko,zh-TW}/common.json` | なし | 不要 |
| 3 | B 基本情報のチップ | `basicInfoStats.js`（`PERIODS`）・`basic-info/FilterControls.jsx`・新しい e2e 1本 | 既存の `e2e/basic-info-official-period.spec.js`・`smoke/race-detail-basic-2.spec.js:279` が「直近1ヶ月」を固定。置き換えは H5（guard_weakening） | 不要 |
| 4 | A 枠別情報の行 | `src/pure/courseGridStats.js`（`GRID_ROWS`）・`RaceWakuInfoTabToday.jsx`・`RaceWakuInfoTabData.jsx`・新しい e2e 1本 | 既存の `smoke/race-detail-course-1.spec.js:263`・`-2.spec.js:64,118,199` が「直近1・3ヶ月」を固定。H5 | 不要 |
| 5 | 全期間の初日を値から。2本に分ける: 枠別情報の全期間の行（#5496、`allPeriodRange`）と、選手ページの直書き（2026-12-23 の origin/master で `RacerPerformanceBreakdown.jsx` 5・`RacerPerformanceStats.jsx` 2・`RacerConditionStats.jsx` 2・`RacerPerformanceCards.jsx` 1 の計10か所。`RaceWakuInfoTabGrid.jsx`・`basic-info/PeriodBox.jsx` には無い）。ja の訳の「2025年12月以降」16か所（枠別情報の「?」・セルの文・/my・ポアロ等）は別に数える | `courseGridStats.js`・`RaceWakuInfoTabData.jsx`・`RaceWakuInfoTabToday.jsx`／racer の4ファイル | 各 e2e 1本 | 不要 |
| 6 | D・E の DB の案（新しい RPC 2本）を各票で db-apply | `docs/db-migration/` 1本（票ごと） | PGlite の verify | 要る |
| 7 | D・E の画面（適用の後） | 分析ツールの2部品・`raceQueries3.js`・`raceQueries2.js` | e2e 1本（録画の撮り直し） | 適用済み |
| 8 | C 決まり手の1年（365日の行は既にある） | 分析ツールの決まり手・会場ページの決まり手 | verify 1本 | 不要 |
| 9 | C ほか6表（db-draft §1 の順: 列→読み手→待つ→書き手） | 票ごとに分ける | verify・PGlite | 要る |
| 10 | 取得の窓を直近4期に（§1.1、run_facts へ移る PR と同時） | レース詳細の走の記録の窓の関数 | verify 1本 | 不要（RPC の `p_since` に渡す値だけ） |

画面の PR は 375px・1440px のライト・ダークの撮りを visual-designer とファン評価に渡す（AGENTS）。

## 6. 次に指摘されそうな点・食い違い

- 1選手の約200行（203 の注釈の実測は中央217走）・夜の約1.4万／5.5万レースは推定（本番を読んでいない）。夜の所要・新しい RPC の EXPLAIN は測っていない
- D の全期間に過去分（kb の期間）を入れたくなっても、run_facts は匿名に1トランザクション1選手しか通さない（ADR-0113 決定4）ので、6選手を1回で数える RPC では読めない。そのときは別の設計
- 前期を当社の記録で数えると、2025 後期（2025-11〜2026-04）は頭の1か月が欠ける。12/22 の前期（2026-05〜10）は全部ある
- `docs/knowledge/number-wording.md:8` は「30走未満は灰」、コードは6走。文書が古い（12/22 の方針は6走）
- 範囲外: `fetchRacerFrontTakingCountsOrNull`（`racerQueries4.js:210`）・`getRaceTechniqueProfileBreakdown`（`raceQueries3.js:302`）は `const { data }` で error を見ない（src の supabase は throwOnError が既定なので落ちはする、未検証）
- 審査: system-architect（2026-12-22）。P1 4件・P2 8件・P3 3件を全部この版に入れた（§2 の C・E の行の誤り、旧の RPC はモデルが使う、先読みの Egress、`period_days` の出す順、キャッシュのキーの版の位置）
