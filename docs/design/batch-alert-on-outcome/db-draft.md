未審査の案。適用の根拠にしない

# data_health_morning に「欠けたレースの数」の項目 `sonar_racecard_missing` を足す（DB の案）

方針: オーナー決定 2026-12-08「バッチの失敗で、治るものは知らせない。締切までに結果が無いときだけ知らせる」。
設計: batch-alert-on-outcome の案 §B（system-architect の審査済み）。この文書は §B の SQL・試験・適用と戻しの案で、本文書だけでは何も変わらない。

## 1. 何を足すか

`data_health_morning_freshness(p_to)` の戻りに4つ目のキー `sonar_racecard_missing` を足す。旧の `sonar_racecard`（件数 > 0 で ok）・`poirot_predictions`・`moriarty_recommendations` は変えない。

| 項目 | 値 |
|---|---|
| applicable | 数える対象 m が1件以上 |
| ok | 欠けた数 = 0 |
| observed | 欠けた数（整数） |
| race_ids | 欠けた race_id の配列（通知に載せる。無ければ `[]`） |

「欠けた」= 対象 m のうち、`analogy_v16_snapshots` に `stage = 'racecard'` の行が無いレース。

## 2. 対象 m の条件（v16_morning.py の `select_targets`・`fetch_today` と揃える）

| 条件 | バッチ側の根拠 | SQL |
|---|---|---|
| 当日のレース | `races?race_date=eq.{date}` | `r.race_date = p_to` |
| 中止の印が無い | `r["cancelled"] = bool(cancellation_status)`。tentative も除く | `r.cancellation_status is null` |
| 締切がある | `deadline is None` は作らない | `r.start_time is not null` |
| 欠場が分かっていない | `race_entries.is_absent` か `exhibition_data.is_absent` が true のレースを除く | `not exists (… is_absent is true)` を2表 |
| 6艇の出走表がそろう | `race_arrays` の `n6`（艇の行が6）。そろわないレースは `hashes` に入らず作られない | `(select count(*) from race_entries e where e.race_id = r.race_id) = 6` |
| 締切が区切りより後 | バッチは「締切まで10分以上」で選ぶ（now に依る）。確かめは now() を使わず、区切りを固定する | `r.start_time > time '08:05'`（races.start_time は TIME で JST の壁時計） |

区切り 08:05 の理由: 07:40 の回は約12分かかり 07:52 頃に終わる。締切が 08:05 より後のレースは、07:55 の確かめの時点で「選ばれて書かれている」はず。締切が近いレースは、作る間に締切を過ぎると snapshot を書かない（`late_for`）ので、数えると誤って鳴る。08:05 は目安（根拠なし）。1R の締切の分布を見て直す。

ハッシュの違い（選手の差し替え）は数えない（行が有ればよい）。

未検証: 「6艇」の出どころ。バッチは features の艇の行で数えており、`race_entries` の件数と一致するかは本番で確かめていない（本番に接続できない）。適用前に人が読み取りで、当日の `race_entries` の艇数と racecard の snapshot の有無を突き合わせる（§6 の確認 3）。

## 3. SQL の案（関数の差し替え。データの変更なし）

`docs/db-migration/<番号>_data_health_sonar_racecard_missing.sql` として出す（番号は PR を作るときの最大＋1。本文書では作らない）。`CREATE OR REPLACE` で、170 の本体に項目を足した形。

```sql
CREATE OR REPLACE FUNCTION data_health_morning_freshness(p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
SET statement_timeout = '60s'
AS $data_health$
BEGIN
  IF p_to IS NULL THEN
    RAISE EXCEPTION 'data_health_morning_freshness: p_to が NULL です';
  END IF;
  RETURN (
    select q.o from (
with t as (
  select race_id from races
  where race_date = p_to::date and cancellation_status is distinct from 'confirmed'
), m as (
  -- 朝のバッチ（v16_morning.py の select_targets）が作る対象。now() は使わず、締切の区切りを固定する
  select r.race_id from races r
  where r.race_date = p_to::date
    and r.cancellation_status is null
    and r.start_time is not null
    and r.start_time > time '08:05'
    and not exists (select 1 from race_entries e where e.race_id = r.race_id and e.is_absent is true)
    and not exists (select 1 from exhibition_data x where x.race_id = r.race_id and x.is_absent is true)
    and (select count(*) from race_entries e where e.race_id = r.race_id) = 6
), miss as (
  select m.race_id from m
  where not exists (
    select 1 from analogy_v16_snapshots s where s.race_id = m.race_id and s.stage = 'racecard'
  )
)
select jsonb_build_object(
  'sonar_racecard', jsonb_build_object('applicable', (select count(*) > 0 from t), 'ok', coalesce((select count(*) from analogy_v16_snapshots s where s.stage = 'racecard' and s.race_id in (select race_id from t)) > 0, false), 'observed', (select count(*) from analogy_v16_snapshots s where s.stage = 'racecard' and s.race_id in (select race_id from t))),
  'sonar_racecard_missing', jsonb_build_object('applicable', (select count(*) > 0 from m), 'ok', (select count(*) = 0 from miss), 'observed', (select count(*) from miss), 'race_ids', coalesce((select jsonb_agg(race_id order by race_id) from miss), '[]'::jsonb)),
  'poirot_predictions', jsonb_build_object('applicable', (select count(*) > 0 from t), 'ok', coalesce((select count(distinct p.race_id) from poirot_predictions p where p.race_id in (select race_id from t)) > 0, false), 'observed', (select count(distinct p.race_id) from poirot_predictions p where p.race_id in (select race_id from t))),
  'moriarty_recommendations', jsonb_build_object('applicable', (select count(*) > 0 from t), 'ok', coalesce((select count(*) from bet_recommendations b where b.model_id = 'moriarty' and b.race_id in (select race_id from t)) > 0, false), 'observed', (select count(*) from bet_recommendations b where b.model_id = 'moriarty' and b.race_id in (select race_id from t)))
) as o
) q
  );
END
$data_health$;

REVOKE ALL ON FUNCTION data_health_morning_freshness(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION data_health_morning_freshness(date) TO service_role;
COMMENT ON FUNCTION data_health_morning_freshness(date) IS 'データ健全性の朝の監視: 当日の龍神ソナー（出走表の段）・ポアロ・モリアーティの件数と、ソナーの出走表の段が欠けたレースの数（sonar_racecard_missing）。p_to は当日。項目は scripts/lib/dataHealth/functions.js の MORNING_FRESHNESS_ITEMS';
```

性質: 読み取りのみ・ロックなし・再適用しても失敗しない（冪等）。呼び出し側（`checks.js` の `morning.sonar` が `items: ["sonar_racecard"]` を読む）は新しいキーを無視するので、適用だけでは通知は変わらない。

## 4. JS 側（この案には含めない。段⑤）

- `scripts/lib/dataHealth/freshnessSql.js` の `MORNING_FRESHNESS_ITEMS` は「1つの式で ok を作る」形（kind = count は `> 0`）で、ok が「= 0」・CTE `m`・`race_ids` を持つ項目は今の形に入らない。足すなら kind `zero` と、朝の SQL の `with` に `m`・`miss` を足す変更になり、170 の SQL と生成の SQL の一致を見る検査（`verify-data-health-*`）にも触る。適用の前に出すと、本番の関数に無いキーを読んで失敗するので、段④の適用の後に出す
- 段⑤: `checks.js` の `morning.sonar` を `items: ["sonar_racecard_missing"]` に切り替え、通知の文に `race_ids` を載せる。旧 `sonar_racecard` の行は残す（info にするか別の票）
- 切り替えの前に、07:55 を 08:05 頃へ動かすかを決める（1R の締切と07:40 の回の所要約12分の余裕が約3分）

## 5. PGlite の試験の案（`scripts/maintenance/verifyData/` の `data-health-job-scenes-2.js` と同じ型。最小のスキーマ races・race_entries・exhibition_data・analogy_v16_snapshots を作り、BEGIN → INSERT → 関数 → ROLLBACK）

p_to = 2026-09-18。races.start_time は TIME。各ケースは別のレースの組で作る。

| # | 状況 | 期待 |
|---|---|---|
| 1 | 対象3件（6艇・欠場なし・start 09:00 以降）の全てに racecard の行 | applicable=true・ok=true・observed=0・race_ids=[] |
| 2 | 対象3件のうち1件に racecard の行が無い（exhibition の行だけ有る場合を含める） | ok=false・observed=1・race_ids=[その1件] |
| 3 | 欠けたレースが cancellation_status='tentative'、別の欠けが 'confirmed' | どちらも対象外。ok=true・observed=0 |
| 4 | 欠けたレースに race_entries.is_absent=true、別の欠けに exhibition_data.is_absent=true | どちらも対象外。ok=true |
| 5 | 欠けたレースの race_entries が5艇、別の欠けが0艇 | どちらも対象外。ok=true |
| 6 | 欠けたレースの start_time が 08:05 ちょうど・07:50、start_time が NULL。対象が1件も無い日（p_to を別の日） | 3件は対象外。対象 0 件の日は applicable=false・ok=true・observed=0 |

追加の確かめ: (a) 旧キー3つの値が 170 の関数と同じ（同じデータで 170 の関数と新しい関数を呼び比べる）、(b) `p_to` が NULL なら例外、(c) anon・authenticated に EXECUTE が無い。

## 6. 適用と戻し

適用（オーナーの db-apply。ADR-0097。この文書の PR とは別に、SQL のファイルを出す PR を経る）:

1. 上の SQL を `docs/db-migration/<番号>_...sql` にして PR（番号は作るときの最大＋1）→ マージ → db-apply
2. 適用後の確認（読み取りのみ）
   1. `SELECT data_health_morning_freshness(current_date)->'sonar_racecard_missing';` → 07:55 JST 以降に ok=true・observed=0。ok=false なら race_ids を見て、本当に欠けか、対象の条件のずれかを切り分ける（切り分けるまで段⑤に進まない）
   2. 同じ呼び出しの `sonar_racecard`・`poirot_predictions`・`moriarty_recommendations` が適用前と同じ
   3. 数日分（p_to を日ごとに変えて）、`sonar_racecard_missing` の対象数 m が、バッチのログの「作るレース」の数と合うか（特に「6艇」の出どころ）
   4. `SELECT has_function_privilege('anon', 'data_health_morning_freshness(date)', 'EXECUTE');` → false
3. 少なくとも3日、毎朝 ok=true を見てから段⑤（checks.js の切り替え）へ

戻し: 170 の `data_health_morning_freshness` の本体（`docs/db-migration/170_data_health_freshness.sql`）を `CREATE OR REPLACE` で再適用する。新しいキーが消えるだけで、データ・呼び出し側は影響を受けない（段⑤の前なら呼び出し側は新しいキーを見ていない。段⑤の後に戻すなら、先に checks.js を旧キーへ戻す）。

## 7. 残る点

- 08:05 の区切り・07:55 の実行時刻は目安（根拠なし）
- 「6艇」の出どころ・`race_entries` と features の行の一致は未検証（上の §2）
- 手動の再実行・09:40・13:40 の回で作られたレースは、07:55 の確かめの対象に入るが数に影響しない（行が有ればよい）
