-- E30-a. 新燃料（E30）の導入日と、モーターの使用開始日（venue_motor_start_dates）・データから推したモーターの入れ替えの日を照らす。読み取りだけ
-- 公式の E30 の日付（official-data-spec 12/4）: 浜名湖(06) 4/9・芦屋(21) 4/16・尼崎(13) 4/17・多摩川(05) 4/18・徳山(18) 4/20・下関(19) 4/29（2026）
--   試し: びわこ(11) 2025-05-01〜・大村(24) 2025-06-22〜。第三者だけ: 江戸川(03)・平和島(04)・戸田(02)

-- a1. 取れている使用開始日（取り始めは 2026-09 下旬。それより前の入れ替えは無い）
SELECT venue_code, start_date, created_at FROM venue_motor_start_dates ORDER BY 1, 2;

-- a2. データから推すモーターの入れ替えの日（2024-01〜）。新しいモーターは2連率が 0 から始まる見込み（未確認）なので、
--     その日の艇の2連率の中央が前の開催日の 15 以上から 5 未満へ落ちた日を候補にする
WITH b AS (
  SELECT substr(race_id, 12, 2)::int AS v, left(race_id, 10)::date AS d, motor_2rate
  FROM kb_archive_boats WHERE race_id >= '2024-01-01' AND race_id < '2025-12-03'
  UNION ALL
  SELECT substr(race_id, 12, 2)::int, left(race_id, 10)::date, motor_2rate
  FROM race_entries WHERE race_id >= '2025-12-03'
), day AS (
  SELECT v, d, count(*) AS n, round(avg((motor_2rate = 0)::int), 2) AS zero_share,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY motor_2rate) AS med
  FROM b WHERE motor_2rate IS NOT NULL GROUP BY 1, 2
), lagged AS (
  SELECT *, lag(med) OVER w AS prev_med, lag(d) OVER w AS prev_d FROM day WINDOW w AS (PARTITION BY v ORDER BY d)
)
SELECT v, prev_d, d, prev_med, med, zero_share, n FROM lagged
WHERE med < 5 AND (prev_med IS NULL OR prev_med >= 15)
ORDER BY v, d;

-- a3. 2連率が NULL の割合（新しいモーターが 0 でなく NULL で出る会場がないか）。2026-03〜05 の会場ごと
SELECT substr(race_id, 12, 2)::int AS v, count(*) AS n, count(*) FILTER (WHERE motor_2rate IS NULL) AS null_n,
  min(left(race_id, 10)) FILTER (WHERE motor_2rate IS NULL) AS first_null_day
FROM race_entries WHERE race_id >= '2026-03-01' AND race_id < '2026-06-01'
GROUP BY 1 ORDER BY 1;

-- a4. 決まり手の文字（kb と本体で同じ字か）
SELECT era, technique, count(*) FROM race_facts WHERE technique IS NOT NULL GROUP BY 1, 2 ORDER BY 1, 3 DESC;
