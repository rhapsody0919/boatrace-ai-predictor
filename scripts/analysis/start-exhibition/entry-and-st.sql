-- スタート展示の並び・展示ST と、本番の進入・ST を比べる（記事 start-exhibition-guide の根拠、2026-12-27）
-- 並び: 6艇とも展示と本番の進入がそろうレース。進入固定のレースを含む。展示ST の F は start_flag が F で値は正なので、相関では符号を反す

-- order: 展示と本番が枠なりか、並びが同じか（b1_ は1号艇）
with b as (select r.race_id, r.boat_number b, r.course c, e.exhibition_course x from run_facts r join exhibition_data e on e.race_id=r.race_id and e.boat_number=r.boat_number where r.race_date between '2026-10-01' and '2026-12-26'),
g as (select race_id, count(*) n, count(c) nc, count(x) nx, count(distinct c) dc, count(distinct x) dx, bool_and(b=x) xw, bool_and(b=c) cw, bool_and(c=x) same, count(*) filter (where c<>x) diff, bool_or(b=1 and x=1) x1, bool_or(b=1 and c=1) c1 from b group by 1)
select xw ex_wakunari, cw real_wakunari, count(*) races, count(*) filter (where same) same_order, round(avg(diff),2) avg_moved, count(*) filter (where x1) b1_ex1, count(*) filter (where c1) b1_c1, count(*) filter (where x1 and not c1) b1_lost, count(*) filter (where not x1 and c1) b1_back from g where n=6 and nc=6 and nx=6 and dc=6 and dx=6 group by 1,2 order by 1,2;

-- orderByMonth: 月ごとの採用数と一致
with b as (select r.race_date d, r.race_id, r.boat_number b, r.course c, e.exhibition_course x from run_facts r join exhibition_data e on e.race_id=r.race_id and e.boat_number=r.boat_number where r.race_date between '2026-10-01' and '2026-12-26'),
g as (select to_char(d,'YYYY-MM') m, race_id, count(*) n, count(distinct c) dc, count(distinct x) dx, bool_and(c=x) same, bool_and(b=x) xw from b group by 1,2)
select m, count(*) all_races, count(*) filter (where n=6 and dc=6 and dx=6) used, count(*) filter (where n=6 and dc=6 and dx=6 and same) same, count(*) filter (where n=6 and dc=6 and dx=6 and xw) xw from g group by 1 order by 1;

-- movedIn: 展示で艇番より内に入った艇の、本番のコース
with b as (select r.race_id, r.boat_number b, r.course c, e.exhibition_course x from run_facts r join exhibition_data e on e.race_id=r.race_id and e.boat_number=r.boat_number where r.race_date between '2026-10-01' and '2026-12-26'),
g as (select race_id from b group by 1 having count(*)=6 and count(distinct c)=6 and count(distinct x)=6)
select b.b boat, count(*) runs, count(*) filter (where x<b) moved_in_ex, count(*) filter (where x<b and c=x) same_course, count(*) filter (where x<b and c<x) more_in, count(*) filter (where x<b and c>x and c<b) half, count(*) filter (where x<b and c>=b) gave_up, count(*) filter (where x=b and c<b) sudden, count(*) filter (where x=b) ex_same, count(*) filter (where c=x) same_all from b join g using (race_id) group by 1 order by 1;

-- stBands: 展示ST の帯ごとの、本番の平均ST（本番の F・L は平均から除く。走数 n は含む）
with b as (select coalesce(e.start_flag,'-') fl, e.start_timing x, r.start_timing s, r.is_flying f, r.is_late_start l, r.course c, r.finish_rank k from run_facts r join exhibition_data e on e.race_id=r.race_id and e.boat_number=r.boat_number where r.race_date between '2026-10-01' and '2026-12-26' and e.start_timing is not null and r.course is not null)
select fl, case when x<0 then 'neg' when x<0.05 then '00-04' when x<0.10 then '05-09' when x<0.15 then '10-14' when x<0.20 then '15-19' when x<0.25 then '20-24' when x<0.30 then '25-29' else '30+' end bin, count(*) n, round(avg(s) filter (where not f and not l),4) real_st, round(100.0*avg((f)::int),2) f_pct, round(100.0*avg((k=1)::int),1) win, round(100.0*avg((k=1)::int) filter (where c=1),1) win_c1, count(*) filter (where c=1) n_c1, min(x), max(x) from b group by 1,2 order by 1,2;

-- stCorrelation: 展示ST と本番ST の相関（本番の F・L を除く）
with b as (select abs(e.start_timing) x, case when e.start_flag='F' then -abs(e.start_timing) else e.start_timing end xs, r.start_timing s, r.race_id from run_facts r join exhibition_data e on e.race_id=r.race_id and e.boat_number=r.boat_number where r.race_date between '2026-10-01' and '2026-12-26' and e.start_timing is not null and r.start_timing is not null and not r.is_flying and not r.is_late_start)
select count(*) n, count(distinct race_id) races, round(corr(xs,s)::numeric,3) corr, round(avg(xs),4) ex_mean, round(avg(s),4) real_mean, round(stddev(xs),4) ex_sd, round(stddev(s),4) real_sd, round(avg((abs(xs-s)<=0.05)::int)*100,1) within05, round(avg((xs<0)::int)*100,1) ex_f_pct from b;
