# 未審査の案。適用の根拠にしない

/my の水神祭の部品に「デビューn走目」を出すための、出走回数の列の案。マイグレーションは作り手が作らない（AGENTS.md の安全の3）。人がマイグレーションの PR にし、番号は PR を作るときに origin/master の最大＋1。本番 DB には接続していない（安全の2）ので、下の「未検証」は人が確かめる。
審査: system-architect 2026-12-22（P1 4件・P2 4件・P3 4件を反映。下の「審査の反映」）。表の定義は `docs/db-migration/230_outer_alert_tables_and_rpc.sql:83-92`。

## なぜ要るか

- 今の `rookie_milestones.run_no` は、`scripts/lib/rookieMilestones.js` の `scanMilestones` が has_result のレースに番組へ載った走を全部数える（欠場・失格の走も数える）。
- 公式の出走回数の規則（仮説）: 着 `'01'`〜`'06'`・`F`・`L1`・`K1`・`S1`・`S2` を数え、`K0`・`L0`・`S0`（選手責任外）を数えない。出典は `docs/knowledge/data-definitions.md` の :24（K・L の末尾0・1）と :91（S0 を除く。出走表の率という別の統計）を合わせた物で、S1/S2 の区別は公式に説明が無く未確認。S0 を数えないことは期別成績の節には書かれていない。
- 報道の「n走目」と run_no がずれる疑い: 寺田夢生は報道246・DB 249（差3）。責任外の走を数えているため、という仮説（未検証）。この差のまま画面に出さない。
- 公式はデビュー日・初1着の日・通算の出走回数を出していない。「n走目」は当サイトの集計で、公式の規則にそろえて初めて報道と照らせる。

## 案

```sql
SET LOCAL lock_timeout = '10s';

-- その走までの通算（その走を含む）を、公式の出走回数の規則で数えた値。NULL は「そろえられていない」
ALTER TABLE public.rookie_milestones
  ADD COLUMN IF NOT EXISTS official_run_no integer;
COMMENT ON COLUMN public.rookie_milestones.official_run_no IS
  '節目の走が、デビューから数えて何走目か。公式の出走回数の規則（01〜06・F・L1・K1・S1・S2 を数え、K0・L0・S0 は数えない）。NULL は、記録がそろっていない／符号が無い・未知';
-- 任意: ALTER TABLE public.rookie_milestones ADD CONSTRAINT rookie_milestones_official_run_no_chk
--   CHECK (official_run_no IS NULL OR official_run_no BETWEEN 1 AND run_no);（表は小さい。未検証）
```

- NULL 可・既定値なしの ADD COLUMN は表を書き換えない。RLS・GRANT は表単位（230:115）のまま新しい列にも効くので変えない。ALTER を含むので db-apply は apply-gated。

## 朝のジョブの書き方（コードの案、マイグレーションではない）

- 符号の出所は `run_facts.finish_code`（`'01'`〜`'06'` の2桁の文字、`F`・`L1`・`K1`・`S1`・`S2`・`K0`・`L0`・`S0`。2019-04-01 以降の本体と kb の両方の期が1本の列）。`race_results` / `race_facts` には無い。本体の生コードは `race_start_timings.official_finish_code`、kb は `kb_archive_boats.finish_raw`。
- 窓（直近7日）より前の走の数は、今の `planMilestones` が RPC `outer_alert_racer_history` の `rookie_runs` の件数から作る（`rookieDaily.js:46`）が、この RPC は符号を返さない。そこで朝のジョブが、窓の新人の `run_facts` を service_role で `fetchAll`（`.in("racer_id")` と `.range()` の輪）で読み、純関数（`scripts/lib/pure/`）で公式の規則に数える。RPC は変えない。
- 数える集合 `{'01'..'06','F','L1','K1','S1','S2'}`、数えない集合 `{'K0','L0','S0'}`。`'00'`・NULL・未知の符号が1つでもある選手は `official_run_no = NULL`（推測で数えない）。件数をログに出す。`'00'` の意味は official-data-spec で確かめる（未検証）。`racer_id` が NULL の走は数えから漏れるので、下の期の starts との照合が唯一の網。
- 窓の upsert の行は全部が `official_run_no` のキーを持つ（NULL も明示）。キーの集合が違う行を混ぜると、その列を持たない行に NULL が書かれる（db-operations.md:21）。今の `writeMilestones` は窓の中を毎回 upsert していて、後の訂正は窓の中なら直る。
- 書き手には `picks` と同じ `isColumnMissingError` の退路（`generate-rookie-daily.js:264`）を付ける。ALTER とマージの順が入れ替わっても朝のジョブは止まらない（`writeMilestones` は `writeRookieDaily` より先に動く。ここで落ちると rookie_daily まで書かれない）。
- K ファイルの着く時刻: 朝のジョブは JST 07:40・08:10 に動く。その時点で前日の符号が入っているかは未検証。入っていなければ NULL になり、次の朝の数え直し（窓7日）で埋まる。窓の外へ出るまで埋まらなければ NULL で固まるので、符号が NULL の行の件数をログに出し、固まった行は過去分の CLI で拾う。
- 「デビュー」は最初の走（has_result の最初の日）。`run_facts` は 2019-04-01 からあるので、今の新人（登番 > 5069、最初の走から730日以内）で遡れない人は出ないはず。最初の走が 2019-04-01 の選手だけ NULL にする。

## 過去分の埋め方

既存の `backfill-rookie-milestones.js` は `ignoreDuplicates: true`（DO NOTHING）で、既にある行に値は入らない。`{racer_id, kind, official_run_no}` だけの upsert も、ON CONFLICT の前に NOT NULL の検査で落ちるので使えない。`official_run_no` だけを埋める別の CLI（`scripts/maintenance/`）にする。

- 書き方は `.update({ official_run_no }).eq("racer_id").eq("kind").eq("race_id")` を1行ずつ（`race_id` も条件に入れ、朝のジョブが付け替えた行を上書きしない）。値が変わらない行は書かない。既存の CLI の「節目は変えない」はそのまま残す。
- 既定は dry-run。`--apply` は人が回す。

## 検証と適用の手順

0. 事前（読み取り。マイグレーションの前に規則が報道と合うかを見る。claude_ro が run_facts を読めるかは `docs/knowledge/db-readonly.md` で確かめる）:

```sql
SELECT m.racer_id, m.run_no,
  count(*) FILTER (WHERE r.finish_code IN ('01','02','03','04','05','06','F','L1','K1','S1','S2')) AS official,
  count(*) FILTER (WHERE r.finish_code IN ('K0','L0','S0')) AS excluded,
  count(*) FILTER (WHERE r.finish_code IS NULL) AS null_code,
  count(*) FILTER (WHERE r.finish_code NOT IN ('01','02','03','04','05','06','F','L1','K1','S1','S2','K0','L0','S0')) AS other_code
FROM rookie_milestones m
JOIN run_facts r ON r.racer_id = m.racer_id AND r.race_id <= m.race_id
JOIN race_facts f ON f.race_id = r.race_id AND f.has_result
WHERE m.kind = 'first_win' AND m.racer_id IN (<寺田夢生・薗頭心・得山大輝の登番>)
GROUP BY m.racer_id, m.run_no;
```

   合格: official が報道（寺田246・薗頭心172。得山は報道があれば）と一致し、`run_no − official = excluded + 符号の無い走`。あわせて、期が締まった行で `racer_period_stats.starts` と照らし（今の期は fan に無いので比べない）、一致しない期があれば差の符号を調べる。これを適用の前の必須の関門にする。3人と一致しない規則は適用しない（たまたまの一致の恐れも残る）。
1. ALTER（オーナー、db-apply）。事後に `information_schema.columns` で列があり `is_nullable = YES` を確かめる。
2. 朝のジョブの PR をマージ。事後に次の朝のログで、書いた件数と符号が NULL の件数を見る。
3. 過去分の CLI を dry-run、次に `--apply`（オーナー）。事後に `count(*) FILTER (WHERE official_run_no IS NULL)` と理由の内訳を見る。
4. 画面の PR2 を出す。`official_run_no IS NOT NULL` の選手にだけ「デビューn走目」を出し、NULL は水神祭の事実だけを出す。

## 戻し

既定は、列を残して使わない。列を消すなら、順を守る。

1. 朝のジョブの書き手と画面（PR2）を戻す PR をマージする。
2. 定時の配備（JST 05:45・11:45・17:45）を待ち、本番の版の sha を確かめる（古い画面が最大約12時間動く。列を名指しする select が 400 になるのを避ける）。
3. その後に `SET LOCAL lock_timeout = '10s'; ALTER TABLE public.rookie_milestones DROP COLUMN IF EXISTS official_run_no;`。書き手が残ったまま DROP すると、upsert が 400（列がない）で落ち、rookie_daily まで書かれずに止まる。

## 審査の反映（system-architect 2026-12-22）

- P1-1 符号の出所 → `run_facts.finish_code` に直した
- P1-2 窓より前の走の数 → 朝のジョブが run_facts を読んで数える（RPC は変えない）
- P1-3 過去分 → 列だけを埋める別の CLI（update、race_id 条件つき）
- P1-4 戻しの順 → 書き手と画面を先に戻し、配備を待ってから DROP。`isColumnMissingError` の退路
- P2-1 符号の文字 → `'01'`〜`'06'` の2桁、`'00'`・未知は NULL
- P2-2 出典 → :24 と :91 を合わせた仮説と明記。期の starts との照合を必須の関門にした
- P2-3 検証の順 → 手順0（読み取り）を前に出した
- P2-4 K ファイルの着く時刻 → NULL の件数をログ、固まった行は CLI で拾う
- P3-1 遡れない判定 → 最初の走が 2019-04-01 の選手だけ NULL に縮めた／P3-2 racer_id NULL の走 → 照合が網と明記／P3-3 CHECK → 任意で案に足した／P3-4 → 今の動き（窓の upsert）に合わせて直した

## 未検証

- 寺田の差3が責任外の走で説明できること（本番を見ていない）。
- 本番の `run_facts.finish_code` が埋まっている割合と、`'00'`・未知の符号の割合。S0 が `c{N}_entries` に入るか。
- S1 と S2 を両方数える決まりの根拠（公式に説明が無く未確認）。
- 報道の「n走目」が公式と同じ規則で数えられているか。
- claude_ro で run_facts を読めるか。
