-- 決まり手をコース・スタート差・1コースの着順で分ける（記事 boatrace-makuri-sashi-guide の根拠、2026-12-27）
-- 採用: 6艇立てで、進入・ST・1着がそろい、F・L・欠場と決まり手の欠けが無いレース。スタート差は小数2桁の値なので境目を 0.045 と -0.005 に置く

-- courseWins: 勝ったコースごとの決まり手
with g as (
 select race_id, max(course) filter (where finish_rank=1) wc
 from run_facts where race_date between '2026-01-01' and '2026-12-25' group by race_id
 having count(*)=6 and count(course)=6 and count(start_timing)=6 and count(*) filter (where finish_rank=1)=1 and count(*) filter (where coalesce(finish_code,'') ~ '^(F|L|K)' or is_flying or is_late_start)=0
)
select wc, count(*) n, count(*) filter (where technique='逃げ') nige, count(*) filter (where technique='まくり') mk, count(*) filter (where technique='差し') ss, count(*) filter (where technique='まくり差し') mz, count(*) filter (where technique='抜き') nk, count(*) filter (where technique='恵まれ') mg
from g join race_facts using(race_id) where technique is not null group by 1 order by 1;

-- course1Second: 1コースが2着に残った数（in2）
with g as (
 select race_id, max(course) filter (where finish_rank=1) wc, max(finish_rank) filter (where course=1) f1
 from run_facts where race_date between '2026-01-01' and '2026-12-25' group by race_id
 having count(*)=6 and count(course)=6 and count(start_timing)=6 and count(*) filter (where finish_rank=1)=1 and count(*) filter (where coalesce(finish_code,'') ~ '^(F|L|K)' or is_flying or is_late_start)=0
)
select wc, technique t, count(*) n, count(*) filter (where f1=2) in2 from g join race_facts using(race_id) where technique in ('まくり','差し','まくり差し') group by 1,2 order by 1,2;

-- course2Start: 2コースの勝ち方と、1コースとのスタート差（w2fast は0.05秒以上早い、w2late は遅い）
with g as (
 select race_id, max(course) filter (where finish_rank=1) wc, max(finish_rank) filter (where course=1) f1, max(start_timing) filter (where course=1) s1, max(start_timing) filter (where finish_rank=1) sw
 from run_facts where race_date between '2026-01-01' and '2026-12-25' group by race_id
 having count(*)=6 and count(course)=6 and count(start_timing)=6 and count(*) filter (where finish_rank=1)=1 and count(*) filter (where coalesce(finish_code,'') ~ '^(F|L|K)' or is_flying or is_late_start)=0
)
select technique t, count(*) n, count(*) filter (where f1=2) f2, count(*) filter (where f1=3) f3, count(*) filter (where f1>=4) f4, count(*) filter (where f1 is null) fnull,
 count(*) filter (where wc=2) w2, count(*) filter (where wc=2 and s1-sw>=0.045) w2fast, count(*) filter (where wc=2 and s1-sw<-0.005) w2late
from g join race_facts using(race_id) where technique is not null group by 1 order by 1;

-- course2WinByStart: 1コースとのスタート差ごとの、2コースの1着率
with g as (
 select race_id, max(start_timing) filter (where course=1) s1, max(start_timing) filter (where course=2) s2, max(finish_rank) filter (where course=2) f2
 from run_facts where race_date between '2026-01-01' and '2026-12-25' group by race_id
 having count(*)=6 and count(course)=6 and count(start_timing)=6 and count(*) filter (where finish_rank=1)=1 and count(*) filter (where coalesce(finish_code,'') ~ '^(F|L|K)' or is_flying or is_late_start)=0
)
select case when s1-s2>=0.045 then '0.05秒以上早い' when s1-s2>=-0.005 then '0〜0.04秒早い' else '遅い' end st, count(*) n, count(*) filter (where f2=1) win, round(100.0*count(*) filter (where f2=1)/count(*),1) pct
from g join race_facts using(race_id) where technique is not null group by 1 order by 1;
