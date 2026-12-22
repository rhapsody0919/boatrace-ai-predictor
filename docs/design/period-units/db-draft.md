# 未審査の案。適用の根拠にしない

期間の単位の見直し（[spec.md](spec.md)）で DB に触れる所の案。マイグレーションは作らない（AGENTS 安全の6点の3）。設計の段の審査は system-architect（2026-12-22）が済み、推す案はそれに従って書いた。適用するときは、各票で SQL を書いて審査をもう一度通し、`docs/db-migration/` の番号を PR を作るときに `origin/master` の最大＋1 で付ける。

## 1. 会場の夜の集計6表に1年を足す（族 C）

今: `winning_technique_stats`・`losing_technique_stats`・`outcome_distribution`・`nige_outcome_distribution`・`top_start_stats`・`exhibition_time_top_stats`（020〜028）。どの表にも窓の列は無い。一意は `(venue_code, boat_number[, technique])` か `(venue_code, first_boat, second_boat, third_boat)`。夜の6本（`scripts/daily/update-*.js`）が会場ごとに消して入れ直す。読み元は次のとおり。

- 決まり手・負けの決まり手: race_facts（`scripts/lib/techniqueFacts.js`）。同じ読みを2回している
- 展示TOP・スタートTOP: run_facts を艇ごとに読む（`topStartFacts.js:30`・`exhibitionTopFacts.js:33`）
- 出目・逃げの出目: race_results

| 案 | 判定 | 理由 |
|---|---|---|
| 1 窓だけ365日に替える | 採らない | 90日の行を読む人（レースの頁の `OutcomePatternPreviewHooks.jsx`・`src/pure/allVenuesBoard.js:42`・`src/utils/venuePlaceRates.js`・`laneTechniqueAcrossVenues.js`・`predictionAssistScope.js`・記事の材料 `scripts/lib/contentTopics/venueCharacteristicSource.js`・Edge `api/outcome-distribution/index.js`・枠別の全国の線 `venueQueries3.js:255`）の札と範囲を、黙って変えてしまう |
| **2 `period_days` の列を足し、90日と365日を両方持つ** | **推す** | 134 `venue_technique_period_stats` と同じ形。決定の範囲（分析ツール・会場ページ）だけ365日を読む |
| 3 会場×日の数の表を作り、1年はその合計 | 採らない | ADR-0113 の追記（2026-12-04）の「ほぼ1レース1行」の線に当たる。読みは下の形で足りる（YAGNI） |

### 1.1 出す順（読み手と書き手を誤ると2つの窓を足し合わせる）

絞らずに全行を読む人がいる。`national-average-outcome-distribution`（`src/services/venueQueries.js:84`、全行を合計）・`allVenuesBoard`・Edge（venue_code だけで絞る、`s-maxage=86400`）がそう。古い版の画面は最大約12時間動く。

1. マイグレーション: 6表に `period_days smallint NOT NULL DEFAULT 90` を足し、一意に `period_days` を入れる（`lock_timeout` を付ける）。書き手はまだ90日の行だけを書く
2. 全部の読み手（上の一覧と dataHealth）に `.eq("period_days", 90)` か `365` を足して出す。ブラウザのキーに版を足し（`outcome-distribution-v2-{venueCode}` など）、Edge は `period_days` を問い合わせに含める
3. 古い版と CDN が入れ替わるのを待つ（目安24時間。Edge の s-maxage から取った値）
4. 書き手が365日の行を書き始める
5. 戻すときは逆の順（書き手を止める→365日の行を消す→読み手の絞りを外す→列を落とす）

### 1.2 夜の読みを軽くする

- 決まり手と負けの決まり手は、race_facts の読みを1回にまとめる。90日の数は365日の行から切り出す（決まり手のスクリプトは `venue_technique_period_stats` のために365日を既に読んでいる、`update-winning-technique-stats.js:166`）
- 展示TOP・スタートTOP は365日だと約33万行（推定）で、offset のページングだと後ろのページほど重い。SQL の中で数える service_role の関数にする（233 `compute_course_daily_counts`・235 `compute_racer_st_ranking` と同じ形）。返すのは会場×艇番の集計の行だけ。PostgREST の8秒の打ち切りに掛からないよう月ごとに分けて呼ぶ。関数にしないなら、少なくともキーセットのページング（`race_id > 前のページの最後`）に替える
- 出目・逃げの出目は race_results の約5.5万行（約55ページ）。Vercel の300秒に収まる見込み（未検証）

### 1.3 確かめ（読み取りだけ）

- 事前: 6表の `count(*)`、一意の制約の名前（`pg_constraint`）。旧の90日の行は控えておく
- verify（PGlite）: 同じ facts の写しから、旧の90日の数と新しい90日の行が一致すること
- 事後: `SELECT period_days, count(*) FROM outcome_distribution GROUP BY 1`（6表とも）。90日の行が控えと一致すること。365日の行の `total_races` が90日の約4倍であること（目安・根拠なし）。shadow の `last_report` の所要

## 2. 選手の決まり手を今期・全期間で（族 D）

- **推す: 新しい関数 `get_race_technique_profile_periods(p_race_id TEXT, p_term_start TEXT, p_all_start TEXT)`**。1回の走査で `race_id >= p_all_start` を数え、`race_id >= p_term_start` の分を別の列に数える。`race_id < p_race_id` は 229 と同じく残す（後の結果を混ぜない）。戻りは選手ごとに `{win_count_term, win_count_all, techniques:[{technique, count_term, count_all}]}`
- `p_term_start` は、ブラウザの `currentTermStart(レースの日)`（`src/pure/basicInfoStats.js:67`）から出して渡す。区切りの規則を SQL と JS の2か所に持たない。`p_all_start` は族 A の全期間と同じ下限にする（下限なしだと730日を過ぎた頃に A と D の「全期間」が食い違う）
- 旧の `get_race_technique_profile`（229）は予想のモデル（`scripts/lib/raceIndicatorData.js:42`）が使うので、残し、消さない
- 採らない: 走の記録からブラウザで数える案。`useRaceAnalysisData` の先読み（`PredictionSection.jsx:38`）で、レースの頁を開くたびに6選手の走の読み（1選手の中央217走）を起こす。203 の Egress の直しを戻す

## 3. 展示の推移を直近30走で（族 E）

- **推す: 新しい関数 `get_race_exhibition_last(p_race_id TEXT, p_runs INT)`**。選手ごとに次の形で引き、平均と件数を返す（今の関数と同じ形）

```sql
CROSS JOIN LATERAL (
  SELECT ex.exhibition_time
  FROM race_entries pe
  JOIN exhibition_data ex ON (ex.race_id, ex.boat_number) = (pe.race_id, pe.boat_number)
  WHERE pe.racer_id = e.racer_id AND pe.race_id < p_race_id AND ex.exhibition_time IS NOT NULL
  ORDER BY pe.race_id DESC
  LIMIT p_runs
) last_runs
```

- 索引 `idx_race_entries_racer_id_race_id (racer_id, race_id DESC)`（055）を逆向きに辿り、30件で止まる。窓の日数の仮定が要らない。「走」は展示タイムのある走（欠場は数えない）
- 旧の `get_race_exhibition_trend`（229）は予想のモデル（`raceIndicatorData.js:47`）が使うので、残す
- 確かめ: anon で `EXPLAIN (ANALYZE, BUFFERS)` を取り、Seq Scan が無いこと。所要は anon の3秒より十分短いこと

## 4. 新しい RPC（§2・§3）の出し方

- src の supabase は throwOnError が既定なので、関数が無いと画面は取得の失敗になる。順は「db-apply → 適用の後の確かめ → 画面の PR」
- GRANT は関数ごとに1文（anon・authenticated）。`SET search_path = public, pg_temp` を付ける（229 と同じ）
- E2E は録画に無い `/rest/v1/rpc/*` を本番へ素通しする。適用の後に録画を撮り直す（203 と同じ）。`scripts/maintenance/check-anon-access.js` の一覧に足す
- 戻し: 画面の PR を戻した後に `DROP FUNCTION`。旧の関数は触らないので、予想のモデルには影響しない
