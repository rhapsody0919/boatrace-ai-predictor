# ST・逃げの基準を facts から数える（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を審査に通したうえで、人がマイグレーションの PR に写し、オーナーが db-apply で当てる。関数を2本足すだけで依存が無いので、単独で当ててよい（J の残りを待たない。下の「適用と戻し」）。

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
| race_results.actual_course_N | run_facts.course | **あり**。course は race_start_timings.entry_course を先に使い、無ければ actual_course_N。entry_course が 1〜6 の外なら actual_course へ戻らず NULL（raceFactsMain.js:189・195 の inCourse）。差の出所は下の照合で分けて数える |
| （094 の ST は race_results の行が要る） | 要らない | **あり**。race_results の行が無く ST と entry_course がある艇は、facts 側にだけ入る |
| （逃げは race_results だけで決まる） | run_facts と内部結合 | **あり**。1着・2着・1号艇の艇の run_facts（＝race_entries）が無いと、facts 側で進入が NULL かレースごと消える |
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
  WHERE r.race_id >= '2025-12-03'  -- PK の範囲で読む（era='main' と同じ集合: 212 の CHECK）
    AND r.era = 'main'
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
  WHERE f.race_id >= '2025-12-03' AND r.race_id >= '2025-12-03'  -- PK の範囲で読む
    AND f.era = 'main' AND f.has_result AND f.finish_order[2] IS NOT NULL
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
   - race_results の行が無く ST と entry_course がある艇、entry_course が範囲外の艇、1着の艇の race_entries が無いレース（差が出る向きを固定する）
3. 2組の関数の出す行が、全部同じことを確かめる。entry_course と actual_course が食い違う艇は、差が出ることを別のケースで示す（差の向きを固定する）。

## 本番で確かめること
### 適用の前（窓口が読み取りの MCP claude_ro で回す。1文ずつ）
新旧の関数は service_role だけが呼べるので、claude_ro からは呼べない（system-architect 2026-12-01）。そこで、関数に入る行（入力）を新旧で突き合わせる。出す値の差は、入力の差から全部決まる。facts の遅れで偽の差が出ないよう、夜の facts の回が終わった後（JST 05:00 以降）に回し、昨日までに絞る。claude_ro の上限は30秒。

```sql
-- 1) ST の入力の突き合わせ（艇ごと）
WITH lim AS (SELECT ((now() AT TIME ZONE 'Asia/Tokyo')::date - 1) AS d),
old AS (
  SELECT t.race_id, t.boat_number, t.is_flying, t.start_timing::numeric AS st, e.grade,
    CASE t.boat_number WHEN 1 THEN r.actual_course_1 WHEN 2 THEN r.actual_course_2 WHEN 3 THEN r.actual_course_3
      WHEN 4 THEN r.actual_course_4 WHEN 5 THEN r.actual_course_5 WHEN 6 THEN r.actual_course_6 END AS course
  FROM race_start_timings t
  JOIN race_results r ON r.race_id = t.race_id
  JOIN race_entries e ON e.race_id = t.race_id AND e.boat_number = t.boat_number
  JOIN races ra ON ra.race_id = t.race_id, lim
  WHERE t.start_timing IS NOT NULL AND e.grade IS NOT NULL AND ra.race_date <= lim.d
),
o AS (SELECT * FROM old WHERE course BETWEEN 1 AND 6),
n AS (
  SELECT f.race_id, f.boat_number, f.is_flying, f.start_timing::numeric AS st, f.racer_class AS grade, f.course
  FROM run_facts f, lim
  WHERE f.race_id >= '2025-12-03' AND f.era = 'main' AND f.race_date <= lim.d
    AND f.start_timing IS NOT NULL AND f.course BETWEEN 1 AND 6 AND f.racer_class IS NOT NULL
)
SELECT
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND n.race_id IS NOT NULL
    AND (o.st, o.course, o.grade, o.is_flying) IS NOT DISTINCT FROM (n.st, n.course, n.grade, n.is_flying)) AS same,
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND n.race_id IS NOT NULL AND o.course IS DISTINCT FROM n.course) AS course_diff,
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND n.race_id IS NOT NULL
    AND (o.st, o.grade, o.is_flying) IS DISTINCT FROM (n.st, n.grade, n.is_flying)) AS other_diff,
  COUNT(*) FILTER (WHERE n.race_id IS NULL) AS only_old,
  COUNT(*) FILTER (WHERE n.race_id IS NULL AND o.race_id < '2025-12-03') AS only_old_before_main,
  COUNT(*) FILTER (WHERE o.race_id IS NULL) AS only_new,
  COUNT(*) FILTER (WHERE o.race_id IS NULL AND NOT EXISTS (SELECT 1 FROM race_results x WHERE x.race_id = n.race_id)) AS only_new_no_result,
  COUNT(*) FILTER (WHERE o.race_id IS NULL AND EXISTS (SELECT 1 FROM old x WHERE x.race_id = n.race_id AND x.boat_number = n.boat_number AND x.course IS NULL)) AS only_new_actual_null
FROM o FULL JOIN n ON n.race_id = o.race_id AND n.boat_number = o.boat_number;

-- 2) 逃げの入力の突き合わせ（レースごと）
WITH lim AS (SELECT ((now() AT TIME ZONE 'Asia/Tokyo')::date - 1) AS d),
o AS (
  SELECT r.race_id, ra.venue_code, r.winning_technique AS technique,
    CASE r.rank1 WHEN 1 THEN r.actual_course_1 WHEN 2 THEN r.actual_course_2 WHEN 3 THEN r.actual_course_3
      WHEN 4 THEN r.actual_course_4 WHEN 5 THEN r.actual_course_5 WHEN 6 THEN r.actual_course_6 END AS first_course,
    CASE r.rank2 WHEN 1 THEN r.actual_course_1 WHEN 2 THEN r.actual_course_2 WHEN 3 THEN r.actual_course_3
      WHEN 4 THEN r.actual_course_4 WHEN 5 THEN r.actual_course_5 WHEN 6 THEN r.actual_course_6 END AS second_course
  FROM race_results r JOIN races ra ON ra.race_id = r.race_id, lim
  WHERE r.rank1 IS NOT NULL AND r.rank2 IS NOT NULL AND r.actual_course_1 IS NOT NULL AND ra.race_date <= lim.d
),
n AS (
  SELECT f.race_id, f.venue_code, f.technique,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[1]) AS first_course,
    MAX(r.course) FILTER (WHERE r.boat_number = f.finish_order[2]) AS second_course,
    MAX(r.course) FILTER (WHERE r.boat_number = 1) AS course_of_boat1
  FROM race_facts f JOIN run_facts r ON r.race_id = f.race_id, lim
  WHERE f.race_id >= '2025-12-03' AND r.race_id >= '2025-12-03' AND f.era = 'main' AND f.race_date <= lim.d
    AND f.has_result AND f.finish_order[2] IS NOT NULL
  GROUP BY f.race_id, f.venue_code, f.technique, f.finish_order
),
nn AS (SELECT * FROM n WHERE course_of_boat1 IS NOT NULL)
SELECT
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND nn.race_id IS NOT NULL
    AND (o.venue_code, o.technique, o.first_course, o.second_course)
      IS NOT DISTINCT FROM (nn.venue_code, nn.technique, nn.first_course, nn.second_course)) AS same,
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND nn.race_id IS NOT NULL
    AND (o.first_course, o.second_course) IS DISTINCT FROM (nn.first_course, nn.second_course)) AS course_diff,
  COUNT(*) FILTER (WHERE o.race_id IS NOT NULL AND nn.race_id IS NOT NULL
    AND (o.venue_code, o.technique) IS DISTINCT FROM (nn.venue_code, nn.technique)) AS other_diff,
  COUNT(*) FILTER (WHERE nn.race_id IS NULL) AS only_old,
  COUNT(*) FILTER (WHERE nn.race_id IS NULL AND o.race_id < '2025-12-03') AS only_old_before_main,
  COUNT(*) FILTER (WHERE nn.race_id IS NULL AND NOT EXISTS (SELECT 1 FROM n x WHERE x.race_id = o.race_id)) AS only_old_no_facts,
  COUNT(*) FILTER (WHERE o.race_id IS NULL) AS only_new
FROM o FULL JOIN nn ON nn.race_id = o.race_id;
```

期待と、外れたときの扱い:
- 1)・2) とも、same 以外が全部0なら、出す値は一致する。
- 差の出所:
  - course_diff は進入の出所の違い（entry_course を先に使う）。
  - only_new_no_result は race_results の行が無い艇。
  - only_new_actual_null は actual_course が NULL で entry_course がある艇。
  - only_old_before_main は本体の表の 2025-12-03 より前の行。
  - only_old_no_facts は facts の欠け（埋めの途中、または出走表が無い）。
- course_diff などが0でなければ、取りまとめに返して「値が変わる族」として扱いを決める。どちらを正とするかは統計の判断で、data-scientist の持ち場。
- 両方の文に `EXPLAIN (ANALYZE, BUFFERS)` を付けて回し、時間を記録する。関数の本体は 1) の n・2) の n と同じ読みなので、書き手の上限（PostgREST の8秒）より十分短いことを、この数字で確かめる。長ければ適用しない。

### 適用の後（オーナーが SQL Editor で、1回に1文ずつ）
SQL Editor は最後の文の結果しか出さないので、4文に分けて渡す。各文は差の行を出し、0行なら一致。

```sql
SELECT * FROM compute_st_course_baseline() EXCEPT SELECT * FROM compute_st_course_baseline_facts();
```
```sql
SELECT * FROM compute_st_course_baseline_facts() EXCEPT SELECT * FROM compute_st_course_baseline();
```
```sql
SELECT * FROM compute_nige_second_by_course() EXCEPT SELECT * FROM compute_nige_second_by_course_facts();
```
```sql
SELECT * FROM compute_nige_second_by_course_facts() EXCEPT SELECT * FROM compute_nige_second_by_course();
```
window_end は今日の行まで含むので、facts の30分の回との時差で差が出うる。差が window_* と runs の小さな差だけなら、夜の facts の回の後に回し直す。

## 書き手の切り替え（適用と照合の後の別の PR、DB の変更なし）
- `update-course-baseline-stats.js` の `callAggregate("compute_st_course_baseline")` を `_facts` に替える（逃げも同じ）。
- 呼ぶ前に、main の窓の facts の埋まりを確かめる。`scripts/lib/factsWindowGuard.js` の `checkFactsCoverWindow` と `checkRunFactsCoverWindow` を、`2025-12-03` から呼ぶ。`checkRunFactsCoverWindow` は今の master に無く、展示1位の PR（枝 claude/f-exhibition-top-facts）で足す。切り替えの PR は、その PR のマージを前提にする。
- verify は書き手の側で、「呼ぶ関数の名」と「埋まりの確かめが先」を見る。
- 書き手は GitHub Actions（aggregate-course-baseline-stats.yml、JST 00:50）が、その時の master で回す。Vercel の配備の重なりは当たらない。守る順は「適用を確かめてから、書き手の PR をマージする」だけ。逆だと、00:50 の回で RPC が落ちる（throw して書かないので、値は前日のまま残る）。
- 同じ PR で、st_course_baseline.course の注釈（094:58「actual_course_N 由来」）に当たる記述と ADR-0068 に、出所が entry_course 優先に変わることを1行足す。

## 適用と戻し（オーナーの db-apply）
- 適用:
  - 上の SQL の塊を、そのまま1つのマイグレーションにする。関数を2本足すだけで、表・行・既存の関数は変えない。
  - 依存は無いので単独で当ててよい（J の残りの M3・M4 は別の検証を待っているので、まとめると F が止まる）。
  - 当てる前に、上の「適用の前」の照合と時間の記録を済ませる。
- 適用の確かめ（読み取り、1文ずつ）:
  - `SELECT proname, proconfig FROM pg_proc WHERE proname IN ('compute_st_course_baseline_facts','compute_nige_second_by_course_facts');` が2行で、proconfig に search_path がある
  - `SELECT has_function_privilege('anon', 'public.compute_st_course_baseline_facts()', 'EXECUTE'), has_function_privilege('service_role', 'public.compute_st_course_baseline_facts()', 'EXECUTE');` が false・true（逃げも同じ）
  - `SELECT rolbypassrls FROM pg_roles WHERE rolname = 'service_role';` が true（Supabase の既定。この repo では未確認。偽なら facts の RLS で0行になり、書き手は止まる）
- 戻し: 書き手を替える前なら、次の2行だけで済む（画面にも書き手にも影響なし）。

```sql
DROP FUNCTION IF EXISTS public.compute_st_course_baseline_facts();
DROP FUNCTION IF EXISTS public.compute_nige_second_by_course_facts();
```

- 書き手を替えた後に戻すときは、先に書き手を古い関数へ戻す PR をマージしてから落とす。

## 審査の記録（system-architect 2026-12-01）
直して進める（P0 なし）。式・窓関数・NULL の扱い・添字・権限は 094 と合っている。直した物:
- P1 照合が回らない（service_role だけの関数を claude_ro から呼べない。SQL Editor は最後の文しか出さない）→ 入力の突き合わせを1文ずつ、適用の後は4文に分けた
- P1 差の出所の数えの抜け → 表に2行、照合に列を足した
- P1 era の索引が無く全件を読む → `race_id >= '2025-12-03'` で PK の範囲に絞った
- P2 配備の前提（Actions で動く）・J とまとめる必要なし・適用の確かめの不足 → 直した
- P3 同じレースで course が重なると inner_min が決まらない（旧版も同じ）。照合で差が出たときの候補

## 未検証
- 本番の値の一致。上の照合 SQL を、適用の後に回すまで分からない。
- run_facts.racer_class と race_entries.grade の値の集合（A1・A2・B1・B2 の4つ）が同じこと。写す関数は同じ値を入れるが、本番の行では確かめていない。
- 実行時間。
- main の過去分が埋まり切っているか（窓口の 11/30 の見込みは 12/1 朝）。
