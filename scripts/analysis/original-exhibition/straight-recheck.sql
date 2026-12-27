-- オリジナル展示の「直線」「まわり足」と着順の関係を、2025-12-03〜2026-12-26 で比べ直す（読み取りだけ。1本ずつ流す）
-- 記事 boatrace-deashi-guide・exhibition-run-guide の数字の元。結果は data/analysis/original-exhibition/straight-recheck.json
-- 対象: まわり足・直線・展示タイム・進入コースが6艇とも分かるレース。着順の無い艇（F・失格等）は3着以内に入らなかった側
-- race_original_exhibition_values は 2026-04-20〜09-21 が空。2025-12-03〜2026-04-19 は後から埋めた分で、発走前の値かは未確認

-- 1) タイムの順位の帯（1=1〜2位、2=3〜4位、3=5〜6位）ごとの着順
with o as materialized (
  select race_id, boat_number,
    max(value) filter (where kind = 'まわり足') t,
    max(value) filter (where kind = '直線') s
  from race_original_exhibition_values
  where kind in ('まわり足', '直線') and race_id >= '2025-12-03' and race_id < '2026-12-27'
  group by 1, 2
), b as materialized (
  select o.race_id, f.race_date d, f.course c, f.finish_rank fr, f.exhibition_time e, t, s, n.win_rate w, n.motor_2rate m
  from o
  join run_facts f on f.race_id = o.race_id and f.boat_number = o.boat_number
  join race_entries n on n.race_id = o.race_id and n.boat_number = o.boat_number
), g as materialized (
  select *, count(*) over r n6, sum(1 << c) over r cs, count(e) over r ne, count(t) over r nt, count(s) over r ns
  from b window r as (partition by race_id)
), r as materialized (
  select race_id, d, c,
    (coalesce(fr, 9) = 1)::int y1, (coalesce(fr, 9) <= 3)::int y3,
    rank() over (partition by race_id order by t) turn,
    rank() over (partition by race_id order by s) straight,
    rank() over (partition by race_id order by e) exh,
    rank() over (partition by race_id order by w desc nulls last) rw,
    rank() over (partition by race_id order by m desc nulls last) rm
  from g where n6 = 6 and cs = 126 and ne = 6 and nt = 6 and ns = 6
)
select kind, (rk + 1) / 2 band,
  count(*) filter (where c = 1) n_c1, sum(y1) filter (where c = 1) win_c1, round(100.0 * avg(y1) filter (where c = 1), 1) pct_win_c1,
  count(*) filter (where c > 1) n_c26, sum(y3) filter (where c > 1) top3_c26, round(100.0 * avg(y3) filter (where c > 1), 1) pct_top3_c26
from r cross join lateral (values ('turn', turn), ('straight', straight), ('exh', exh)) v(kind, rk)
group by 1, 2 order by 1, 2;

-- 2) コース・展示タイムの順位・勝率の順位・モーター2連率が上位3位かどうか、が同じ艇どうしで、1〜2位と5〜6位の差（ポイント）。2〜6コース
--    重みは各組の少ない側の艇数。標準誤差は艇を独立と見た近似
with o as materialized (
  select race_id, boat_number,
    max(value) filter (where kind = 'まわり足') t,
    max(value) filter (where kind = '直線') s
  from race_original_exhibition_values
  where kind in ('まわり足', '直線') and race_id >= '2025-12-03' and race_id < '2026-12-27'
  group by 1, 2
), b as materialized (
  select o.race_id, f.race_date d, f.course c, f.finish_rank fr, f.exhibition_time e, t, s, n.win_rate w, n.motor_2rate m
  from o
  join run_facts f on f.race_id = o.race_id and f.boat_number = o.boat_number
  join race_entries n on n.race_id = o.race_id and n.boat_number = o.boat_number
), g as materialized (
  select *, count(*) over r n6, sum(1 << c) over r cs, count(e) over r ne, count(t) over r nt, count(s) over r ns
  from b window r as (partition by race_id)
), r as materialized (
  select race_id, d, c,
    (coalesce(fr, 9) = 1)::int y1, (coalesce(fr, 9) <= 3)::int y3,
    rank() over (partition by race_id order by t) turn,
    rank() over (partition by race_id order by s) straight,
    rank() over (partition by race_id order by e) exh,
    rank() over (partition by race_id order by w desc nulls last) rw,
    rank() over (partition by race_id order by m desc nulls last) rm
  from g where n6 = 6 and cs = 126 and ne = 6 and nt = 6 and ns = 6
)
, k as (
  select kind, period, c, exh, rw, (rm <= 3) motor_top3,
    count(*) filter (where rk <= 2) nh, count(*) filter (where rk >= 5) nl,
    avg(y1) filter (where rk <= 2) h1, avg(y1) filter (where rk >= 5) l1,
    avg(y3) filter (where rk <= 2) h3, avg(y3) filter (where rk >= 5) l3
  from r
  cross join lateral (values ('turn', turn), ('straight', straight)) v(kind, rk)
  cross join lateral (values ('all'), (case when d < '2026-05-01' then 'before_2026_04_19' else 'after_2026_09_22' end)) p(period)
  where c > 1
  group by 1, 2, 3, 4, 5, 6
)
select kind, period, sum(nh) n_high, sum(nl) n_low, sum(least(nh, nl)) weight,
  round((100 * sum((h1 - l1) * least(nh, nl)) / sum(least(nh, nl)))::numeric, 2) diff_win,
  round((100 * sqrt(sum(least(nh, nl) ^ 2 * (h1 * (1 - h1) / nh + l1 * (1 - l1) / nl))) / sum(least(nh, nl)))::numeric, 2) se_win,
  round((100 * sum((h3 - l3) * least(nh, nl)) / sum(least(nh, nl)))::numeric, 2) diff_top3,
  round((100 * sqrt(sum(least(nh, nl) ^ 2 * (h3 * (1 - h3) / nh + l3 * (1 - l3) / nl))) / sum(least(nh, nl)))::numeric, 2) se_top3
from k where nh > 0 and nl > 0 group by 1, 2 order by 1, 2;
