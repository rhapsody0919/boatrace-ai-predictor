-- セオリーカード TC-T4 とレース詳細の1行の固定の値（BOA-1814）。1〜3号艇が F 持ちのレースと、そうでないレースで、
-- その艇より外の艇番が1着のレース数。F 持ち＝その級別の期（5/1〜10/31・11/1〜4/30）で、前の日までに F がある
-- （同じ日の F は数えない。画面が使う出走表の F 数 race_entries.f_count も、そのレースの前の値）
-- 母数は6艇の進入がそろい1着が1艇のレース。結果の集計で、1着の当たりを保証しない。終わりの日は測った日に固定する
with runs as (
  select race_id, race_date, racer_id, boat_number, course, finish_rank,
         coalesce(is_flying, false) f,
         (extract(year from race_date - interval '4 months'))::int * 10
           + case when extract(month from race_date) between 5 and 10 then 1 else 2 end term
  from run_facts
  where race_date between date '2019-05-01' and date '2026-12-26'
),
held as (
  select race_id, boat_number, course, finish_rank,
         coalesce(sum(f::int) over (
           partition by racer_id, term order by race_date
           range between unbounded preceding and interval '1 day' preceding), 0) f_before
  from runs
),
races as (
  select race_id, min(boat_number) filter (where finish_rank = 1) winner
  from held
  group by race_id
  having count(*) = 6 and count(distinct course) = 6 and count(*) filter (where finish_rank = 1) = 1
)
select h.boat_number boat, (h.f_before > 0) holds, count(*) n,
       count(*) filter (where r.winner > h.boat_number) outer_win
from held h join races r using (race_id)
where h.boat_number <= 3
group by 1, 2
order by 1, 2
