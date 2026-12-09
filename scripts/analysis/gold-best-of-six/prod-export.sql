-- 金の枠（6艇の最良）の効き目の検証: K・B ファイルに無い値を本番から書き出す（読み取りだけ。scripts/analysis/gold-best-of-six/prod-export.sql）
-- 作り手は本番に繋がない（AGENTS.md 安全の2）。窓口かオーナーが読み取りの接続で回す
--   （行の CSV の書き出しはやめた。集計は in-db-summary.sql。下の「何が分かるか」は列の意味として残す）
-- 何が分かるか:
--   ex_st                 → 展示ST（このレース）の金。過去の |st − ex_st| の平均で ST安定度の金
--   global_3rate          → 全国3連率の金（基本情報の棒の切り替え）
--   period_avg_st         → 平均ST（公式の期別）の金（データ出走表）
--   pretest_time          → 前検タイムの金（今節タブ）
--   motor_final/_champ    → モーターの優出数・優勝数の金（モータ情報）
--   ox_*                  → オリジナル展示（一周・半周ラップ・まわり足・直線）の金。今節の前走の値は手元で前の走から引く
--   rank_top3・st・is_flying → 1着・3連対の目的変数と本番 ST（K ファイルが 2026-09 で終わるので、DB から取る）
-- 母集団は K・B の検証（2024-10〜2026-09）と違う。オリジナル展示は 2026-09-22 から。結果は別の表にする

-- 0. 先に回す: 各テーブルの値がいつからあるか（期間を決めるため）
SELECT 'exhibition_data' AS t, min(r.race_date), max(r.race_date), count(*) FROM exhibition_data x JOIN races r USING (race_id)
UNION ALL SELECT 'race_original_exhibition_values', min(r.race_date), max(r.race_date), count(*) FROM race_original_exhibition_values v JOIN races r USING (race_id)
UNION ALL SELECT 'motor_pretest_stats', min(race_date), max(race_date), count(*) FROM motor_pretest_stats
UNION ALL SELECT 'venue_motor_stats', min(scraped_date), max(scraped_date), count(*) FROM venue_motor_stats
UNION ALL SELECT 'race_start_timings', min(r.race_date), max(r.race_date), count(*) FROM race_start_timings s JOIN races r USING (race_id)
UNION ALL SELECT 'racer_period_stats', min(calc_from), max(calc_to), count(*) FROM racer_period_stats;

-- 0b. 展示ST の F の符号（負の値で入るか NULL か）。負があれば下の ex_st は min の最良を取り違えるので、外す扱いを決める
SELECT count(*) FILTER (WHERE start_timing < 0) AS negative, count(*) FILTER (WHERE start_timing IS NULL) AS nulls, count(*) AS all_rows FROM exhibition_data;

-- 1. 行の CSV の書き出しはやめた（オーナー 12/9「2件とも推奨どおり」）。0・0b は回し済み（窓口 12/9）。
--    集計は本番の DB の中で行う: scripts/analysis/gold-best-of-six/in-db-summary.sql
