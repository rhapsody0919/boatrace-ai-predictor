-- セオリーカード TC-T9（BOA-1815）。体重の軽い艇・重い艇の展示の直線・まわり足を、会場ごとに数える
-- 分け方と値は by-tilt-weight.sql の weight と同じ（6艇の体重の平均から3kg以上。3kg は目安、根拠なし。sum_sec は6艇の平均との差の合計、負が速い）
-- 会場の数・期間を出すための物。体重とオリジナル展示がそろうのは 2026-04-10 から（run_facts の体重が 2026-01〜03 に無い）。級・性別・会場ごとの計り方はそろえていない素の値。終わりの日は測った日に固定する
with u as (
  select race_id, boat_number, weight - avg(weight) over (partition by race_id) wd, count(weight) over (partition by race_id) nw
  from run_facts
  where race_date between '2025-12-03' and '2026-12-28'
),
o as (
  select race_id, boat_number, kind, value - avg(value) over (partition by race_id, kind) d, count(*) over (partition by race_id, kind) nk
  from race_original_exhibition_values
  where kind in ('直線', 'まわり足') and value > 0
)
select substr(o.race_id, 12, 2)::int venue, o.kind,
       case when u.wd <= -3 then 'light' when u.wd >= 3 then 'heavy' else 'mid' end weight,
       count(*) n, round(sum(o.d)::numeric, 3) sum_sec, count(distinct o.race_id) races,
       min(substr(o.race_id, 1, 10)) from_date, max(substr(o.race_id, 1, 10)) to_date
from u join o on o.race_id = u.race_id and o.boat_number = u.boat_number
where u.nw = 6 and o.nk = 6
group by 1, 2, 3
order by 1, 2, 3
