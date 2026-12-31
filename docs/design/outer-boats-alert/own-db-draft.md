# 朝の AI 予想に本人のコース別の成績を足す DB の案（第3版、2026-12-31）
**未審査の案。適用の根拠にしない。** マイグレーションのファイルは作っていない。SQL の番号と適用は人が決める（AGENTS.md の安全の3）。設計の審査は済み（P0・P1 なし）。使い道は ADR-0124。適用はオーナーの承認の後

## 変える物（2つ。どちらも足すだけ）
1. `outer_alert_predictions` に NULL 可の列 `own_morning jsonb`。前からある行は NULL のまま
2. 関数 `outer_alert_racer_history` の `st_all` に3つの数（`fin_n`＝着のついた走・`w1`・`t3`）。ほかのキー・値・権限・属性は変えない

## 当てる SQL
関数は 230 の全文の写しに下の3行を足した物で、STABLE・SECURITY INVOKER・SET search_path・REVOKE・GRANT も 230 と同じに書く。冪等。全文はマイグレーションの PR に置く

```sql
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.outer_alert_predictions ADD COLUMN IF NOT EXISTS own_morning jsonb;
COMMENT ON COLUMN public.outer_alert_predictions.own_morning IS
  '朝の木に入れた本人のコース別の成績。rows は級の平均へ寄せた値で、本人の成績として画面・記事に出さない。rows の p_win は、表の列 p_win（AI の見込み）とは別の値。画面・記事は facts の回数（走った数は着のついた走）だけを使う';

-- st_all の SELECT に足す3行
          count(r.finish_rank) AS fin_n,
          count(*) FILTER (WHERE r.finish_rank = 1) AS w1,
          count(*) FILTER (WHERE r.finish_rank <= 3) AS t3
```

- 試験（PGlite、6本）は、230 → 同じ関数を作り直す後のマイグレーション → この SQL の順に当て、前からあるキーと値が同じ・3つの数が正しい・属性と権限が同じ・戻せる事を見る。全部通り、わざと壊した4つは全部落ちた。マイグレーションの PR に入れる
- 230 の本体の md5 は 07dd734d6fd26a7bd19ef6fb2b55392f（5,501字）で、12/30 の本番の prosrc と同じ。この SQL の本体は d20de0baebd6d284ee9514a0be06cb9d（5,661字。PG の length は字数）

## 窓
24か月前の月の1日〜前日。`st_all` は 2019-04 からの月ごとの集計で、今月の途中（前日まで）も入るので、月で足し合わせれば同じ窓になる

## 確かめ
| 時 | 誰 | 見る物 | 期待 |
|---|---|---|---|
| 前 | claude_ro | 下の1文 | `07dd734d…, s, f, search_path=public, pg_temp, t, f, f, 1, 0`。違えば止め、今の定義から SQL を作り直す。**12/31 に見て、そのとおり** |
| 前 | claude_ro | 新旧の本体を SELECT にして比べる（10人×4組: ベテラン・新人・無作為2組） | 前からあるキーと値が同じ、`course` との食い違い0。**12/31 に4組とも通った** |
| 前 | claude_ro | 同じ SELECT の EXPLAIN (ANALYZE, BUFFERS)（同じ10人、順を替えて2回ずつ、3組） | 読む塊が新旧で同じ。**12/31 に測り、同じ**（7.6万・8.4万・8.9万ページ。温まった後の時間は旧 186〜228ms・新 195〜236ms。旧に1回ずつ 882ms・1,190ms があり、後の方は始めの読み込みを含む） |
| 後 | claude_ro | 下の1文 | `d20de0ba…, s, f, search_path=public, pg_temp, t, f, f, 1, 1`。claude_ro は関数の EXECUTE を持たないので、関数を呼んで比べる確かめはしない |
| 翌朝 | 朝のジョブの記録 | RPC の ms、書けた行数。4列を残すコードが入った後は `own_morning` が NULL の行数も | 前の週と同じくらい、NULL 0 |

```sql
SELECT md5(p.prosrc) AS md5, p.provolatile, p.prosecdef, array_to_string(p.proconfig, ';') AS config, has_function_privilege('service_role', p.oid, 'execute') AS service_role, has_function_privilege('anon', p.oid, 'execute') AS anon, has_function_privilege('authenticated', p.oid, 'execute') AS authenticated, (SELECT count(*) FROM pg_proc WHERE proname = 'outer_alert_racer_history') AS functions, (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'outer_alert_predictions' AND column_name = 'own_morning') AS own_morning FROM pg_proc p WHERE p.oid = to_regprocedure('public.outer_alert_racer_history(integer[],date,integer)');
```

### 返りの大きさ
10人分で 38万字 → 52万字（+13万字、約35%。無作為の1組）。1朝に約80回呼ぶので、増えは1回の起動で約11〜12MB。07:40 と 08:10 の2回で、月に約0.75GB（概算）

遅い時の代案: `course` の窓を12か月から24か月へ広げる新しいキーを足し、`run_facts` を読み直さず `runs` から数える。または 10人を5人ずつ（export.js の RPC_CHUNK）

## 戻し
manifest を前の版へ戻すだけでよい。足した列と回数は、使われなければ害が無い。急いで関数も戻す時だけ、manifest を戻した後に、オーナーが SQL Editor で 230 の関数の本体を当て直す（先に当てると、4列を使う木の朝のジョブが落ちる）

## 権限と読み方の決まり
- 列は表の権限に乗るので、anon・authenticated と記事の役 article_ro から `rows` も `facts` も読める
- `rows` は級の平均へ寄せた値で、本人の成績ではない。**画面は `facts` だけを select する**（`own_morning->facts`）。**記事・投稿は `rows` を本人の1着率・3着内率として引かない**。本人の数字は `facts` の回数と期間で書く。この決まりは列の COMMENT と data-definitions.md の1行に置く
- `facts.n` は「着のついた走」の数。F・欠場・失格などで着の無い走は入らない。画面では「着のついた73走」と書く

## 当てる時
- 朝のジョブの窓（JST 07:00〜08:30）を避ける
- `lock_timeout` は3秒。取れなければ全部が戻るので、時間を置いて当て直す
- AWS の DB の切り替えの、最後の練習から最初の開催日の確認までは当てない
