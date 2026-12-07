-- 金の枠（6艇の最良）の効き目の検証: K・B ファイルに無い値を本番から書き出す（読み取りだけ。scripts/analysis/gold-best-of-six/prod-export.sql）
-- 作り手は本番に繋がない（AGENTS.md 安全の2）。窓口かオーナーが読み取りの接続で回し、CSV を
--   data/analysis/gold-best-of-six/work/prod-boats-<月>.csv に置く（work/ は .gitignore。repo に入れない）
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

-- 1. 本体。重いので月ごとに回す。このファイルの 1. の SELECT を別のファイル（例 body.sql）に写し、末尾の「;」を
--    「\g (format=csv) prod-boats-2026-09.csv」に替えて（psql 15 以上）、psql -v from=2026-09-01 -v to=2026-09-30 -f body.sql で流す
--    -c の \copy の中では :'from' が展開されないことがあるので使わない（未確認）。最初に小さな月で1回試す
WITH r AS (
  SELECT race_id, race_date, venue_code, race_number FROM races WHERE race_date BETWEEN :'from' AND :'to'
),
ox AS (  -- オリジナル展示は (race_id, boat_number) で先に横に並べる。kind は空白を除いた項目名（docs/db-migration/091 の注釈）
  SELECT v.race_id, v.boat_number,
    max(v.value) FILTER (WHERE v.kind = '一周') AS ox_lap,
    max(v.value) FILTER (WHERE v.kind = '半周ラップ') AS ox_half_lap,
    max(v.value) FILTER (WHERE v.kind = 'まわり足') AS ox_turn,
    max(v.value) FILTER (WHERE v.kind = '直線') AS ox_straight
  FROM race_original_exhibition_values v JOIN r USING (race_id)
  GROUP BY v.race_id, v.boat_number
)
SELECT
  r.race_id, r.race_date, r.venue_code, r.race_number,
  e.boat_number, e.racer_id, e.motor_number, e.global_3rate,
  x.start_timing AS ex_st,
  (SELECT p.avg_st FROM racer_period_stats p
    WHERE p.racer_id = e.racer_id AND p.calc_to < r.race_date
    ORDER BY p.calc_to DESC LIMIT 1) AS period_avg_st,  -- 注: 画面が使う期と同じかは getRaceOfficialAvgSt で確かめる（未確認）
  (SELECT t.pretest_time FROM motor_pretest_stats t
    WHERE t.race_date BETWEEN r.race_date - 7 AND r.race_date AND t.venue_code = r.venue_code AND t.racer_id = e.racer_id
    ORDER BY t.race_date DESC LIMIT 1) AS pretest_time,
  vm.final_count AS motor_final, vm.championship_count AS motor_champ,
  ox.ox_lap, ox.ox_half_lap, ox.ox_turn, ox.ox_straight,
  CASE WHEN rr.rank1 = e.boat_number THEN 1 WHEN rr.rank2 = e.boat_number THEN 2 WHEN rr.rank3 = e.boat_number THEN 3 END AS rank_top3,
  s.start_timing AS st, s.is_flying
FROM r
JOIN race_entries e ON e.race_id = r.race_id
JOIN race_results rr ON rr.race_id = r.race_id AND NOT COALESCE(rr.is_cancelled, false) AND NOT COALESCE(rr.is_no_race, false)
LEFT JOIN exhibition_data x ON x.race_id = r.race_id AND x.boat_number = e.boat_number
LEFT JOIN race_start_timings s ON s.race_id = r.race_id AND s.boat_number = e.boat_number
LEFT JOIN ox ON ox.race_id = r.race_id AND ox.boat_number = e.boat_number
LEFT JOIN LATERAL (
  SELECT m.final_count, m.championship_count FROM venue_motor_stats m
  WHERE m.venue_code = r.venue_code AND m.motor_number = e.motor_number AND m.scraped_date < r.race_date  -- 当日の取得は当日の結果を含みうるので外す
  ORDER BY m.scraped_date DESC LIMIT 1
) vm ON true
ORDER BY r.race_id, e.boat_number;
-- ST安定度は過去90日の展示ST が要るので、測る期間より90日前から書き出す
-- 前検タイムの金は6艇の中の比べ（src/components/race/RaceMeetTabModel.jsx の bestPretest、2026-12-07 に確認）
