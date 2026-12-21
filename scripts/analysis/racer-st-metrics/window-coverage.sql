-- 窓の走数 N ごとに、そろえられる現役の選手の人数と、コースの偏りの大きさを測る（claude_ro で読む）。
-- 現役＝直近30日に走った選手。窓＝欠場を除いた新しい順の N 走（直近 400 日の中）。
-- course_sd: 窓のコースの全艇の平均（比べる相手）の選手の間の標準偏差。top_sd: 窓のトップ率の標準偏差。
-- rank_corr: コースを引く前と後のトップ率の順位の相関（Spearman）。
with rf as (
  select race_id, race_date, racer_id, racer_class, course, start_timing st,
    (start_timing >= 0 and start_timing < 1 and coalesce(is_flying, false) = false
      and coalesce(finish_mark, '') not in ('F', 'L')) ok
  from run_facts
  where race_date >= current_date - 400
    and coalesce(finish_mark, '') <> '欠' and racer_id is not null
), runs as (
  select racer_id, racer_class, race_date, course, ok, st,
    case when ok then rank() over (partition by race_id order by case when ok then st end nulls last) end r,
    row_number() over (partition by racer_id order by race_id desc) k
  from rf
), base as (
  select course, avg((r = 1)::int) b_top from runs where ok group by course
), active as (
  select racer_id, max(racer_class) filter (where k = 1) cls, max(k) total
  from runs group by racer_id having max(race_date) >= current_date - 30
), win as (
  select a.racer_id, a.cls, v.nn, avg((ru.r = 1)::int) top, avg(b.b_top) b_top,
    max(ru.race_date) - min(ru.race_date) span_days
  from active a cross join (values (30), (60), (90), (120), (180)) v(nn)
  join runs ru on ru.racer_id = a.racer_id and ru.k <= v.nn and ru.ok
  join base b on b.course = ru.course
  where a.total >= v.nn
  group by a.racer_id, a.cls, v.nn
), rk as (
  select *, rank() over (partition by nn order by top) r0, rank() over (partition by nn order by top - b_top) r1 from win
)
select nn n, coalesce(cls, 'all') cls, count(*) racers,
  (select count(*) from active a2 where coalesce(rk_cls.cls, a2.cls) = a2.cls) active,
  percentile_cont(0.5) within group (order by span_days) span_med, percentile_cont(0.9) within group (order by span_days) span_p90,
  round(stddev(top)::numeric, 4) top_sd, round(stddev(b_top)::numeric, 4) course_sd, round(corr(r0, r1)::numeric, 3) rank_corr
from rk rk_cls group by nn, rollup(cls) order by cls, nn
