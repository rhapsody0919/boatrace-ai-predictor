-- 選手ページ「スタートの速さ」の比べる相手（同じコースの全艇の平均）を、進入コースごとに出す（claude_ro で読む）。
-- 定義は src/pure/racerStartMetrics.js と同じ: 同じレースの艇のうち、ST が 0 以上 1 未満で F・L・欠でない艇だけを
-- ST の昇順に並べる（同タイムは同じ順位＝rank()）。トップ＝順位1、相手との差＝(相手の ST の和)/(相手の数)−自分。
-- 期間は直近150日。結果は racerStartMetrics.js の COURSE_BASELINE に写す。
--   node --env-file=<ro の env> scripts/db/ro-query.js --file scripts/analysis/racer-st-metrics/course-baseline.sql
with field as (
  select race_id, course, start_timing st,
    rank() over (partition by race_id order by start_timing) r,
    count(*) over (partition by race_id) n,
    sum(start_timing) over (partition by race_id) s
  from run_facts
  where race_date >= current_date - 150
    and start_timing >= 0 and start_timing < 1
    and coalesce(is_flying, false) = false
    and coalesce(finish_mark, '') not in ('F', 'L', '欠')
)
select coalesce(course::text, 'all') course, count(*) boats,
  round(avg((r = 1)::int), 4) top_rate,
  round(avg(r), 3) rank_avg,
  round(avg((s - st) / (n - 1) - st) filter (where n >= 2), 4) rel_st
from field
group by rollup(course)
order by 1
