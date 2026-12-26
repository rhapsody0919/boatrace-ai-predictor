-- チルト2〜3度と0度以下を、同じ選手・モーター・会場の中で比べる（記事 boatrace-tilt-guide の根拠、2026-12-26）
-- 差は、同じレースの6艇の平均との差から艇番の平均を引いた値。df>0 は2〜3度のほうが秒数が大きい（遅い）。faster は秒数が小さくなった選手の数
with u as materialized (select race_id, boat_number b, racer_id, motor_number mo, tilt t, exhibition_time e from run_facts where race_date between '2026-09-22' and '2026-12-25' and tilt is not null),
 c as materialized (select distinct racer_id, mo from u where t>=2),
 k as materialized (select u.* from u join c using(racer_id,mo) where t<=0 or t>=2),
 rr as materialized (select distinct race_id from k),
 o as materialized (select o.race_id, o.boat_number b, o.kind, o.value - avg(o.value) over (partition by o.race_id,o.kind) d, count(*) over (partition by o.race_id,o.kind) nk
  from rr cross join lateral (select * from race_original_exhibition_values z where z.race_id=rr.race_id and z.kind in ('まわり足','一周') and z.value>0) o
  union all select r.race_id, r.boat_number, '展示タイム', r.exhibition_time - avg(r.exhibition_time) over (partition by r.race_id), count(r.exhibition_time) over (partition by r.race_id) from rr join run_facts r on r.race_id=rr.race_id and r.race_date between '2026-09-22' and '2026-12-25'),
 a as (select k.*, substr(k.race_id,12,2) v, o.kind, o.d from k join o using(race_id,b) where nk=6),
 m as (select o.kind, o.b, avg(o.d) bd from o left join k using(race_id,b) where o.nk=6 and k.b is null group by 1,2),
 g as (select a.kind, racer_id, mo, v, t>=2 hi, avg(d-bd) y from a join m on m.kind=a.kind and m.b=a.b group by 1,2,3,4,5),
 p as (select x.kind, x.racer_id, avg(y.y-x.y) df, count(*) np from g x join g y using(kind,racer_id,mo,v) where not x.hi and y.hi group by 1,2)
select kind, count(*) racers, sum(np) pairs, round(avg(df)::numeric,4) diff, round((stddev(df)/sqrt(count(*)))::numeric,4) se, sum((df<0)::int) faster from p group by 1
