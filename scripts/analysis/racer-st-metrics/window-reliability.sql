-- 選手どうしの ST の順位表の窓の走数 N を決める測り（claude_ro で読む。:N と :DAYS を置き換えて回す）。
-- 定義は src/pure/racerStartMetrics.js と同じ（ST 0 以上 1 未満・F/L/欠でない艇だけを rank()、相手との差＝相手の平均−自分）。
-- 各選手の欠場を除いた新しい順の 2N 走を、交互（奇数・偶数番目）と前後（新しい N・古い N）の2通りに分け、
-- 2つの半分の指標の選手の間の相関（＝N 走の信頼性）を、全体と級ごと（窓の最新の走の級）に出す。
-- *_adj は走ごとに同じ期間の同じ進入コースの全艇の平均を引いた値。
with rf as (
  select race_id, racer_id, racer_class, course, start_timing st,
    (start_timing >= 0 and start_timing < 1 and coalesce(is_flying, false) = false
      and coalesce(finish_mark, '') not in ('F', 'L')) ok
  from run_facts
  where race_date >= current_date - :DAYS
    and coalesce(finish_mark, '') <> '欠' and racer_id is not null
), runs as (
  select racer_id, racer_class, course, ok, st,
    case when ok then rank() over (partition by race_id order by case when ok then st end nulls last) end r,
    count(*) filter (where ok) over (partition by race_id) n,
    sum(st) filter (where ok) over (partition by race_id) s,
    row_number() over (partition by racer_id order by race_id desc) k
  from rf
), w as (
  select racer_id, racer_class, course, k, st, ((r = 1)::int)::float8 top,
    case when n >= 2 then (s - st) / (n - 1) - st end rel
  from runs where ok
), base as (
  select course, avg(top) b_top, avg(st) b_st, avg(rel) b_rel from w group by course
), elig as (
  select racer_id, max(racer_class) filter (where k = 1) cls
  from runs group by racer_id having max(k) >= 2 * :N
), halves as (
  select w.racer_id, s.split,
    case when s.split = 'alt' then (w.k % 2) else (w.k > :N)::int end h,
    w.top, w.st, w.rel, w.top - b.b_top top_adj, w.st - b.b_st st_adj, w.rel - b.b_rel rel_adj
  from w join elig using (racer_id) join base b on b.course = w.course
  cross join (values ('alt'), ('time')) s(split)
  where w.k <= 2 * :N
), agg as (
  select racer_id, split, h, count(*) m,
    avg(top) top, avg(st) st, avg(rel) rel, avg(top_adj) top_adj, avg(st_adj) st_adj, avg(rel_adj) rel_adj
  from halves group by racer_id, split, h
), pairs as (
  select a.split, e.cls, a.top t0, b.top t1, a.st s0, b.st s1, a.rel r0, b.rel r1,
    a.top_adj ta0, b.top_adj ta1, a.st_adj sa0, b.st_adj sa1, a.rel_adj ra0, b.rel_adj ra1, a.m m0, b.m m1
  from agg a join agg b on a.racer_id = b.racer_id and a.split = b.split and a.h = 0 and b.h = 1
  join elig e on e.racer_id = a.racer_id
)
select :N n, split, coalesce(cls, 'all') cls, count(*) racers, round(avg((m0 + m1) / 2.0), 1) ranked_per_half,
  round(corr(t0, t1)::numeric, 3) top, round(corr(ta0, ta1)::numeric, 3) top_adj,
  round(corr(s0, s1)::numeric, 3) st, round(corr(sa0, sa1)::numeric, 3) st_adj,
  round(corr(r0, r1)::numeric, 3) rel, round(corr(ra0, ra1)::numeric, 3) rel_adj
from pairs group by split, rollup(cls) order by split, cls
