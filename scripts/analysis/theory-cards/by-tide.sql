-- セオリーカード TC-T3（BOA-1815）。締切の時刻が満潮・干潮の前後30分のレースの、1コースの1着とまくり・差し
-- race_facts.tide_phase は空なので、tide_station_daily（気象庁の推算）の満潮・干潮の時刻と締切の時刻から分ける
-- 地点の表は public/data/tide-venue-stats.json の干満差のある12会場。満潮と干潮の両方に30分以内のレースは無い前提で high を先に取る
-- not f.dead_heat は kb では2着以下の同着も落とし、main では落とさない（main は常に false）
-- 素の値で、番組（レース番号）の偏りはそろえていない。そろえた比べは docs/design/data-gaps/analysis/tide-effect.md
with st(venue, code) as (values (3,'TK'),(4,'TK'),(6,'MI'),(14,'KM'),(15,'TX'),(16,'J8'),(17,'Q8'),(18,'QA'),(19,'CF'),(20,'N0'),(22,'QF'),(24,'NS')),
w as (
  select race_id, min(course) c
  from run_facts
  where race_date between '2019-04-01' and '2026-12-28' and finish_rank = 1
  group by race_id
  having count(*) = 1
),
r as (
  select f.venue_code venue, w.c, f.technique,
    case when exists (select 1 from unnest(t.high_times) x where abs(extract(epoch from (x - f.deadline_time))) <= 1800) then 'high'
         when exists (select 1 from unnest(t.low_times) x where abs(extract(epoch from (x - f.deadline_time))) <= 1800) then 'low'
         else 'other' end phase
  from w
  join race_facts f on f.race_id = w.race_id
  join st on st.venue = f.venue_code
  join tide_station_daily t on t.station_code = st.code and t.tide_date = f.race_date
  where f.deadline_time is not null and f.technique is not null and w.c is not null and not f.dead_heat
)
select venue, phase, count(*) n,
       count(*) filter (where c = 1) c1win,
       count(*) filter (where technique = 'まくり') makuri,
       count(*) filter (where technique = '差し') sashi
from r
group by 1, 2
order by 1, 2
