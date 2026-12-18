# スタートの速さランキングに F の数を足す（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。審査に通したうえで、人がマイグレーションの PR を作り、オーナーが db-apply で当てる。
> 依頼: オーナーが 2026-12-18 に窓口の会話で直接「スタートの速さランキングに F の数を足す」と答えた（窓口の報告）。#5002 の画面（ファン評価 P2「F の数が見えない」）の続き。

## 目的
ランキングの各行に、その選手の今期の F（フライング）の本数を出す。ST の速さを並べる表で、F 持ちがどの選手か分からないと速さの読み違いになる。

## 数え方と出典（公式の定義に合わせる）
- 出典は `race_entries.f_count`（出走表の「今期の F 数」。取得時点の値）。サイトの F バッジ（`FlyingBadge`）と同じ出典に統一済み（`docs/knowledge/data-columns.md`、ユーザー承認）。
- 期は公式の期（5/1〜10/31・11/1〜4/30）。期の切り替わりで 0 に戻る。公式ガイド（LEVEL.2）は「同じ期のうちに」2本目で60日と書く。本番の実測で 0/1/2 だけ（F3 以上は無い）。
- 取り始めは 2026-09-21。それ以前の行は NULL（`F_COUNT_RELIABLE_FROM`、`src/pure/racerLatestEntry.js`）。
- 使わない: `racer_profiles.flying_count_period`。期別成績ページの「直近集計期間（前期）」の本数で、今期ではない（`racerSeasonStats.js`・061 の注釈）。`run_facts.is_flying` を窓で足した値も使わない（期のリセットが効かず、FlyingBadge の注釈が捨てた方式）。
- 値の限界（そのまま画面に書く。審査 P2-a）: `f_count` は出走表を取った時点の値。race_info が各レースの60分前に取り直すので、同じ日の後のレースにはその日の前のレースの F が入る。しかし最新の行のレースそのもので切った F（節の最終日・優勝戦）は、次の節の出走表（1〜2週間後）まで入らず、F0・F1 のまま並ぶ。画面に「MM/DD の出走表の時点。そのレース以降の F は入らない」と書く。そのレースの F を足す案（`run_facts.is_flying` を1つだけ加算する別の列）は数え方の定義なので official-data-spec とオーナーの判断に回し、この案には入れない。

## なぜ DB に足すか
画面から取ると、1,600人分の「最新の出走表」を `race_entries` から引くことになる。1日に約1,000行・選手の出走の間隔は1〜2週間で、14日分で約15回の取得になり、ページの表示が遅れる（見積もり、未測定）。`racer_st_ranking` は1選手1行で画面が1回で全部読む表なので、そこに足す。

## 案
`racer_st_ranking` に2列（NULL 可）と、書き手用の関数を1つ足す。既存の列・関数は変えない（`compute_racer_st_ranking` は作り直さない）。

| 追加 | 中身 |
|---|---|
| 列 `f_count smallint` | 最新の出走表の `f_count`。出走表が無い・読めない選手は NULL（0 ではない） |
| 列 `f_count_date date` | その出走表のレースの日（`race_id` の先頭10文字） |
| 関数 `compute_racer_latest_f(p_racer_from int, p_racer_to int, p_since date)` | `race_entries` から、`racer_id` ごとに `f_count IS NOT NULL` で `race_id` が最大の行の `racer_id, f_count, f_count_date` を返す。service_role だけが EXECUTE |

読み手（`src/pure`）が期を見る: `f_count_date` が今日と同じ公式の期の中、かつ 2026-09-21 以降のときだけ数を出す。期をまたいだ行・NULL は出さない（0 とも書かない）。

## 書き手（案）
`scripts/lib/racerStRankingJob.js` が帯ごとに compute を呼んだ後、同じ帯で `compute_racer_latest_f` も呼び、`racer_id` で結合して upsert する。p_since は今日（JST）の公式の期の始め（5/1 か 11/1）。読み手は今の期より前の行を必ず捨てるので、これで足りて数える行も減る（審査 P3-b。`src/pure/racerLatestEntry.js` の `officialPeriodKey` の隣に期の始めの日を返す関数を足す）。索引は 055 の `idx_race_entries_racer_id_race_id (racer_id, race_id DESC)` が効く（050 は racer_id だけで DISTINCT ON の並びに効かない。審査 P3-a）。

書き手の守り（審査 P1-b）:
- `f_count` を `INT_KEYS` に入れない（`Number(null)` が 0 になる）。全行に2列を明示する: `f_count: r.f_count == null ? null : Number(r.f_count)`、`f_count_date` も同様（キーをそろえる）。
- `compute_racer_latest_f` が失敗したら job 全体を error にし、集めかけの行は書かない（ST と同じ）。F の行が無い選手の列を NULL で上書きして前日の値を消さない。
- 期待は0でない: ST の行がある帯で F の行が0件なら error（2026-09-21 から all-or-none という記録が前提）。返りの `ROW_CAP` の確認は ST と同じ形でそろえる。
- 適用の後の最初の run は約1,600行が全部「変わった」として書かれる。正常。再実行は PK が racer_id の upsert で二重にならない。古い値に戻る道は「その日 NULL を書く」場合だけで、そのときも `f_count_date` が古いので読み手の期の判定が効く（審査 P2-c）。

## 適用と戻し
- 順序（審査 P1-a。`src/services/racerQueries9.js` は列を名前で select するので、順を誤るとランキングのページが PostgREST の 400 で丸ごと落ちる。古い版が最大約12時間動く）:
  1. job が走らない時間（06:10〜06:50 JST を避ける）に DDL と関数を db-apply で当てる。列の追加は表を書き換えない（NULL 可・既定なし）。
  2. 書き手の PR → 本番に出て1回動いたのを確かめる。
  3. 読み手（select に2列を足す）の PR。
- 戻し: 読み手と書き手の revert の両方が本番の定時の配備に出たのを確かめてから DROP（「マージしたら戻せる」とは書かない）。その後 `BEGIN; DROP FUNCTION IF EXISTS public.compute_racer_latest_f(integer, integer, date); ALTER TABLE public.racer_st_ranking DROP COLUMN IF EXISTS f_count, DROP COLUMN IF EXISTS f_count_date; COMMIT;`
- 所要の測り（適用の後、書き手を変える前に SQL エディタで）: `SELECT count(*) FROM public.compute_racer_latest_f(4400, 4499, current_date - 200);` 目安 1 秒以下（根拠なし）。

## verify（PGlite）
最新の行が選ばれる・`f_count` が NULL の行を飛ばす・出走表が無い選手は返らない・EXECUTE が service_role だけ。書き手の verify に「F の行が無い選手は null で 0 ではない」「F の関数が失敗したら書かない」を足す。

## 事前確認（読み取りだけ。claude_ro。人か窓口が流す。作り手は本番に接続しない）
- Q1 今期の取れ具合: `SELECT count(*), count(f_count) FROM race_entries WHERE race_id >= '2026-11-01';`
- Q2 同じ期の中の値の下がり（「最大の race_id が最新」の前提）: `WITH x AS (SELECT racer_id, race_id, f_count, lag(f_count) OVER (PARTITION BY racer_id ORDER BY race_id) p FROM race_entries WHERE race_id >= '2026-11-01' AND f_count IS NOT NULL) SELECT count(*) FILTER (WHERE f_count < p) AS dec, count(*) FROM x;` dec が0でなければ何件かを公式の racelist と照らす。
- Q3 所要: 関数の本文を帯 4400〜4499 で `EXPLAIN (ANALYZE)`。055 の索引の Index Scan を見る。
- 適用の後: 列が2つ（information_schema.columns）、`has_function_privilege('anon','public.compute_racer_latest_f(integer,integer,date)','EXECUTE')` が false、書き手の初回の後に `SELECT f_count, count(*) FROM racer_st_ranking GROUP BY 1` が 0/1/2/NULL だけ。

## 審査の結論（system-architect、2026-12-18）
骨組み（NULL 可の2列・別の関数・service_role だけ・期は読み手が決める）は ADR-0113・235 と矛盾せず安全。P1 2件（適用・戻しの順に読み手が抜けていた／書き手の NULL→0 と NULL 上書き）、P2 3件、P3 4件を上の各節に反映した。残り: P2-a（直後の F のずれ）は official-data-spec とオーナーの判断、P2-b（値の下がり）は事前確認 Q2。ADR-0113 に1行の追記（出所は race_entries、期の判定は読み手）を足す。

## 事前確認の結果（窓口が claude_ro で読み取り、2026-12-18 14時台）
- Q1: `race_id >= '2026-11-01'` は 43,992 行で、`f_count` は全行に入っている（`f_count IS NOT NULL` も 43,992）。
- Q2: 同じ期の中で値が下がった行は 0／43,992。「race_id が最大の行が最新」の前提は崩れていない（審査 P2-b は解消）。
- Q3（所要・索引）は関数が無いと流せないので、適用の後に測る。

## 未検証
- 所要（`compute_racer_latest_f`）。目安 1 秒以下は根拠なし。
- 最新のレースそのもので切った F を足すか（審査 P2-a。official-data-spec とオーナーの判断）。足さない間は画面に日付と限界を書く。

## SQL（そのまま流せる形）
```sql
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE public.racer_st_ranking
  ADD COLUMN IF NOT EXISTS f_count smallint,
  ADD COLUMN IF NOT EXISTS f_count_date date;

CREATE OR REPLACE FUNCTION public.compute_racer_latest_f(p_racer_from integer, p_racer_to integer, p_since date)
RETURNS TABLE (racer_id integer, f_count smallint, f_count_date date)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT DISTINCT ON (e.racer_id) e.racer_id, e.f_count, substr(e.race_id, 1, 10)::date
    FROM race_entries e
   WHERE e.racer_id BETWEEN p_racer_from AND p_racer_to
     AND e.race_id >= to_char(p_since, 'YYYY-MM-DD')
     AND e.f_count IS NOT NULL
   ORDER BY e.racer_id, e.race_id DESC
$$;

REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_latest_f(integer, integer, date) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_latest_f(integer, integer, date) TO service_role;

COMMENT ON COLUMN public.racer_st_ranking.f_count IS '最新の出走表の今期の F 数（race_entries.f_count）。取得時点の値で、そのレース以降の F は入らない。期をまたいだ値かどうかは読み手が f_count_date で見る。NULL は不明で 0 ではない';
COMMENT ON COLUMN public.racer_st_ranking.f_count_date IS 'f_count を取った出走表のレースの日';
COMMENT ON FUNCTION public.compute_racer_latest_f(integer, integer, date) IS '選手ごとの最新の出走表の F 数。書き手（Vercel Cron、service_role）が帯ごとに呼んで racer_st_ranking に書く';

COMMIT;
```
