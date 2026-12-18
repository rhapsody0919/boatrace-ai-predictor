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
- 値の限界（そのまま画面に書く）: `f_count` は出走表を取った時点の値で、その日のレースで切った F は次の出走表まで入らない。最新の出走表の日付を添える。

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
`scripts/lib/racerStRankingJob.js` が帯ごとに compute を呼んだ後、同じ帯で `compute_racer_latest_f` も呼び、`racer_id` で結合して upsert する。p_since は 今日 − 200 日（期の長さ6か月の目安、根拠なし。期をまたぐ行は読み手が捨てるので、短すぎて NULL になるより長めに取る）。索引は `idx_race_entries_racer_id`（050）が効く。

## 適用と戻し
- 適用: 下の SQL を1トランザクションで。列の追加は表を書き換えない（NULL 可・既定なし）。
- 戻し: 先に書き手の変更を戻す（残ると列が無くて upsert が落ちる）。そのうえで `BEGIN; DROP FUNCTION IF EXISTS public.compute_racer_latest_f(integer, integer, date); ALTER TABLE public.racer_st_ranking DROP COLUMN IF EXISTS f_count, DROP COLUMN IF EXISTS f_count_date; COMMIT;`
- 所要の測り（適用の後、書き手を変える前に SQL エディタで）: `SELECT count(*) FROM public.compute_racer_latest_f(4400, 4499, current_date - 200);` 目安 1 秒以下（根拠なし。8秒の打ち切りに対して余裕を見た）。

## verify（PGlite）
最新の行が選ばれる・`f_count` が NULL の行を飛ばす・出走表が無い選手は返らない・EXECUTE が service_role だけ。

## 未検証
本番の `race_entries.f_count` の今日の充足（2026-09-21 以降 all-or-none という記録のとおりか）は未確認。上の所要は未測定。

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

COMMIT;
```
