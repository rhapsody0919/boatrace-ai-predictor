-- 窓の走数 N の最適を、先の走を当てる力で比べる（claude_ro で読む。:DAYS を置き換える）。
-- 各選手の欠場を除いた新しい順の走で、最新の60走（k=1..60）を「当てる先」、その前の N 走（k=61..60+N）を「窓」にし、
-- 窓の値と当てる先の値の選手の間の相関を N ごとに出す。顔ぶれは全ての N で同じ（k が 60+240 以上ある選手）。
-- 当てる先（t_*）はコースを引いた値。窓の top・st・rel は生の値、*_adj はコースを引いた値（生どうしの比べではない。差は 0.01 以内）。
-- ノイズ（N が小さい）と古さ（N が大きい）の釣り合いで、相関が最大の N が順位表に合う窓。定義は window-reliability.sql と同じ。
with rf as (
  select race_id, race_date, racer_id, racer_class, course, start_timing st,
    (start_timing >= 0 and start_timing < 1 and coalesce(is_flying, false) = false
      and coalesce(finish_mark, '') not in ('F', 'L')) ok
  from run_facts
  where race_date >= current_date - :DAYS
    and coalesce(finish_mark, '') <> '欠' and racer_id is not null
), runs as (
  select racer_id, racer_class, race_date, course, ok, st,
    case when ok then rank() over (partition by race_id order by case when ok then st end nulls last) end r,
    count(*) filter (where ok) over (partition by race_id) n,
    sum(st) filter (where ok) over (partition by race_id) s,
    row_number() over (partition by racer_id order by race_id desc) k
  from rf
), w as (
  select racer_id, course, k, race_date, st, ((r = 1)::int)::float8 top,
    case when n >= 2 then (s - st) / (n - 1) - st end rel
  from runs where ok
), base as (
  select course, avg(top) b_top, avg(st) b_st, avg(rel) b_rel from w group by course
), elig as (
  select racer_id, max(racer_class) filter (where k = 1) cls
  from runs group by racer_id having max(k) >= 300
), wa as (
  select w.racer_id, w.k, w.race_date, w.top, w.st, w.rel,
    w.top - b.b_top top_adj, w.st - b.b_st st_adj, w.rel - b.b_rel rel_adj
  from w join elig using (racer_id) join base b on b.course = w.course where w.k <= 300
), tgt as (
  select racer_id, avg(top_adj) t_top, avg(st_adj) t_st, avg(rel_adj) t_rel from wa where k <= 60 group by racer_id
), win as (
  select wa.racer_id, v.nn, avg(top) top, avg(top_adj) top_adj, avg(st) st, avg(st_adj) st_adj,
    avg(rel) rel, avg(rel_adj) rel_adj, max(race_date) - min(race_date) span_days
  from wa cross join (values (30), (60), (90), (120), (180), (240)) v(nn)
  where wa.k > 60 and wa.k <= 60 + v.nn group by wa.racer_id, v.nn
)
select nn n, coalesce(e.cls, 'all') cls, count(*) racers, percentile_cont(0.5) within group (order by span_days) span_days_med,
  round(corr(top, t_top)::numeric, 3) top, round(corr(top_adj, t_top)::numeric, 3) top_adj,
  round(corr(st, t_st)::numeric, 3) st, round(corr(st_adj, t_st)::numeric, 3) st_adj,
  round(corr(rel, t_rel)::numeric, 3) rel, round(corr(rel_adj, t_rel)::numeric, 3) rel_adj
from win join tgt using (racer_id) join elig e using (racer_id)
group by nn, rollup(e.cls) order by cls, nn
