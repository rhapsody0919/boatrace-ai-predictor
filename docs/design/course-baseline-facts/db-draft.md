# ST・逃げの基準を facts から数える（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を審査に通したうえで、人がマイグレーションの PR に写し、オーナーが db-apply で当てる。レーン J の DB の変更（docs/design/data-gaps/db-draft.md）と同じ回にまとめて当てられる形にしてある（下の「適用と戻し」）。

## 目的
レーン F（前集計の元を facts に替える、docs/design/past-data-backfill/plan.md §7、ADR-0113）の B 組のうち、DB の変更が要る2本。

| 部品 | 画面 | 前集計の表 | 作る関数（今） |
|---|---|---|---|
| R-34・R-35 | 出走表の ST 考察（コース×級の基準） | st_course_baseline（24行） | compute_st_course_baseline()（094） |
| R-38 | 枠情報の逃げシミュレーション（会場×2着コース） | nige_second_by_course | compute_nige_second_by_course()（094） |

画面は前集計の表を SELECT するだけで、変えない。書き手 `scripts/daily/update-course-baseline-stats.js` が service_role で関数を呼ぶ。今の関数は SQL の中で古い表（race_start_timings・race_results・race_entries・races）を JOIN している。このため、元を facts に替えるには関数を足す必要がある（＝マイグレーション）。

B 組の他の部品は、DB の変更が要らない（G2 の棚卸し 2026-12-01、共有メモ g2-racer/lane-f/b-inventory-2026-12-01.md）。

## 方針
- **関数を差し替えず、別名で足す**:
  - 足す関数は `compute_st_course_baseline_facts()`・`compute_nige_second_by_course_facts()`。返す列は今の関数と同じにする。
  - 古い版の書き手（最大約12時間動く、AGENTS.md 配備）は、古い関数を呼び続けられる。
  - 書き手の切り替えは、適用の後の別の PR で行う。
  - 古い関数は、新しい版の値を何日か照らしてから、別の回に落とす。
- **期間は今と同じ**:
  - 今の関数には窓が無く、本体の表の全期間（2025-12-03〜）を数える。
  - facts は kb（〜2025-12-02）も持つので、`era = 'main'` に絞って同じ期間にする。
  - kb を入れるかどうかは値が大きく変わる判断なので、この案では入れない。
- **数え方は今と同じ式**: 窓関数・しきい値・ビン・丸め・NULL の扱いを写す。変えるのは元の列だけ（下の表）。

| 今の元 | facts の列 | 差が出うる所 |
|---|---|---|
| race_start_timings.start_timing・is_flying | run_facts.start_timing・is_flying | なし（raceFactsMain.js の runRowOf が写す） |
| race_results.actual_course_N | run_facts.course | **あり**。course は race_start_timings.entry_course を先に使い、無ければ actual_course_N（raceFactsMain.js:189）。両方あって食い違う艇があれば値が変わる。本番の照合 SQL の `course_mismatch` で数える |
| race_entries.grade（NULL は外す） | run_facts.racer_class（同じ値を写す、runRowOf） | なし |
| races.race_date・venue_code | run_facts.race_date・race_facts.venue_code | なし |
| race_results.rank1・rank2・winning_technique | race_facts.finish_order[1]・[2]・technique | なし（resultColumns が rank1〜6 をそのまま写す） |
| race_results の行が無いレース | race_facts.has_result = false | 今の逃げは rank1 IS NOT NULL で外し、facts は has_result で外す（同じ） |

不成立・中止は、今の関数も外していない。値を変えないため、この案でも外さない（外すべきかは別の判断）。

## SQL（そのまま流せる形。人がマイグレーションの PR に写す）

```sql
-- ST考察のベースライン（コース×級の24セル）を run_facts から数える。式は 094 の compute_st_course_baseline と同じ
CREATE OR REPLACE FUNCTION public.compute_st_course_baseline_facts()
RETURNS TABLE (
  course SMALLINT, grade TEXT, window_start DATE, window_end DATE, window_days SMALLINT,
  runs INTEGER, avg_st NUMERIC, stable_rate NUMERIC, late_rate NUMERIC,
  breakout_count INTEGER, breakout_rate NUMERIC, st_histogram JSONB
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH j AS (
  SELECT
    r.race_id, r.boat_number, r.is_flying, r.start_timing::numeric AS st, r.course, r.racer_class AS grade, r.race_date,
    MIN(r.start_timing::numeric) FILTER (WHERE NOT r.is_flying) OVER (PARTITION BY r.race_id) AS best,
    MIN(r.start_timing::numeric) FILTER (WHERE NOT r.is_flying) OVER (
      PARTITION BY r.race_id ORDER BY r.course
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ) AS inner_min
  FROM public.run_facts r
  WHERE r.era = 'main'
    AND r.start_timing IS NOT NULL
    AND r.course BETWEEN 1 AND 6
    AND r.racer_class IS NOT NULL
),
win AS (SELECT MIN(race_date) AS ws, MAX(race_date) AS we FROM j)
SELECT
  j.course::SMALLINT,
  j.grade::TEXT,
  w.ws,
  w.we,
  (w.we - w.ws + 1)::SMALLINT,
  COUNT(*)::INTEGER,
  ROUND(AVG(j.st), 3),
  ROUND(AVG(CASE WHEN j.st - j.best <= 0.05 THEN 1 ELSE 0 END) * 100, 2),
  ROUND(AVG(CASE WHEN j.st - j.best >= 0.10 THEN 1 ELSE 0 END) * 100, 2),
  CASE WHEN j.course = 1 THEN NULL
       ELSE COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL AND j.st <= j.inner_min - 0.07)::INTEGER
  END,
  CASE WHEN j.course = 1 THEN NULL
       WHEN COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL) = 0 THEN NULL
       ELSE ROUND(
         COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL AND j.st <= j.inner_min - 0.07)::numeric
         / COUNT(*) FILTER (WHERE j.inner_min IS NOT NULL) * 100, 2)
  END,
  jsonb_build_object(
    '0.00', COUNT(*) FILTER (WHERE j.st < 0.05),
    '0.05', COUNT(*) FILTER (WHERE j.st >= 0.05 AND j.st < 0.10),
    '0.10', COUNT(*) FILTER (WHERE j.st >= 0.10 AND j.st < 0.15),
    '0.15', COUNT(*) FILTER (WHERE j.st >= 0.15 AND j.st < 0.20),
    '0.20', COUNT(*) FILTER (WHERE j.st >= 0.20 AND j.st < 0.25),
    '0.25', COUNT(*) FILTER (WHERE j.st >= 0.25 AND j.st < 0.30),
    '0.30+', COUNT(*) FILTER (WHERE j.st >= 0.30)
  )
FROM j CROSS JOIN win w
WHERE NOT j.is_flying
GROUP BY j.course, j.grade, w.ws, w.we
ORDER BY j.course, j.grade;
$$;

REVOKE ALL ON FUNCTION public.compute_st_course_baseline_facts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_st_course_baseline_facts() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_st_course_baseline_facts() TO service_role;

-- 逃げシミュレーション（会場×2着コース）を race_facts・run_facts から数える。式は 094 の compute_nige_second_by_course と同じ
CREATE OR REPLACE FUNCTION public.compute_nige_second_by_course_facts()
RETURNS TABLE (
  venue_code SMALLINT, second_course SMALLINT, window_start DATE, window_end DATE, window_days SMALLINT,
  total_races INTEGER, nige_races INTEGER, second_count INTEGER, second_rate NUMERIC, exacta_rate NUMERIC
)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
WITH base AS MATERIALIZED (
  -- 分母は「1着・2着があり、1号艇の進入が取れたレース」（094 と同じ。actual_course_1 IS NOT NULL の代わりに1号艇の course）
  SELECT f.venue_code, f.race_date, f.technique,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[1]) AS first_course,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[2]) AS second_course,
    MAX(r.course) FILTER (WHERE r.boat_number = 1) AS course_of_boat1
  FROM public.race_facts f
  JOIN public.run_facts r ON r.race_id = f.race_id
  WHERE f.era = 'main' AND f.has_result AND f.finish_order[2] IS NOT NULL
  GROUP BY f.race_id, f.venue_code, f.race_date, f.technique, f.finish_order
),
flagged AS MATERIALIZED (
  SELECT b.venue_code, b.race_date,
    (b.technique = '逃げ' AND b.first_course = 1) AS is_nige,
    b.second_course
  FROM base b
  WHERE b.course_of_boat1 IS NOT NULL
),
win AS (SELECT MIN(race_date) AS ws, MAX(race_date) AS we FROM flagged),
venue_tot AS (
  SELECT venue_code,
    COUNT(*)::INTEGER AS total_races,
    COUNT(*) FILTER (WHERE is_nige)::INTEGER AS nige_races
  FROM flagged GROUP BY venue_code
)
SELECT
  f.venue_code::SMALLINT,
  f.second_course::SMALLINT,
  w.ws,
  w.we,
  (w.we - w.ws + 1)::SMALLINT,
  v.total_races,
  v.nige_races,
  COUNT(*)::INTEGER,
  ROUND(COUNT(*)::numeric / v.nige_races * 100, 2),
  ROUND(COUNT(*)::numeric / v.total_races * 100, 2)
FROM flagged f
JOIN venue_tot v ON v.venue_code = f.venue_code
CROSS JOIN win w
WHERE f.is_nige AND f.second_course BETWEEN 2 AND 6
GROUP BY f.venue_code, f.second_course, w.ws, w.we, v.total_races, v.nige_races
ORDER BY f.venue_code, f.second_course;
$$;

REVOKE ALL ON FUNCTION public.compute_nige_second_by_course_facts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_nige_second_by_course_facts() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_nige_second_by_course_facts() TO service_role;
```

- SECURITY INVOKER（既定）のまま。service_role で呼ぶので、facts の RLS（1トランザクションに1選手、213）には当たらない。anon・authenticated からは呼べない（今の関数と同じ）。
- 今の関数と違い、`SET search_path` を付ける。187 が今の関数に後から足した物と同じ扱い。

## 試験（マイグレーションの PR で足す verify の案）
`scripts/maintenance/verify-course-baseline-facts.js`（PGlite を使い、DB の鍵は要らない）:
1. 094 の今の関数と、上の2本を PGlite に流す。
2. 同じ場面を、古い表の行と、facts の書き手（`buildMainRaceFact`・`buildMainRunFacts`）で作った行の両方で入れる。場面は次のとおり。
   - F の艇・ST の無い艇・同じ ST の艇・級の無い艇
   - 2着の無いレース・1号艇の進入が無いレース・不成立
   - 逃げでない1着・1着が2コース以降の逃げ
   - kb の行（era='kb' は数えない）
3. 2組の関数の出す行が、全部同じことを確かめる。entry_course と actual_course が食い違う艇は、差が出ることを別のケースで示す（差の向きを固定する）。

## 本番で確かめること（適用の後、書き手を替える前。読み取りだけ。窓口が Dashboard で回す）
```sql
-- 1) 今の関数と facts 版の出す行の差（0行なら一致）
(SELECT 'st_only_old' AS k, * FROM compute_st_course_baseline() EXCEPT SELECT 'st_only_old', * FROM compute_st_course_baseline_facts())
UNION ALL
(SELECT 'st_only_facts', * FROM compute_st_course_baseline_facts() EXCEPT SELECT 'st_only_facts', * FROM compute_st_course_baseline());

(SELECT 'nige_only_old' AS k, * FROM compute_nige_second_by_course() EXCEPT SELECT 'nige_only_old', * FROM compute_nige_second_by_course_facts())
UNION ALL
(SELECT 'nige_only_facts', * FROM compute_nige_second_by_course_facts() EXCEPT SELECT 'nige_only_facts', * FROM compute_nige_second_by_course());

-- 2) 差の元の候補: 進入の食い違い（run_facts.course は entry_course を先に使う）と、facts の欠け
SELECT
  (SELECT COUNT(*) FROM race_start_timings t JOIN race_results r ON r.race_id = t.race_id
     WHERE t.entry_course IS NOT NULL
       AND t.entry_course IS DISTINCT FROM (CASE t.boat_number
         WHEN 1 THEN r.actual_course_1 WHEN 2 THEN r.actual_course_2 WHEN 3 THEN r.actual_course_3
         WHEN 4 THEN r.actual_course_4 WHEN 5 THEN r.actual_course_5 WHEN 6 THEN r.actual_course_6 END)
       AND (CASE t.boat_number
         WHEN 1 THEN r.actual_course_1 WHEN 2 THEN r.actual_course_2 WHEN 3 THEN r.actual_course_3
         WHEN 4 THEN r.actual_course_4 WHEN 5 THEN r.actual_course_5 WHEN 6 THEN r.actual_course_6 END) IS NOT NULL) AS course_mismatch,
  (SELECT COUNT(*) FROM races WHERE race_date >= DATE '2025-12-03') AS races_main,
  (SELECT COUNT(*) FROM race_facts WHERE era = 'main') AS race_facts_main,
  (SELECT COUNT(*) FROM race_entries e JOIN races ra ON ra.race_id = e.race_id WHERE ra.race_date >= DATE '2025-12-03') AS entries_main,
  (SELECT COUNT(*) FROM run_facts WHERE era = 'main') AS run_facts_main;
```

期待と、外れたときの扱い:
- 1) が0行なら一致。0行でなければ 2) を見る。
- course_mismatch が0でなければ、差は進入の出所の違いから来ている。facts の方が公式の進入に近いはずだが、未検証。取りまとめに返して、「値が変わる族」として扱いを決める。
- race_facts_main・run_facts_main が races_main・entries_main より少なければ、main の過去分の埋めが終わっていない。終わってから照らし直す。

時間:
- 今の関数と同じ規模（main の全期間）。run_facts は約56万行の目安（書き手の注釈から、未検証）。
- 今の関数は書き手から時間内に返っているので、同じ程度の見込み（未検証）。
- 重ければ、1) を会場で絞って分ける。

## 書き手の切り替え（適用と照合の後の別の PR、DB の変更なし）
- `update-course-baseline-stats.js` の `callAggregate("compute_st_course_baseline")` を `_facts` に替える（逃げも同じ）。
- 呼ぶ前に、main の窓の facts の埋まりを確かめる。`scripts/lib/factsWindowGuard.js` の `checkFactsCoverWindow`・`checkRunFactsCoverWindow` を、`2025-12-03` から呼ぶ。後者は展示1位の PR で足す。
- verify は書き手の側で、「呼ぶ関数の名」と「埋まりの確かめが先」を見る。

## 適用と戻し（オーナーの db-apply。J と同じ回に当ててよい）
- 適用:
  - 上の SQL の塊を、そのまま1つのマイグレーションにする。関数を2本足すだけで、表・行・既存の関数は変えない。
  - J のマイグレーションと番号を並べて、同じ回に当てられる。依存は無いので、順は問わない（facts の表は 212・213 で既にある）。
- 適用の確かめ（読み取り）: `SELECT proname FROM pg_proc WHERE proname IN ('compute_st_course_baseline_facts','compute_nige_second_by_course_facts');` が2行。
- 戻し: 書き手を替える前なら、次の2行だけで済む（画面にも書き手にも影響なし）。

```sql
DROP FUNCTION IF EXISTS public.compute_st_course_baseline_facts();
DROP FUNCTION IF EXISTS public.compute_nige_second_by_course_facts();
```

- 書き手を替えた後に戻すときは、先に書き手を古い関数へ戻す PR をマージしてから落とす。

## 未検証
- 本番の値の一致。上の照合 SQL を、適用の後に回すまで分からない。
- run_facts.racer_class と race_entries.grade の値の集合（A1・A2・B1・B2 の4つ）が同じこと。写す関数は同じ値を入れるが、本番の行では確かめていない。
- 実行時間。
- main の過去分が埋まり切っているか（窓口の 11/30 の見込みは 12/1 朝）。
