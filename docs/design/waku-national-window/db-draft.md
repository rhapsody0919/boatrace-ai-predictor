> 未審査の案。適用の根拠にしない。

# 枠別のコース別成績の全国の行（2連・3連）と枠なり進入率の比べる相手 — DB の案

- 対象の画面: レース詳細の枠別情報タブ
  - (a) コース別成績の表の「全選手」の行。今は1着率だけで、2連・3連には出ない（`src/components/race/RaceWakuInfoTabGrid.jsx` の `GridNationalRow`）
  - (b) 今日の想定コースの「この選手の枠なり進入率は N％（直近 n 走）」。今は比べる相手が無い（`RaceWakuInfoTabToday.jsx`）
- 依頼: 部品化の M2（比べる相手・期間）。比べる相手の期間を「公式の直近3期」と「選手の行と同じ当社データの窓」のどちらにするかは、オーナーの判断待ち（2026-12-11）。どちらに決まっても同じ RPC で出せるよう、期間の取り方を引数（mode）で選ぶ
- 元の RPC: `get_course_win_rate_baseline`（docs/db-migration/199）。これは変えない。今の1着率の行と6艇の表の「差」が使う。古い版が最大約12時間動くので、形を変えずに新しい物を足す
- 審査: system-architect 2026-12-11。一回目「直せば推す」（P1: 都度集計は ADR-0068 の却下1）→ 日ごとの数の表に作り直した。二回目「直せば推す」（P0・P1 なし、P2 4つ）→ この版で直した。指摘ごとの直しは §9。審査は PGlite で §3〜§5 の SQL を当てた。この版の直し（§4 の書き手の CTE・COALESCE）は手元の PGlite で当てた（§12）

## 1. 今の食い違い

| 行 | 選手の値の期間 | 全国の値の期間 |
|---|---|---|
| コース別成績の選手の行 | 当社データ。全期間＝[今日−730日, レースの前]。実際は 2025-12-02 以降。直近3ヶ月・直近1ヶ月・当地・一般戦・SG/G1 の行もある | 公式の直近3期（racer_period_stats、約1年半）。1着率だけ |
| 枠なり進入率 | 当社データの全走（同じ730日の窓） | 無い |

AGENTS「同じ画面の件数と割合の母数・期間・条件をそろえる」に、今の1着率の全国の行も合っていない。札が「全選手（直近3期）」と期間を名乗るので、誤読は無い。

## 2. 形（ADR-0068・ADR-0111 に寄せる）

```
毎晩の Vercel Cron（ADR-0066 の共通ラッパ）
   └ compute_course_daily_counts(p_from, p_to)  … service_role だけ。日×会場×コース／枠番の数を数えて upsert
        ↓
表 course_daily_counts（日×会場×コース）・waku_nari_daily_counts（日×会場×枠番）
        ↓ 読むだけ（足し算）
get_course_rate_baseline(p_mode, p_race_date)        … anon。全国のコース別 1着・2連・3連
get_waku_nari_baseline(p_race_date, p_venue_code)    … anon。枠番ごと＋全体の枠なり率
```

- 日ごとの数で持つので、窓はレースの日で切れる。基準にそのレースより後の結果は入らない（ADR-0111 決定3 の漏れが起きない）
- 窓はサーバーが決める: own_window＝[p_race_date − 730日, p_race_date)。p_from・p_to を匿名に渡させない（審査 P2-4）。199 の venue と同じ窓。データの始まりが 2025-12-02 なので、2027-12 までは選手の窓 [今日−730, レース) と同じ範囲になる（199:20-21）
- 公式の3期（official_terms）は racer_period_stats を読む。期ごとに約1,600行×3期で、199 の実測は 28.7ms なので、表は作らない

## 3. 表

```sql
CREATE TABLE public.course_daily_counts (
  race_date   DATE     NOT NULL,
  venue_code  SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  course      SMALLINT NOT NULL CHECK (course BETWEEN 1 AND 6),
  entries     INTEGER  NOT NULL CHECK (entries >= 0),
  wins        INTEGER  NOT NULL CHECK (wins BETWEEN 0 AND entries),
  top2        INTEGER  NOT NULL CHECK (top2 BETWEEN wins AND entries),
  top3        INTEGER  NOT NULL CHECK (top3 BETWEEN top2 AND entries),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, venue_code, course)
);
CREATE TABLE public.waku_nari_daily_counts (
  race_date   DATE     NOT NULL,
  venue_code  SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  boat        SMALLINT NOT NULL CHECK (boat BETWEEN 1 AND 6),
  entries     INTEGER  NOT NULL CHECK (entries >= 0),
  same        INTEGER  NOT NULL CHECK (same BETWEEN 0 AND entries),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (race_date, venue_code, boat)
);
ALTER TABLE public.course_daily_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waku_nari_daily_counts ENABLE ROW LEVEL SECURITY;
CREATE POLICY course_daily_counts_read ON public.course_daily_counts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY waku_nari_daily_counts_read ON public.waku_nari_daily_counts FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.course_daily_counts, public.waku_nari_daily_counts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_daily_counts, public.waku_nari_daily_counts TO service_role;
COMMENT ON TABLE public.course_daily_counts IS '日×会場×実進入コースの走数・1着・2連・3連（当社データ、中止・不成立・着順なしを除く）。読み手は窓を日で切って足す。毎晩の cron が数え直す';
COMMENT ON TABLE public.waku_nari_daily_counts IS '日×会場×枠番の走数と、枠番どおりに入った走数（当社データ、除外は course_daily_counts と同じ）。毎晩の cron が数え直す';
```

- 大きさ: 1日 最大 24会場×6 = 144行。2表×730日で約21万行（上限の見込み。開催は1日10〜20会場なので実際は半分ほど、目安）
- 率は持たない。件数だけを持つ（ADR-0104 決定2）

## 4. 書き手（service_role だけ）

一時表は使わない（同じ取引で2回呼ぶと `already exists` で落ちる、審査2 P2-2）。消して入れ直さず、変わった行だけを書き、窓の中で消えたキーだけを消す（AGENTS「変わらない行は書かない」、審査2 P2-1）。

```sql
CREATE OR REPLACE FUNCTION public.compute_course_daily_counts(p_from DATE, p_to DATE)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_runs BIGINT;
  v_course_written INTEGER;
  v_course_deleted INTEGER;
  v_waku_written INTEGER;
  v_waku_deleted INTEGER;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to OR p_to - p_from > 62 THEN
    RAISE EXCEPTION 'compute_course_daily_counts: 期間が違う（from=%, to=%、1〜62日）', p_from, p_to;
  END IF;

  -- 走の並べ方は下の2つの CTE と同じ。画面の isUsableRaceResult（src/utils/raceResultUsable.js:8）と同じ除外:
  -- 不成立・rank1 なし。加えて中止・実進入コースなし（199 と同じ）
  SELECT count(*) INTO v_runs
  FROM public.races r
  JOIN public.race_results rr ON rr.race_id = r.race_id
  CROSS JOIN LATERAL (VALUES
    (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
    (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
  ) AS ac(boat, course)
  WHERE r.race_date >= p_from AND r.race_date < p_to
    AND r.cancellation_status IS DISTINCT FROM 'confirmed'
    AND rr.race_status IS DISTINCT FROM 'no_race'
    AND rr.rank1 IS NOT NULL
    AND ac.course BETWEEN 1 AND 6;

  WITH runs AS (
    SELECT r.race_date, r.venue_code, ac.boat, ac.course,
           (rr.rank1 = ac.boat) AS w,
           (ac.boat IN (rr.rank1, rr.rank2)) AS t2,
           (ac.boat IN (rr.rank1, rr.rank2, rr.rank3)) AS t3
    FROM public.races r
    JOIN public.race_results rr ON rr.race_id = r.race_id
    CROSS JOIN LATERAL (VALUES
      (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
      (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
    ) AS ac(boat, course)
    WHERE r.race_date >= p_from AND r.race_date < p_to
      AND r.cancellation_status IS DISTINCT FROM 'confirmed'
      AND rr.race_status IS DISTINCT FROM 'no_race'
      AND rr.rank1 IS NOT NULL
      AND ac.course BETWEEN 1 AND 6
  ),
  fresh AS (
    SELECT race_date, venue_code, course::SMALLINT AS course, COUNT(*)::INT AS entries,
           COUNT(*) FILTER (WHERE w)::INT AS wins, COUNT(*) FILTER (WHERE t2)::INT AS top2,
           COUNT(*) FILTER (WHERE t3)::INT AS top3
    FROM runs GROUP BY race_date, venue_code, course
  ),
  gone AS (
    DELETE FROM public.course_daily_counts d
    WHERE d.race_date >= p_from AND d.race_date < p_to
      AND NOT EXISTS (SELECT 1 FROM fresh f
                      WHERE f.race_date = d.race_date AND f.venue_code = d.venue_code AND f.course = d.course)
    RETURNING 1
  ),
  up AS (
    INSERT INTO public.course_daily_counts AS t (race_date, venue_code, course, entries, wins, top2, top3)
    SELECT race_date, venue_code, course, entries, wins, top2, top3 FROM fresh
    ON CONFLICT (race_date, venue_code, course) DO UPDATE
      SET entries = EXCLUDED.entries, wins = EXCLUDED.wins, top2 = EXCLUDED.top2, top3 = EXCLUDED.top3,
          updated_at = now()
      WHERE (t.entries, t.wins, t.top2, t.top3)
            IS DISTINCT FROM (EXCLUDED.entries, EXCLUDED.wins, EXCLUDED.top2, EXCLUDED.top3)
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM up), (SELECT count(*) FROM gone) INTO v_course_written, v_course_deleted;

  WITH runs AS (
    SELECT r.race_date, r.venue_code, ac.boat, ac.course
    FROM public.races r
    JOIN public.race_results rr ON rr.race_id = r.race_id
    CROSS JOIN LATERAL (VALUES
      (1, rr.actual_course_1), (2, rr.actual_course_2), (3, rr.actual_course_3),
      (4, rr.actual_course_4), (5, rr.actual_course_5), (6, rr.actual_course_6)
    ) AS ac(boat, course)
    WHERE r.race_date >= p_from AND r.race_date < p_to
      AND r.cancellation_status IS DISTINCT FROM 'confirmed'
      AND rr.race_status IS DISTINCT FROM 'no_race'
      AND rr.rank1 IS NOT NULL
      AND ac.course BETWEEN 1 AND 6
  ),
  fresh AS (
    SELECT race_date, venue_code, boat::SMALLINT AS boat, COUNT(*)::INT AS entries,
           COUNT(*) FILTER (WHERE course = boat)::INT AS same
    FROM runs GROUP BY race_date, venue_code, boat
  ),
  gone AS (
    DELETE FROM public.waku_nari_daily_counts d
    WHERE d.race_date >= p_from AND d.race_date < p_to
      AND NOT EXISTS (SELECT 1 FROM fresh f
                      WHERE f.race_date = d.race_date AND f.venue_code = d.venue_code AND f.boat = d.boat)
    RETURNING 1
  ),
  up AS (
    INSERT INTO public.waku_nari_daily_counts AS t (race_date, venue_code, boat, entries, same)
    SELECT race_date, venue_code, boat, entries, same FROM fresh
    ON CONFLICT (race_date, venue_code, boat) DO UPDATE
      SET entries = EXCLUDED.entries, same = EXCLUDED.same, updated_at = now()
      WHERE (t.entries, t.same) IS DISTINCT FROM (EXCLUDED.entries, EXCLUDED.same)
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM up), (SELECT count(*) FROM gone) INTO v_waku_written, v_waku_deleted;

  -- runs: 数えた走の数。cron は「窓に着順の付いたレースがあるのに runs = 0」を失敗にする
  -- （AGENTS「0件の書き込みを成功にしない」、審査2 P2-4）。written・deleted は変わった行だけなので、2回目の実行では 0 が普通
  RETURN jsonb_build_object('runs', v_runs,
    'course', jsonb_build_object('written', v_course_written, 'deleted', v_course_deleted),
    'waku', jsonb_build_object('written', v_waku_written, 'deleted', v_waku_deleted));
END;
$$;
REVOKE ALL ON FUNCTION public.compute_course_daily_counts(DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_course_daily_counts(DATE, DATE) TO service_role;
```

- 1つのデータ変更の文の中で、DELETE と INSERT は同じ行に触れない（gone は fresh に無いキーだけ、up は fresh のキーだけ）
- 書き手を Node の upsertChangedRows に寄せる形は採らない。1か月分は最大 8,640行で、RETURNS TABLE は 1000行で黙って切れる（db-operations.md:135）
- cron: ADR-0066 の共通ラッパ。`scripts/lib/scrapeJobs/registry.js` に job の行を足し、mode を off → shadow → live の順に上げる（210 と同じ形）。cron は UTC で書き、窓の「今日」は JST の日付で決めると注釈に書く
- 数え直しの窓: 毎晩 [JST の今日−3日, JST の今日)。加えて週に1回 [今日−30日, 今日) を数え直す（3日より後の結果の訂正を拾う）。3日・30日は目安（根拠なし）。結果の訂正が何日後まで来るかは official-data-spec に確かめる
- 過去の分: `scripts/maintenance/backfill-course-daily-counts.js`（CLI）が、月ごとに同じ関数を呼ぶ。始まりの日は直書きせず、races の MIN(race_date) から決める（BOA-1719 で過去の分を取り込むと延びる）
- 重さ: 1か月分の全会場で、似た集計の compute_racer_boat_return_baseline の 416ms（ADR-0111:12）と同じ桁の見込み。走を3回並べる（runs の数と2つの CTE）ので、その数倍の見込み（未計測）。適用前に人の手で EXPLAIN ANALYZE を1か月分で測る

## 5. 読み手（anon）

```sql
CREATE OR REPLACE FUNCTION public.get_course_rate_baseline(p_mode TEXT, p_race_date DATE)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_from DATE;
  v_to DATE;
  v_terms JSONB := '[]'::jsonb;
  v_national JSONB;
BEGIN
  IF p_race_date IS NULL THEN
    RAISE EXCEPTION 'get_course_rate_baseline: p_race_date が null';
  END IF;
  IF p_mode = 'own_window' THEN
    -- 選手の行の窓（今日−730日、src/pure/racerHistoryWindow.js）と同じ長さ。レースの日は含まない（199 と同じ。選手の側は同じ日の前のレースを含む、差は1日分）
    v_from := p_race_date - 730;
    v_to := p_race_date;
    WITH sums AS (
      SELECT c.course,
             COALESCE(SUM(d.entries), 0)::BIGINT AS e, COALESCE(SUM(d.wins), 0)::BIGINT AS w,
             COALESCE(SUM(d.top2), 0)::BIGINT AS t2, COALESCE(SUM(d.top3), 0)::BIGINT AS t3
      FROM generate_series(1, 6) AS c(course)
      LEFT JOIN public.course_daily_counts d
        ON d.course = c.course AND d.race_date >= v_from AND d.race_date < v_to
      GROUP BY c.course
    )
    SELECT jsonb_object_agg(course::TEXT, jsonb_build_object(
      'entries', e, 'wins', w, 'top2', t2, 'top3', t3,
      'winRate',  CASE WHEN e > 0 THEN ROUND(w  * 100.0 / e, 4) END,
      'top2Rate', CASE WHEN e > 0 THEN ROUND(t2 * 100.0 / e, 4) END,
      'top3Rate', CASE WHEN e > 0 THEN ROUND(t3 * 100.0 / e, 4) END))
    INTO v_national FROM sums;
    -- from・to は数えた日の最初と最後（窓の端ではなく、実際にあった日。2025-12-02 より前は無い）
    SELECT MIN(race_date), MAX(race_date) INTO v_from, v_to
    FROM public.course_daily_counts WHERE race_date >= p_race_date - 730 AND race_date < p_race_date;
  ELSIF p_mode = 'official_terms' THEN
    -- 199 の national と同じ3期の取り方。Σp1・Σ(p1+p2)・Σ(p1+p2+p3) ÷ Σentries
    WITH terms AS (
      SELECT s.calc_from, s.calc_to FROM public.racer_period_stats s
      WHERE s.calc_to < p_race_date
      GROUP BY s.calc_from, s.calc_to ORDER BY s.calc_from DESC LIMIT 3
    ),
    picked AS (
      SELECT s.* FROM public.racer_period_stats s
      JOIN terms t ON t.calc_from = s.calc_from AND t.calc_to = s.calc_to
      WHERE s.starts > 0
    ),
    totals AS (
      -- 和の列ごとに COALESCE してから足す（p2 が全部 NULL だと 2連が 0 になり 1着より小さくなる、審査2 P2-3。199:88 と同じ形）
      SELECT
        COALESCE(SUM(c1_entries), 0) e1, COALESCE(SUM(c1_p1), 0) a1, COALESCE(SUM(c1_p2), 0) b1, COALESCE(SUM(c1_p3), 0) d1,
        COALESCE(SUM(c2_entries), 0) e2, COALESCE(SUM(c2_p1), 0) a2, COALESCE(SUM(c2_p2), 0) b2, COALESCE(SUM(c2_p3), 0) d2,
        COALESCE(SUM(c3_entries), 0) e3, COALESCE(SUM(c3_p1), 0) a3, COALESCE(SUM(c3_p2), 0) b3, COALESCE(SUM(c3_p3), 0) d3,
        COALESCE(SUM(c4_entries), 0) e4, COALESCE(SUM(c4_p1), 0) a4, COALESCE(SUM(c4_p2), 0) b4, COALESCE(SUM(c4_p3), 0) d4,
        COALESCE(SUM(c5_entries), 0) e5, COALESCE(SUM(c5_p1), 0) a5, COALESCE(SUM(c5_p2), 0) b5, COALESCE(SUM(c5_p3), 0) d5,
        COALESCE(SUM(c6_entries), 0) e6, COALESCE(SUM(c6_p1), 0) a6, COALESCE(SUM(c6_p2), 0) b6, COALESCE(SUM(c6_p3), 0) d6
      FROM picked
    ),
    per_course AS (
      SELECT v.course, v.e::BIGINT AS e, v.p1::BIGINT AS w,
             (v.p1 + v.p2)::BIGINT AS t2, (v.p1 + v.p2 + v.p3)::BIGINT AS t3
      FROM totals n
      CROSS JOIN LATERAL (VALUES
        (1, n.e1, n.a1, n.b1, n.d1), (2, n.e2, n.a2, n.b2, n.d2), (3, n.e3, n.a3, n.b3, n.d3),
        (4, n.e4, n.a4, n.b4, n.d4), (5, n.e5, n.a5, n.b5, n.d5), (6, n.e6, n.a6, n.b6, n.d6)
      ) AS v(course, e, p1, p2, p3)
    )
    SELECT jsonb_object_agg(course::TEXT, jsonb_build_object(
      'entries', e, 'wins', w, 'top2', t2, 'top3', t3,
      'winRate',  CASE WHEN e > 0 THEN ROUND(w  * 100.0 / e, 4) END,
      'top2Rate', CASE WHEN e > 0 THEN ROUND(t2 * 100.0 / e, 4) END,
      'top3Rate', CASE WHEN e > 0 THEN ROUND(t3 * 100.0 / e, 4) END))
    INTO v_national FROM per_course;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('calc_from', calc_from, 'calc_to', calc_to) ORDER BY calc_from), '[]'::jsonb),
           MIN(calc_from), MAX(calc_to)
    INTO v_terms, v_from, v_to
    FROM (SELECT s.calc_from, s.calc_to FROM public.racer_period_stats s
          WHERE s.calc_to < p_race_date GROUP BY s.calc_from, s.calc_to ORDER BY s.calc_from DESC LIMIT 3) t;
  ELSE
    RAISE EXCEPTION 'get_course_rate_baseline: p_mode が違う（%）。official_terms か own_window', p_mode;
  END IF;
  RETURN jsonb_build_object('mode', p_mode, 'from', v_from, 'to', v_to, 'terms', v_terms, 'national', v_national);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_waku_nari_baseline(p_race_date DATE, p_venue_code SMALLINT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_by_boat JSONB;
  v_all JSONB;
  v_from DATE;
  v_to DATE;
BEGIN
  IF p_race_date IS NULL THEN
    RAISE EXCEPTION 'get_waku_nari_baseline: p_race_date が null';
  END IF;
  IF p_venue_code IS NOT NULL AND (p_venue_code < 1 OR p_venue_code > 24) THEN
    RAISE EXCEPTION 'get_waku_nari_baseline: 会場が 1〜24 でない（%）', p_venue_code;
  END IF;
  WITH per_boat AS (
    SELECT b.boat,
           COALESCE(SUM(d.entries), 0)::BIGINT AS e,
           COALESCE(SUM(d.same), 0)::BIGINT AS s
    FROM generate_series(1, 6) AS b(boat)
    LEFT JOIN public.waku_nari_daily_counts d
      ON d.boat = b.boat
     AND d.race_date >= p_race_date - 730 AND d.race_date < p_race_date
     AND (p_venue_code IS NULL OR d.venue_code = p_venue_code)
    GROUP BY b.boat
  )
  SELECT
    jsonb_object_agg(boat::TEXT, jsonb_build_object('entries', e, 'same', s,
      'rate', CASE WHEN e > 0 THEN ROUND(s * 100.0 / e, 4) END)),
    jsonb_build_object('entries', SUM(e), 'same', SUM(s),
      'rate', CASE WHEN SUM(e) > 0 THEN ROUND(SUM(s) * 100.0 / SUM(e), 4) END)
  INTO v_by_boat, v_all
  FROM per_boat;
  SELECT MIN(race_date), MAX(race_date) INTO v_from, v_to
  FROM public.waku_nari_daily_counts
  WHERE race_date >= p_race_date - 730 AND race_date < p_race_date
    AND (p_venue_code IS NULL OR venue_code = p_venue_code);
  RETURN jsonb_build_object('from', v_from, 'to', v_to, 'venueCode', p_venue_code, 'byBoat', v_by_boat, 'all', v_all);
END;
$$;

REVOKE ALL ON FUNCTION public.get_course_rate_baseline(TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_course_rate_baseline(TEXT, DATE) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_waku_nari_baseline(DATE, SMALLINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_waku_nari_baseline(DATE, SMALLINT) TO anon, authenticated, service_role;
```

- 補助の関数は作らない（審査 P3-1。式は本文に書く）
- `all` を返すのは、選手の枠なり率（`computeWakuNariRate`、src/pure/courseGridStats.js）が全ての枠をまとめた1つの率だから（審査 P2-3）。全体の率と比べるか、その選手の枠の出方で重みを付けるかは data-scientist の判断（§8）
- 読む行: 全国は 730日×最大144行＝約10万行の足し算（索引は主キーの race_date が先頭）。都度集計（race_results の全部の Seq Scan と6艇分の展開）より軽い見込み（未計測）。適用前に人の手で EXPLAIN ANALYZE を測り、anon の 3秒（docs/knowledge/db-operations.md:54）に余裕があるかを見る。余裕が無ければ、national の日ごとの和（venue_code を持たない表）を別に持つ
- フロントは `withCache` を (mode, race_date) のキーで持つ。全国の値は会場・選手によらないので、同じ日の全レースで共有する

## 6. 権限のまとめ

| 物 | anon・authenticated | service_role |
|---|---|---|
| course_daily_counts・waku_nari_daily_counts | SELECT（RLS のポリシーで全行） | 読み書き |
| compute_course_daily_counts | なし | EXECUTE |
| get_course_rate_baseline・get_waku_nari_baseline | EXECUTE | EXECUTE |

- SECURITY INVOKER。読み手の RPC が読む racer_period_stats は、199 の適用時に anon の SELECT を確かめてある（199 の注釈、本番 2026-11-04）
- 同じ PR で `scripts/maintenance/check-anon-access.js` の `ANON_RPCS` に2つの読み手を足し、表を「読ませる表」の一覧に足す（審査 P2-5）
- 同じ PR で `scripts/maintenance/verify-rpc-output-keys.js` に2つの読み手の節を足す（ADR-0074）

## 7. 試験（手元の PGlite。本番に繋がない）

`scripts/maintenance/verify-course-daily-counts.js`（新規。199 の `verify-course-win-rate-baseline.js` と同じ形）:

1. 縮約の表（racer_period_stats・races・race_results、RLS 有効・anon に SELECT）を作り、マイグレーションを当てる。service_role には BYPASSRLS を付ける（本番と同じ。付けないと DELETE が黙って0行になる）
2. compute: 手書きの数レースで、日×会場×コースの entries・wins・top2・top3 と、日×会場×枠番の entries・same が数え直しと一致する
   - 除外: 中止・不成立・rank1 が null（実進入コースはある。審査 P2-1 を落とす例）・実進入コースなし
   - rank3 が null の時、3連を誤って数えない
3. compute の再実行で行が二重にならず、2回目の written・deleted が 0。窓の中の消えたレースの行が消える（deleted に数える）。窓の外の行は残る。結果を1つ直すと written が1。同じ取引で2回呼べる。runs が数えた走の数と一致する
4. compute の期間の誤り（from ≥ to・63日・null）が例外。anon・authenticated が compute を呼べない
5. get_course_rate_baseline の own_window: [race_date−730, race_date) の端。race_date の日を含まない。731日前の行を含まない
6. get_course_rate_baseline の official_terms: 4期の行で新しい3期だけ。starts=0 の選手を除く。top2＝p1+p2、top3＝p1+p2+p3。c{n}_p2 が NULL の行があっても top2 ≥ wins。national."n".wins が同じ入力の 199 の national."n".wins と一致する
7. mode の誤り・race_date null が例外
8. get_waku_nari_baseline: 枠番ごとの same/entries、`all` の和、会場の絞り、会場の範囲外が例外
9. anon の役で読み手を呼べる（SET ROLE anon）。PUBLIC に EXECUTE が無い
10. 画面の選手の値と同じ数え方か: `computeWakuNariRate`・`computeRates` に同じ走（不成立・rank1 なしを含む）を渡した値と、RPC の値が一致する
    - 差の注記: 選手は raceId < 今のレース（同じ日の前のレースを含む）、RPC は race_date < レースの日。199:18-19 と同じ差で、1日分

## 8. 決まっていないこと

1. 期間をそろえるか（オーナー。2026-12-11 に取りまとめが質問中、取りまとめの推奨は「そろえる」）。決まったら、使わない mode は画面の PR の前に消す（YAGNI、審査 P3-3）。決まる前に適用しない
2. 選手の行が直近3ヶ月・1ヶ月・一般戦・SG/G1 のとき、全国の行をどの期間・条件で出すか。この案は全期間の窓だけ。級は絞らない
3. 枠なり率で、全国と当地のどちらと比べるか（関数はどちらも出せる）。全体の率と比べるか、枠の出方で重みを付けるか（data-scientist）
4. 毎晩の数え直しの窓（3日）。結果の訂正が何日後まで来るか（official-data-spec）

## 9. 審査の指摘と直し（system-architect 2026-12-11）

| 指摘 | 直し |
|---|---|
| P1-1 都度集計は ADR-0068 の却下1・ADR-0065 と食い違う | 日ごとの数の表と毎晩の cron に作り直した（§2〜§4）。ADR-0068 への追記が要る（§10） |
| P2-1 枠なり率に rank1 なしが入る | 書き手で `rr.rank1 IS NOT NULL` を足し、2表とも同じ除外にした。試験 2 に例 |
| P2-2 2-2 の SQL が動かない（集計の入れ子） | per_boat の CTE を1段にして、その上で jsonb_object_agg（§5） |
| P2-3 選手の率は全枠まとめ、RPC は枠ごとだけ | `all` を返す。比べ方は data-scientist（§8-3） |
| P2-4 own_window で後の結果を混ぜられる | 窓をサーバーで [race_date−730, race_date) に決め、p_from・p_to を無くした |
| P2-5 ANON_RPCS・verify-rpc-output-keys・照合の SQL・戻しの抜け | §6・§10 に足した |
| P3-1 course_rate_cell を anon に出さない | 補助の関数をやめ、式を本文に書いた |
| P3-2 731日の上限は歯止めとして弱い | 期間の引数を無くしたので消えた |
| P3-3 official_terms で p_from・p_to を黙って捨てる、BEGIN/COMMIT・COMMENT、CTE の名 rows | 引数を無くした。適用の SQL に BEGIN・lock_timeout・COMMIT と COMMENT ON FUNCTION を付ける（§10）。CTE は sums・per_course・per_boat に変えた |

審査2（system-architect 2026-12-11、「直せば推す」、P0・P1 なし）:

| 指摘 | 直し |
|---|---|
| P2-1 消して入れ直すのは「変わらない行は書かない」に反する | ON CONFLICT DO UPDATE … WHERE IS DISTINCT FROM と、消えたキーだけの DELETE にした（§4） |
| P2-2 TEMP TABLE は同じ取引の2回目で落ちる | 一時表をやめ、CTE に書いた |
| P2-3 official_terms で 2連が1着より小さくなりうる | 和の列ごとに COALESCE。試験 6 に例 |
| P2-4 0件の書き込みの判定が組めない | 戻り値を {runs, course, waku} の jsonb に |
| P3 BYPASSRLS・JST の注釈・3日より後の訂正・始まりの日の直書き・ADR-0066 の部品・apply-gated | 試験 1、§4 の注、§10 に足した |

## 10. 適用と戻し

- 番号は PR を作るときに origin/master の最大＋1（予約しない）。マイグレーションの PR は人（作り手は作らない、AGENTS 安全の3）
- ADR: ADR-0068 に「日ごとの数の表なら、レース詳細の窓を引数で取れる。基準に後の結果が入らない」を追記する案を、マイグレーションと同じ PR に
- 適用の SQL: 199 と同じく `BEGIN; SET LOCAL lock_timeout = '10s'; … COMMIT;`。関数ごとに `COMMENT ON FUNCTION`
- 適用前（読み取り、人の手）:
  - `SELECT count(*) FROM pg_proc WHERE proname IN ('compute_course_daily_counts','get_course_rate_baseline','get_waku_nari_baseline');` 期待 0
  - `SELECT to_regclass('public.course_daily_counts'), to_regclass('public.waku_nari_daily_counts');` 期待 null・null
  - 書き手の重さ: compute の本文の SELECT を1か月分で `EXPLAIN (ANALYZE, BUFFERS)`
- 適用は db-apply（オーナー）。関数の `$$` と GRANT があるので heavy の扱い（db-operations.md:79）。ALTER TABLE（RLS を有効にする）があるので apply-gated の見込み（db-operations.md:143）。承認を押す窓を PR 本文に書く
- 埋める: CLI で races の MIN(race_date) から月ごとに compute（service_role、オーナーが回す）。その後 cron を live に（vercel.json の crons の行はオーナー）
- 適用後（読み取り、人の手）:
  - official_terms の national."1".wins が 199 と一致: `SELECT (public.get_course_rate_baseline('official_terms', CURRENT_DATE)->'national'->'1'->>'wins')::bigint = (public.get_course_win_rate_baseline(CURRENT_DATE, NULL)->'national'->'1'->>'wins')::bigint;` 期待 true
  - own_window の6コースの entries の和の照合:
    ```sql
    SELECT count(*) FROM public.races r JOIN public.race_results rr ON rr.race_id = r.race_id
    CROSS JOIN LATERAL (VALUES (rr.actual_course_1),(rr.actual_course_2),(rr.actual_course_3),
                               (rr.actual_course_4),(rr.actual_course_5),(rr.actual_course_6)) AS ac(course)
    WHERE r.race_date >= CURRENT_DATE - 730 AND r.race_date < CURRENT_DATE
      AND r.cancellation_status IS DISTINCT FROM 'confirmed' AND rr.race_status IS DISTINCT FROM 'no_race'
      AND rr.rank1 IS NOT NULL AND ac.course BETWEEN 1 AND 6;
    ```
    期待: own_window の national の entries の和と同じ
  - `get_waku_nari_baseline(CURRENT_DATE)` の all.rate が約 90%（computeWakuNariRate の注釈の実測 90.90% に近い）
  - 読み手の `EXPLAIN ANALYZE` が anon の 3秒に余裕がある
  - `has_function_privilege('anon', …, 'EXECUTE')`: 読み手2つが true、compute が false
  - `provolatile`（読み手 s、書き手 v）・`prosecdef` = false・search_path が固定
  - verify-rpc-output-keys・check-anon-access。PGRST202 のままなら `NOTIFY pgrst, 'reload schema'`
- 戻し:
  - `DROP FUNCTION IF EXISTS public.get_course_rate_baseline(TEXT, DATE); DROP FUNCTION IF EXISTS public.get_waku_nari_baseline(DATE, SMALLINT); DROP FUNCTION IF EXISTS public.compute_course_daily_counts(DATE, DATE); DROP TABLE IF EXISTS public.course_daily_counts; DROP TABLE IF EXISTS public.waku_nari_daily_counts;`
  - vercel.json の crons の行を外す
  - check-anon-access の ANON_RPCS と読ませる表の一覧、verify-rpc-output-keys の節を元に戻す
  - 画面は取得の失敗を出す（0や null の平均にしない）。元の 199 は変えていないので、今の1着率の行はそのまま動く
- 順: 表と関数を当てる → 埋める → cron → 画面の PR（取得と表示）。画面の PR は定時の配備（ADR-0106）で出る

## 11. 画面の側（この案の後の PR。今は作らない）

- データ層: `getCourseRateBaseline(mode, raceDate)`・`getWakuNariBaseline(raceDate, venueCode)`（venueQueries の系列、失敗は throw）
- 期間をそろえるなら own_window。今の1着率の行も同じ関数に寄せる（199 の national は使わなくなる）
- 札の期間は RPC の from・to（数えた日の最初と最後）を出す

## 12. 手元の PGlite で当てた結果（2026-12-11、この版の §3〜§5）

縮約の表（races 5件・race_results 5件・racer_period_stats 3行、RLS 有効、service_role に BYPASSRLS）に、§3〜§5 の SQL を当てた。本番には繋いでいない。

| 確かめ | 結果 |
|---|---|
| 表・書き手・読み手2つ・GRANT を作る | エラーなし |
| compute の1回目 | runs 11、course・waku とも written 11（中止・不成立・rank1 なし・実進入コースなしを除いた） |
| 同じ窓で2回目 | runs 11、written 0・deleted 0（変わらない行を書かない） |
| 結果を1つ直し、1レースを消して3回目 | written 2・deleted 5（変わった行と消えたキーだけ） |
| 同じ取引で2回呼ぶ | 通る（一時表をやめたので） |
| anon が compute を呼ぶ | permission denied |
| anon が読み手2つを呼ぶ | 値を返す。会場 25 は例外 |
| official_terms で c1_p2 が NULL の行を含む | wins 3・top2 3（top2 ≥ wins）。starts=0 の選手は外れた |

この確かめは手書きの台本で、§7 の verify（CI が回す形）はまだ作っていない。マイグレーションの PR で作る。
