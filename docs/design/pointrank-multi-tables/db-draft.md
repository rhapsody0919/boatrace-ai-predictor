# 得点率一覧の複数の表（グランプリ・チャレンジカップ）の DB の変更の案

> **未審査の案。適用の根拠にしない。** マイグレーションは窓口が作る（番号は PR を作るときに origin/master の最大＋1）。適用はオーナーの db-apply。案の比べと SQL の骨子は system-architect が 2026-12-04 に出した物（PGlite で再現を確かめた）。この文書そのものの審査はまだ。SQL はマイグレーションの PR で改めて審査する。

## 0. 何が起きるか（事実と見込み）

- 公式の得点率一覧（pointrank）は、グランプリのページで表が3枚（トライアル２nd・トライアル１st・シリーズ戦）。th は同じで、見分けは `h3.title9_title > span.title9_mainLabel` の文字だけ。2nd と 1st に同じ選手が6人、1st とシリーズに6人重なる（2025年 住之江 hd=20251216〜20・2024年 hd=20241222 で照合、official-data-spec 2026-12-04）。チャレンジカップ（常滑 hd=20261125）も2表（重なりなし、順位が2系統）
- 取り込み（`scripts/lib/pointRankParser.js:30`）は表を全部まとめて読み、`racer_series_points` の UNIQUE (venue_code, meet_start_date, racer_id)（064）に同じキーが入る
- 手元の PGlite で確かめた: 同じキーの行が1文の upsert に2つあると `21000 ON CONFLICT DO UPDATE command cannot affect row a second time` で文ごと落ち、同じ文のほかの会場の行も書けない（84行とも0行）。重なりの無い初日の形は通るが、順位1の行が2つになる
- 見込み（本番では未照合）: グランプリ（大村 12/15〜20）の、2nd に勝ち上がりが載る晩から最終日まで、point_rank が毎晩落ち、全会場の racer_series_points が書けない

## 1. 案の比べ

| 観点 | A 列を足してキーを替える | **C 複数の表の節を別の表に（推奨）** |
|---|---|---|
| 形 | racer_series_points に table_label、UNIQUE を (venue, meet, table_label, racer) へ | 新しい表 racer_series_points_by_table。racer_series_points は今のキーで1人1行 |
| 古い書き手（夜に動く版は 17:45 の配備、GitHub Actions は master） | 旧の UNIQUE を外すと、古い版の onConflict が 42P10 で全会場とも書けない（PGlite で再現） | 影響なし |
| 段の途中 | 旧と新の UNIQUE が並ぶ間は、表の名が違う2行目が 23505（PGlite で再現）。移行2本・コード2本 | 移行1本・コード1本 |
| 既存の読み手（meetQueries2.js:184） | 1人に2〜3行が黙って来る | 変わらない |
| 戻し | 重複の行が入った後は旧の UNIQUE を足し直せない（23505） | `DROP TABLE` だけ |
| 日ごとの写し（192） | PK の付け替えも要る | 今のまま（1人1行の行から作る） |
| 12/15 まで | 間に合いにくい | 間に合う |

C の弱い所: 主な節の行が2つの表に同じ値で入る（グランプリの1節で数十行）。

## 2. SQL の骨子（C）

```sql
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE TABLE IF NOT EXISTS public.racer_series_points_by_table (
  venue_code      SMALLINT NOT NULL CHECK (venue_code BETWEEN 1 AND 24),
  meet_start_date DATE     NOT NULL,
  table_label     TEXT     NOT NULL CHECK (table_label <> ''),  -- span.title9_mainLabel の文字のまま
  table_order     SMALLINT NOT NULL CHECK (table_order >= 1),   -- ページの上からの順。並べるのは文字でなくこちら
  racer_id        INTEGER  NOT NULL,
  race_grade VARCHAR(10), player_name VARCHAR(50), grade VARCHAR(5),
  rank SMALLINT, score_rate NUMERIC(4,2), placements TEXT,
  total_points SMALLINT, penalty_points SMALLINT, remarks VARCHAR(30),
  next_race_1 SMALLINT CHECK (next_race_1 BETWEEN 1 AND 12),
  next_race_2 SMALLINT CHECK (next_race_2 BETWEEN 1 AND 12),
  next_series_day SMALLINT CHECK (next_series_day BETWEEN 1 AND 9),
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_code, meet_start_date, table_label, racer_id)
);
REVOKE ALL ON public.racer_series_points_by_table FROM PUBLIC, anon, authenticated;
ALTER TABLE public.racer_series_points_by_table ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_series_points_by_table_public_read ON public.racer_series_points_by_table;
CREATE POLICY racer_series_points_by_table_public_read ON public.racer_series_points_by_table
  FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.racer_series_points_by_table TO anon, authenticated, claude_ro;
GRANT SELECT, INSERT, UPDATE ON public.racer_series_points_by_table TO service_role;
COMMIT;
-- 戻し: DROP TABLE IF EXISTS public.racer_series_points_by_table;（書き手は表が無ければ飛ばす。失うのはこの表の行だけ）
```

権限の書き方は 192 を写した。GRANT・POLICY を含むので db-apply は heavy（オーナーの1タップ）。書くのは表が2枚以上ある節だけ。表が1枚の節では新しい表は空（読み手は「空＝失敗」と取り違えない）。

## 3. 適用の順

| 順 | 中身 | 誰 | 期限 |
|---|---|---|---|
| 1 | パーサーの手当て: 表の名を読み、2nd>1st>シリーズ（table_order とシリーズ以外かで決め、文字の完全一致に頼らない）で1人1行に絞る。同じ表の中で racer_id が重なったら、その会場だけ失敗にして他の会場は書く | オーナー（`scripts/lib` は守りの本体。作り手は触れない） | 12/15 17:45 の配備に載せる＝12/14 までのマージ。どの案でも要る |
| 2 | 移行（§2）。1・3 との前後は問わない | 窓口が作り、オーナーが db-apply | 12/15 の前が望ましい |
| 3 | 書き手: racer_series_points とは別の文で新しい表を書く。onConflict は `venue_code,meet_start_date,table_label,racer_id`。表が無ければ daily の `isScrapeSchemaMissingError` と同じ形で飛ばし、racer_series_points の書き込みは止めない | オーナー（scripts/lib） | 2 の後 |
| 4 | 読み手: グランプリの特集の得点率の順位（PR2）。src のデータ層で新しい表を読み、失敗は throw → 画面は InlineFetchError | 作り手（G1 のレーン） | 2 の適用を確かめた後にマージ |

### 適用の確かめ（claude_ro）
- 事前: `SELECT to_regclass('public.racer_series_points_by_table')` が NULL
- 事後: `relrowsecurity` が true、`has_table_privilege('anon', …, 'SELECT')` が true、`has_any_column_privilege('anon', …, 'INSERT')` が false、`has_table_privilege('claude_ro', …, 'SELECT')` が true、get_advisors の rls_disabled_in_public が0件
- 配備の後の最初の 22:00 の後:
  - `SELECT venue_code, max(scraped_at) FROM racer_series_points WHERE meet_start_date >= current_date - 7 GROUP BY 1` で、グランプリ以外の開催中の会場も今夜の時刻か
  - `SELECT table_label, table_order, count(*) FROM racer_series_points_by_table GROUP BY 1,2`（2nd・1st が各12前後、残りがシリーズ。人数は未検証）
  - scrape_job_state の point_rank の last_report の failures が空か

## 4. 試験（手元の PGlite、新しい verify）

`scripts/maintenance/verify-point-rank-daily.js` の形にならい、064・159・192・新しい移行だけを読む。材料は公式のグランプリの pointrank から切り出した本物の HTML（作り物は span.title9_mainLabel の位置を外しやすい）。
1. 3表のグランプリと、別の会場の1表を1回で流す → racer_series_points は1人1行で、どちらの会場も書ける
2. 新しい表に3つの表の名の行が全部入り、2回流しても行数が変わらない
3. 旧の onConflict（`venue_code,meet_start_date,racer_id`）が今までどおり通る
4. 新しい表が無い DB では、書き手が飛ばし、racer_series_points は書く
5. 同じ表の中で racer_id が重なると、その会場だけが失敗になる

## 5. 危ない所・未確認

- 表の名の文字（全角の「２nd」等）は年で変わりうる（優先は table_order で決める）
- 1人1行に絞ると、グランプリで racer_series_points に残る行は「2nd の選手は 2nd の成績」。節のページはグランプリを対象外にしているので画面には出ないが、レースの詳細の得点表（meetQueries2.js:184）がグランプリのレースで公式の行を使うかは未検証
- チャレンジカップは今も男女の2表の行が同じ節に入り、順位が2系統混ざっている。節のページの公式の順位（meetQueries4 の buildMeetRanking）が混ぜて並べるかは未検証（別の問題として持ち主へ）
- judgeVenue は SG の表を4日目以降と見る（TABLE_EXPECTED_FROM_SERIES_DAY=4）。グランプリのトライアルの表が何日目から、1日目から複数の表かは未検証（12/15 の夜の結果で確かめる）
- 公式の順位は同率に同じ番号（2025年 2nd の 6.33 の4人が「5」、次は「9」）。共有ノート gp-trial-rules-2026-12-04.md の「1列に並べる」と食い違う。特集でどちらで出すかは PR2 で決める
- ADR-0053 の追記（2026-09-16）は pointrank を「1テーブルで公式提供」と書いている。複数の表と新しい表の置き場の追記が要る（窓口）
- 日ごとの写しは新しい表に付けない（YAGNI）。トライアルの日ごとの推移が要るなら 192 と同じ形で後から足す
