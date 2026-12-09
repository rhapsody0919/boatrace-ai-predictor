-- 金の枠（6艇の最良）の効き目: K・B に無い16指標を本番の DB の中で集計する（読み取りだけ。オーナー 12/9「2件とも推奨どおり」で prod-export.sql の 1 の代わり）
-- 窓口が読み取りの接続（MCP の execute_sql）で流す。psql の変数は使わない。期間と指標は下の params だけで変える
--   時間切れなら params.inds を2〜3組に分けて回す（時間の上限は未確認）
-- 出力は 16指標 × 範囲（all・h1・h2・会場24）の最大432行。h1 は指標ごとに値のある期間の前半（再現）、h2 は後半（主）。同じ1年の前後半で季節が違う
-- 読み方（docs/design/gold-best-of-six/prereg.md の副の線）: use='判定' の h1・h2 で、1着の差（値のある艇の期待に対する excess1v_pt）の
--   95% 区間の下端 ci1v_lo が両方 2pt 以上、かつ boat1_share が 0.8 未満なら「金を付ける」。主の線は z1（Bonferroni の目安 3.21）
--   全艇の期待に対する差（excess1_pt。K・B の検証と同じ作り）も並べる。両者が違えば読み物に書く。会場の行は記述だけで判定に使わない
--   区間は日ごとのまとまりの頑健な標準誤差（正規近似、K・B の日ごとのブートストラップの代わり）。金の日数 days_n が30未満なら区間を出さない
--   母集団は K・B（2024-10〜2026-09・6艇そろい）と違う。欠場の艇（exhibition_data.is_absent）は外す
-- 画面の定義（2026-12-09 に origin/master の src を読んだ物。近似は各行の注）:
--   ex_st 展示ST: min・2桁。start_flag='F' は値なし（思考アシスト predictionAssistScope.js:212。データ出走表は金を出していない）
--   st_stab ST安定度: 前日までの90日の |本番ST − 展示ST| の平均。本番の F を除く。min・2桁。データの始まり（from_date）＋90日から測る
--     （RPC 029 は今日から90日で、同じ日の race_id の小さいレースも含む。ここはレース日から、前日まで）
--   global_3rate 全国3連率: max・1桁（基本情報の公式の期間）
--   period_avg_st 平均ST（公式の期別）: 節の初日の月が1〜6月なら (年,1)、7〜12月なら (年,2)。min・2桁
--   pretest 前検タイム: 同じ会場・選手・モーターで、節の初日〜レース日+6日の一番古い行。min・2桁（前検は節の前に決まる値）
--   motor_final・motor_champ 優出数・優勝数: 取得日がレース日以前で最新の行。入れ替え前の取得は値なし。max・0桁
--   ox_* オリジナル展示（このレース）: min・2桁。直線は思考アシストだけ金（データ出走表は金なし）。会場で測る種類が違う
--   oxp_* オリジナル展示（今節の前走）: 同じ選手・モーター・節で、値のある一つ前の走。min・2桁（直前情報）。節が引けないレースは no_series_races に数える
--   st_stable_diff ST安定率 − 同じコース・級別の平均: 前日までの730日・進入=艇番の走で、ST順1位（F 除く）との差 ≤0.05 の割合。
--     1桁どうしの差の max。最良が 1.0 以下なら金なし、走数1〜5と「平均より高い」（z>1.96）でない艇は金なし（比べには入る）。
--     データが730日に満たない窓での検証（h1 は h2 より走数が少ない）。平均は今の st_course_baseline（後の日の値を含む、コース×級別の24行）。
--     画面は期待10未満で正確な二項。ここは正規近似で、該当の艇の数を approx_n・approx_gold_n に出す
WITH params AS (SELECT DATE '2025-12-02' AS from_date, DATE '2026-12-08' AS to_date, ARRAY['ex_st', 'st_stab', 'global_3rate',
  'period_avg_st', 'pretest', 'motor_final', 'motor_champ', 'ox_lap', 'ox_half', 'ox_turn', 'ox_straight',
  'oxp_lap', 'oxp_half', 'oxp_turn', 'oxp_straight', 'st_stable_diff'] AS inds),
r AS (
  SELECT r.race_id, r.race_date, r.venue_code, r.race_number, rr.rank1, rr.rank2, rr.rank3,
    COALESCE(ms.start_date, r.race_date) AS meet_start, ms.start_date IS NULL AS no_series
  FROM races r CROSS JOIN params p
  JOIN race_results rr ON rr.race_id = r.race_id AND NOT COALESCE(rr.is_cancelled, false) AND NOT COALESCE(rr.is_no_race, false)
  LEFT JOIN LATERAL (SELECT s.start_date FROM race_series s WHERE s.venue_code = r.venue_code
    AND r.race_date BETWEEN s.start_date AND s.end_date ORDER BY s.start_date DESC LIMIT 1) ms ON true
  WHERE r.race_date BETWEEN p.from_date AND p.to_date
),
e AS (  -- 欠場の艇を外した出走
  SELECT r.*, e.boat_number, e.racer_id, e.motor_number, e.grade, e.global_3rate, x.start_timing AS x_st, x.start_flag
  FROM r JOIN race_entries e ON e.race_id = r.race_id
  LEFT JOIN exhibition_data x ON x.race_id = r.race_id AND x.boat_number = e.boat_number
  WHERE NOT COALESCE(x.is_absent, false)
),
stab AS (  -- 対象の艇（tgt=1）と過去の走（tgt=0）を並べ、日付の窓で数える
  SELECT * FROM (
    SELECT tgt, race_id, boat_number, avg(dev) OVER w AS v, count(dev) OVER w AS n
    FROM (
      SELECT 1 AS tgt, race_id, boat_number, racer_id, race_date, NULL::numeric AS dev FROM e
      UNION ALL
      SELECT 0, NULL, NULL, re.racer_id, rc.race_date, abs(s.start_timing - x.start_timing)
      FROM race_start_timings s JOIN exhibition_data x USING (race_id, boat_number)
      JOIN race_entries re USING (race_id, boat_number) JOIN races rc USING (race_id)
      WHERE NOT COALESCE(s.is_flying, false) AND s.start_timing IS NOT NULL AND x.start_timing IS NOT NULL
    ) u
    WINDOW w AS (PARTITION BY racer_id ORDER BY race_date RANGE BETWEEN INTERVAL '90 days' PRECEDING AND INTERVAL '1 day' PRECEDING)
  ) t WHERE tgt = 1
),
runs AS (  -- ST考察の走: ST順1位（F 除く）との差が 0.05 以内か
  SELECT s.race_id, s.boat_number, s.entry_course,
    (round(s.start_timing * 1000) - round(min(s.start_timing) OVER (PARTITION BY s.race_id) * 1000) <= 50)::int AS stable
  FROM race_start_timings s
  WHERE NOT COALESCE(s.is_flying, false) AND s.start_timing IS NOT NULL AND s.entry_course BETWEEN 1 AND 6
),
sr AS (
  SELECT * FROM (
    SELECT tgt, race_id, boat_number, sum(stable) OVER w AS k, count(stable) OVER w AS n
    FROM (
      SELECT 1 AS tgt, race_id, boat_number, racer_id, boat_number AS course, race_date, NULL::int AS stable FROM e
      UNION ALL
      SELECT 0, NULL, NULL, re.racer_id, u.entry_course, rc.race_date, u.stable
      FROM runs u JOIN race_entries re USING (race_id, boat_number) JOIN races rc USING (race_id)
    ) u
    WINDOW w AS (PARTITION BY racer_id, course ORDER BY race_date RANGE BETWEEN INTERVAL '730 days' PRECEDING AND INTERVAL '1 day' PRECEDING)
  ) t WHERE tgt = 1
),
ox AS (
  SELECT v.race_id, v.boat_number,
    max(v.value) FILTER (WHERE v.kind = '一周') AS lap, max(v.value) FILTER (WHERE v.kind = '半周ラップ') AS half,
    max(v.value) FILTER (WHERE v.kind = 'まわり足') AS turn, max(v.value) FILTER (WHERE v.kind = '直線') AS straight
  FROM race_original_exhibition_values v JOIN r USING (race_id) GROUP BY v.race_id, v.boat_number
),
pt AS (  -- 前検: 等号で結合してから、艇ごとに一番古い行（索引を1艇ずつなめない）
  SELECT DISTINCT ON (e.race_id, e.boat_number) e.race_id, e.boat_number, t.pretest_time
  FROM e JOIN motor_pretest_stats t ON t.venue_code = e.venue_code AND t.racer_id = e.racer_id AND t.motor_number = e.motor_number
    AND t.race_date BETWEEN e.meet_start AND e.race_date + 6
  ORDER BY e.race_id, e.boat_number, t.race_date
),
boats AS (
  SELECT e.race_id, e.race_date, e.venue_code, e.boat_number, e.no_series,
    (e.rank1 = e.boat_number)::int AS y1, (e.boat_number IN (e.rank1, e.rank2, e.rank3))::int AS y3,
    CASE WHEN e.start_flag IS DISTINCT FROM 'F' THEN e.x_st END AS ex_st,
    CASE WHEN st.n > 0 THEN st.v END AS st_stab,
    e.global_3rate, ps.avg_st AS period_avg_st, pt.pretest_time AS pretest,
    CASE WHEN vm.scraped_date >= COALESCE(gen.d, DATE '1900-01-01') THEN vm.final_count END AS motor_final,
    CASE WHEN vm.scraped_date >= COALESCE(gen.d, DATE '1900-01-01') THEN vm.championship_count END AS motor_champ,
    ox.lap AS ox_lap, ox.half AS ox_half, ox.turn AS ox_turn, ox.straight AS ox_straight,
    sr.n AS sr_n, sr.k AS sr_k, b.stable_rate AS sr_base,
    CASE WHEN sr.n > 0 AND b.stable_rate IS NOT NULL THEN round(100.0 * sr.k / sr.n, 1) - round(b.stable_rate, 1) END AS st_stable_diff,
    e.racer_id, e.motor_number, e.meet_start, e.race_number
  FROM e
  LEFT JOIN stab st ON st.race_id = e.race_id AND st.boat_number = e.boat_number
  LEFT JOIN sr ON sr.race_id = e.race_id AND sr.boat_number = e.boat_number
  LEFT JOIN st_course_baseline b ON b.course = e.boat_number AND b.grade = e.grade
  LEFT JOIN ox ON ox.race_id = e.race_id AND ox.boat_number = e.boat_number
  LEFT JOIN pt ON pt.race_id = e.race_id AND pt.boat_number = e.boat_number
  LEFT JOIN racer_period_stats ps ON ps.racer_id = e.racer_id
    AND ps.period_year = extract(year FROM e.meet_start) AND ps.period_no = CASE WHEN extract(month FROM e.meet_start) <= 6 THEN 1 ELSE 2 END
  LEFT JOIN LATERAL (SELECT m.scraped_date, m.final_count, m.championship_count FROM venue_motor_stats m WHERE m.venue_code = e.venue_code
    AND m.motor_number = e.motor_number AND m.scraped_date <= e.race_date ORDER BY m.scraped_date DESC LIMIT 1) vm ON true
  LEFT JOIN LATERAL (SELECT max(g.start_date) AS d FROM venue_motor_start_dates g
    WHERE g.venue_code = e.venue_code AND g.start_date <= e.race_date) gen ON true
),
bp AS (  -- 今節の前走のオリジナル展示（値のある一つ前の走）
  SELECT *,
    (array_agg(ox_lap) FILTER (WHERE ox_lap IS NOT NULL) OVER m) AS a_lap,
    (array_agg(ox_half) FILTER (WHERE ox_half IS NOT NULL) OVER m) AS a_half,
    (array_agg(ox_turn) FILTER (WHERE ox_turn IS NOT NULL) OVER m) AS a_turn,
    (array_agg(ox_straight) FILTER (WHERE ox_straight IS NOT NULL) OVER m) AS a_straight
  FROM boats
  WINDOW m AS (PARTITION BY racer_id, motor_number, venue_code, meet_start ORDER BY race_date, race_number
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
),
long AS (  -- score は大きいほど良いにそろえた丸めの値
  SELECT bp.race_id, bp.race_date, bp.venue_code, bp.boat_number, bp.y1, bp.y3, bp.no_series, i.ind, i.hidden,
    i.ind = 'st_stable_diff' AND sr_n >= 6 AND sr_n * sr_base / 100.0 < 10 AS approx,
    CASE WHEN i.dir = 'min' THEN -round(i.val, i.digits) ELSE round(i.val, i.digits) END AS score
  FROM bp CROSS JOIN params p CROSS JOIN LATERAL (VALUES
    ('ex_st', ex_st, 'min', 2, false), ('st_stab', st_stab, 'min', 2, false), ('global_3rate', global_3rate, 'max', 1, false),
    ('period_avg_st', period_avg_st, 'min', 2, false), ('pretest', pretest, 'min', 2, false),
    ('motor_final', motor_final::numeric, 'max', 0, false), ('motor_champ', motor_champ::numeric, 'max', 0, false),
    ('ox_lap', ox_lap, 'min', 2, false), ('ox_half', ox_half, 'min', 2, false),
    ('ox_turn', ox_turn, 'min', 2, false), ('ox_straight', ox_straight, 'min', 2, false),
    ('oxp_lap', a_lap[array_length(a_lap, 1)], 'min', 2, false), ('oxp_half', a_half[array_length(a_half, 1)], 'min', 2, false),
    ('oxp_turn', a_turn[array_length(a_turn, 1)], 'min', 2, false),
    ('oxp_straight', a_straight[array_length(a_straight, 1)], 'min', 2, false),
    ('st_stable_diff', st_stable_diff, 'max', 1, sr_n BETWEEN 1 AND 5 OR NOT COALESCE(
      (sr_k - sr_n * sr_base / 100.0) / NULLIF(sqrt(sr_n * (sr_base / 100.0) * (1 - sr_base / 100.0)), 0) > 1.96, false))
  ) i(ind, val, dir, digits, hidden)
  WHERE i.ind = ANY (p.inds) AND (i.ind <> 'st_stab' OR bp.race_date >= p.from_date + 90)
),
flag AS (
  SELECT *, CASE WHEN score IS NULL OR hidden THEN 0
    WHEN ind = 'st_stable_diff' THEN (score = best AND best > 1.0)::int
    ELSE (score = best AND best <> worst)::int END AS gold
  FROM (SELECT *, max(score) OVER (PARTITION BY race_id, ind) AS best, min(score) OVER (PARTITION BY race_id, ind) AS worst,
      count(score) OVER (PARTITION BY race_id, ind) AS n_val,
      row_number() OVER (PARTITION BY race_id, ind ORDER BY boat_number) AS rn,
      min(race_date) FILTER (WHERE score IS NOT NULL) OVER (PARTITION BY ind) AS lo,
      max(race_date) FILTER (WHERE score IS NOT NULL) OVER (PARTITION BY ind) AS hi FROM long) z
  WHERE n_val > 0
),
cells AS (  -- 範囲 × 日 × 艇番 × 金 × 値の有無に縮める（期待と標準誤差はこの表から計算する）
  SELECT f.ind, s.scope, f.race_date, f.boat_number, f.gold, f.score IS NOT NULL AS has_v,
    count(*) AS n, sum(f.y1) AS k1, sum(f.y3) AS k3, sum((f.rn = 1)::int) AS races,
    sum((f.rn = 1 AND f.no_series)::int) AS no_series, sum(f.approx::int) AS approx
  FROM flag f CROSS JOIN LATERAL (VALUES ('all'),
    (CASE WHEN f.race_date < f.lo + (f.hi - f.lo + 1) / 2 THEN 'h1' ELSE 'h2' END),
    ('v' || lpad(f.venue_code::text, 2, '0'))) s(scope)
  GROUP BY 1, 2, 3, 4, 5, 6
),
base AS (  -- 艇番の率: 全艇（K・B と同じ作り）と、値のある艇だけ
  SELECT ind, scope, boat_number, sum(k1)::numeric / sum(n) AS e1, sum(k3)::numeric / sum(n) AS e3,
    sum(k1) FILTER (WHERE has_v)::numeric / NULLIF(sum(n) FILTER (WHERE has_v), 0) AS e1v
  FROM cells GROUP BY 1, 2, 3
),
days AS (
  SELECT c.ind, c.scope, c.race_date, sum(c.n) AS nd, sum(c.k1 - c.n * b.e1) AS d1, sum(c.k3 - c.n * b.e3) AS d3,
    sum(c.k1 - c.n * b.e1v) AS d1v
  FROM cells c JOIN base b USING (ind, scope, boat_number) WHERE c.gold = 1 GROUP BY 1, 2, 3
),
ex AS (
  SELECT ind, scope, count(*) AS g, sum(nd) AS n, sum(d1) / sum(nd) AS x1, sum(d3) / sum(nd) AS x3, sum(d1v) / sum(nd) AS x1v
  FROM days GROUP BY 1, 2
),
se AS (  -- 日ごとのまとまりの頑健な標準誤差。金の日が30未満なら出さない（30は目安、根拠なし）
  SELECT d.ind, d.scope,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d1 - x.x1 * d.nd) ^ 2)) / x.n END AS s1,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d3 - x.x3 * d.nd) ^ 2)) / x.n END AS s3,
    CASE WHEN x.g >= 30 THEN sqrt(x.g::numeric / (x.g - 1) * sum((d.d1v - x.x1v * d.nd) ^ 2)) / x.n END AS s1v
  FROM days d JOIN ex x USING (ind, scope) GROUP BY d.ind, d.scope, x.g, x.n, x.x1, x.x3, x.x1v
)
SELECT c.ind, c.scope, CASE WHEN c.scope IN ('h1', 'h2') THEN '判定' WHEN c.scope = 'all' THEN '全体' ELSE '記述' END AS use,
  min(c.race_date) AS from_date, max(c.race_date) AS to_date, x.g AS days_n,
  sum(c.races) AS races, sum(c.no_series) AS no_series_races,
  sum(c.n) FILTER (WHERE c.gold = 1) AS gold_n, sum(c.k1) FILTER (WHERE c.gold = 1) AS gold_k1, sum(c.k3) FILTER (WHERE c.gold = 1) AS gold_k3,
  round(100 * (sum(c.k1) FILTER (WHERE c.gold = 1) - x.n * x.x1) / x.n, 1) AS gold_exp1_pct,
  round(100 * x.x1, 1) AS excess1_pt, round(100 * (x.x1 - 1.96 * s.s1), 1) AS ci1_lo, round(100 * (x.x1 + 1.96 * s.s1), 1) AS ci1_hi,
  round(x.x1 / NULLIF(s.s1, 0), 2) AS z1,
  round(100 * x.x1v, 1) AS excess1v_pt, round(100 * (x.x1v - 1.96 * s.s1v), 1) AS ci1v_lo, round(100 * (x.x1v + 1.96 * s.s1v), 1) AS ci1v_hi,
  round(100 * x.x3, 1) AS excess3_pt, round(100 * (x.x3 - 1.96 * s.s3), 1) AS ci3_lo, round(100 * (x.x3 + 1.96 * s.s3), 1) AS ci3_hi,
  round(x.x3 / NULLIF(s.s3, 0), 2) AS z3,
  round(sum(c.n) FILTER (WHERE c.gold = 1 AND c.boat_number = 1)::numeric / NULLIF(sum(c.n) FILTER (WHERE c.gold = 1), 0), 3) AS boat1_share,
  sum(c.n) FILTER (WHERE c.gold = 0) AS other_n, sum(c.k1) FILTER (WHERE c.gold = 0) AS other_k1,
  sum(c.k3) FILTER (WHERE c.gold = 0) AS other_k3,
  sum(c.approx) AS approx_n, sum(c.approx) FILTER (WHERE c.gold = 1) AS approx_gold_n
FROM cells c LEFT JOIN ex x USING (ind, scope) LEFT JOIN se s USING (ind, scope)
GROUP BY c.ind, c.scope, x.g, x.n, x.x1, x.x3, x.x1v, s.s1, s.s3, s.s1v
ORDER BY c.ind, c.scope;
