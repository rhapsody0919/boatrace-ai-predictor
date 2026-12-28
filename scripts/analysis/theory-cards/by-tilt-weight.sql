-- セオリーカード TC-T5・T9（BOA-1815）。終わりの日は測った日に固定する。どれも素の値で、艇・会場の力はそろえていない
-- tilt: 本番の進入が2〜6コースの走を、チルトの水準と進入コースで分けた回数。チルトは 2026-09 からほぼ全走に入る
--       v1〜v6 は 1着・まくりで1着・まくり差しで1着・着順あり（F・欠場・失格などは無し）・5着か6着・3着以内
-- tilt_venue: 同じ走を江戸川とそれ以外に分けた物（k が会場、sub がチルトの水準）。v1〜v6 は tilt と同じ
-- weight: 同じレースの6艇の体重の平均から3kg以上軽い・重い（3kg は目安、根拠なし）の、展示の直線・まわり足
--       n は走の数、v1 は6艇の平均との差（秒、負が速い）。オリジナル展示は 2025-12-03 から出す会場だけ。6艇そろうレースだけ
with t as (
  select case when a.tilt < 0 then 'down' when a.tilt = 0 then 'zero' when a.tilt = 0.5 then 'half' else 'up1' end k,
         a.course, a.finish_rank r, f.technique, f.venue_code v
  from run_facts a join race_facts f on f.race_id = a.race_id
  where a.race_date between '2026-09-01' and '2026-12-28' and a.tilt is not null and a.course between 2 and 6
),
u as (
  select race_id, boat_number, weight - avg(weight) over (partition by race_id) wd, count(weight) over (partition by race_id) nw
  from run_facts
  where race_date between '2025-12-03' and '2026-12-28'
),
o as (
  select race_id, boat_number, kind, value - avg(value) over (partition by race_id, kind) d, count(*) over (partition by race_id, kind) nk
  from race_original_exhibition_values
  where kind in ('直線', 'まわり足') and value > 0
)
select 'tilt' q, k, course::text sub, count(*) n,
       count(*) filter (where r = 1) v1,
       count(*) filter (where r = 1 and technique = 'まくり') v2,
       count(*) filter (where r = 1 and technique = 'まくり差し') v3,
       count(r) v4,
       count(*) filter (where r in (5, 6)) v5,
       count(*) filter (where r <= 3) v6
from t
group by k, course
union all
select 'tilt_venue', case when v = 3 then 'edogawa' else 'other' end, k, count(*),
       count(*) filter (where r = 1),
       count(*) filter (where r = 1 and technique = 'まくり'),
       count(*) filter (where r = 1 and technique = 'まくり差し'),
       count(r),
       count(*) filter (where r in (5, 6)),
       count(*) filter (where r <= 3)
from t
group by 2, 3
union all
select 'weight', case when u.wd <= -3 then 'light' when u.wd >= 3 then 'heavy' else 'mid' end, o.kind,
       count(*), round(avg(o.d)::numeric, 4), null, null, null, null, null
from u join o on o.race_id = u.race_id and o.boat_number = u.boat_number
where u.nw = 6 and o.nk = 6
group by 2, 3
order by 1, 2, 3
