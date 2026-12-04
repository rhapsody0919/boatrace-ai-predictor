-- E30-b（審査の後の版、12/4）。処置の会場と、同じ日付の対照の会場の数を、窓ごとに1回の集計で出す（差の差）。読み取りだけ
-- 処置: 公式の6場（2026、主）と試しの2場（2025、感度の確かめ）。s = E30 の日付
-- 対照: 公式・試し・第三者で切り替えとされる 02・03・04 のどれでもなく、a2 で [2026-04-01, 2026-10-09) にモーターの入れ替えが無い会場
--   = 01・09・10・12・16・17・20・22（a の結果から。E30 が来ていないかは未確認。10・12・22 は 2026-02〜03 に入れ替え）
-- 窓: post = [s, s+L)、L = min(183, データの末 − s)。y1 = 1年前の同じ暦。公式の6場は pre_main = [2025-12-03, 2026-04-01) とその1年前も（元の差の補助の確かめ）
-- 数: facts（kb を含む）。1着の無いレースは races_all にだけ数える。勝ちは finish_rank = 1。ST は F・L を除く
WITH t(v, s, src) AS (VALUES
  (6, DATE '2026-04-09', 'official'), (21, DATE '2026-04-16', 'official'), (13, DATE '2026-04-17', 'official'),
  (5, DATE '2026-04-18', 'official'), (18, DATE '2026-04-20', 'official'), (19, DATE '2026-04-29', 'official'),
  (11, DATE '2025-05-01', 'trial'), (24, DATE '2025-06-22', 'trial')
), ctrl(v) AS (VALUES (1), (9), (10), (12), (16), (17), (20), (22)
), e AS (SELECT max(race_date) AS e FROM race_facts WHERE has_result
), w0 AS (
  SELECT t.v, t.src, t.s, t.s + least(183, (SELECT e FROM e) - t.s) AS to0 FROM t
), win AS (
  SELECT v, src, s, 'post'::text AS label, s AS from_d, to0 AS to_d FROM w0
  UNION ALL SELECT v, src, s, 'y1', (s - interval '1 year')::date, (to0 - interval '1 year')::date FROM w0
  UNION ALL SELECT v, src, s, 'pre_main', DATE '2025-12-03', DATE '2026-04-01' FROM w0 WHERE src = 'official'
  UNION ALL SELECT v, src, s, 'pre_main_y1', DATE '2024-12-03', DATE '2025-04-01' FROM w0 WHERE src = 'official'
), cells AS (
  SELECT w.v AS tv, w.src, w.s, w.label, w.from_d, w.to_d, 'treated'::text AS grp, w.v AS cv FROM win w
  UNION ALL SELECT w.v, w.src, w.s, w.label, w.from_d, w.to_d, 'control', c.v FROM win w CROSS JOIN ctrl c
), r AS (
  SELECT c.tv, c.src, c.s, c.label, c.from_d, c.to_d, c.grp, f.race_id, f.technique, (f.finish_order[1] IS NOT NULL AND f.race_status IS DISTINCT FROM 'no_race') AS ok
  FROM cells c JOIN race_facts f ON f.race_id >= c.from_d::text AND f.race_id < c.to_d::text AND f.venue_code = c.cv
), ra AS (
  SELECT tv, src, s, label, from_d, to_d, grp, count(*) AS races_all, count(*) FILTER (WHERE ok) AS races,
    count(*) FILTER (WHERE ok AND technique = '逃げ') AS nige, count(*) FILTER (WHERE ok AND technique = '差し') AS sashi,
    count(*) FILTER (WHERE ok AND technique = 'まくり') AS makuri, count(*) FILTER (WHERE ok AND technique = 'まくり差し') AS makurisashi,
    count(*) FILTER (WHERE ok AND technique = '抜き') AS nuki, count(*) FILTER (WHERE ok AND technique = '恵まれ') AS megumare
  FROM r GROUP BY 1, 2, 3, 4, 5, 6, 7
), xa AS (
  SELECT r.tv, r.label, r.grp,
    count(*) FILTER (WHERE x.course IS NULL) AS course_null,
    count(*) FILTER (WHERE x.course = 1) AS s1, count(*) FILTER (WHERE x.course = 1 AND x.finish_rank = 1) AS w1,
    count(*) FILTER (WHERE x.course = 2) AS s2, count(*) FILTER (WHERE x.course = 2 AND x.finish_rank = 1) AS w2,
    count(*) FILTER (WHERE x.course = 3) AS s3, count(*) FILTER (WHERE x.course = 3 AND x.finish_rank = 1) AS w3,
    count(*) FILTER (WHERE x.course = 4) AS s4, count(*) FILTER (WHERE x.course = 4 AND x.finish_rank = 1) AS w4,
    count(*) FILTER (WHERE x.course = 5) AS s5, count(*) FILTER (WHERE x.course = 5 AND x.finish_rank = 1) AS w5,
    count(*) FILTER (WHERE x.course = 6) AS s6, count(*) FILTER (WHERE x.course = 6 AND x.finish_rank = 1) AS w6,
    count(x.start_timing) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)) AS st_n,
    round(sum(x.start_timing) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)), 3) AS st_sum,
    round(sum(x.start_timing ^ 2) FILTER (WHERE NOT coalesce(x.is_flying, false) AND NOT coalesce(x.is_late_start, false)), 4) AS st_sumsq
  FROM r JOIN run_facts x ON x.race_id = r.race_id WHERE r.ok GROUP BY 1, 2, 3
)
SELECT ra.*, xa.course_null, s1, w1, s2, w2, s3, w3, s4, w4, s5, w5, s6, w6, st_n, st_sum, st_sumsq
FROM ra LEFT JOIN xa USING (tv, label, grp)
ORDER BY tv, label, grp;
