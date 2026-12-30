-- セオリーカード TC-T1・T2 の固定の値（BOA-1815）。風の区分ごとの、1着の進入コースと決まり手のレース数
-- 区分は race_facts.wind_sector（src/pure/windSector.js。head_strong=向かい風4m以上、tail_strong=追い風4m以上、calm_cross=1m以下か横風）
-- kb の風向は8方位の記録からの換算で、会場により追い風・向かい風に入る角度が main と違う。結果は era ごとにも持つ
-- main の風は直前情報の風と結果ページの風が混ざる（race_facts.condition_source）
-- 母数は1着が1艇で、進入コース・決まり手・風の区分がそろうレース。not f.dead_heat は kb では2着以下の同着も落とし、main では落とさない（main は常に false）
-- 風の区分が無いのは main の風速2m以上で向きの記録が無いレースで、8,017R（うち 2025-12 が 2,891、2026-01 が 4,026）。era は kb（〜2025-12-02）と main で風向の取り方が違うので分けて持つ
-- 結果と本番の進入の集計で、事前の予想には使えない。終わりの日は測った日に固定する
with w as (
  select race_id, era, min(course) c, min(boat_number) b
  from run_facts
  where race_date between '2019-04-01' and '2026-12-28' and finish_rank = 1
  group by race_id, era
  having count(*) = 1
)
select w.era, f.wind_sector sector, count(*) n,
       count(*) filter (where w.c = 1) c1win,
       count(*) filter (where f.technique = 'まくり' and w.c >= 4) dash_makuri,
       count(*) filter (where f.technique = 'まくり差し' and w.c >= 4) dash_makurisashi,
       count(*) filter (where f.technique = 'まくり' and w.c = 4) makuri4,
       count(*) filter (where f.technique = '差し' and w.c = 2) sashi2,
       count(*) filter (where f.technique = '差し' and w.c = 3) sashi3,
       count(*) filter (where f.technique = '差し' and w.b = 2) sashi_boat2,
       count(*) filter (where f.technique = '差し' and w.b = 3) sashi_boat3
from w join race_facts f on f.race_id = w.race_id
where f.wind_sector is not null and f.technique is not null and w.c is not null and not f.dead_heat
group by 1, 2
order by 1, 2
