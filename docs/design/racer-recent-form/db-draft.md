# 直近30走の2連対率ランキングの元の表（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を system-architect に通したうえで、人がマイグレーションの PR を作り、オーナーが db-apply で当てる。`vercel.json` の crons の行と、共通ラッパの mode を live にする作業も人の手で行う（安全の4）。
> 審査: system-architect 2026-12-17（直して進めてよい。P2 4点・P3 を本文に反映済み）。
> 依頼: オーナー 2026-12-17「推奨通りで良い。低い10人はわざわざ作らない」（取りまとめ経由）。見本と判定: `side-session-notes/local_7dd0ee68-…/form-ranking/REPORT-2026-12-16.md`。型は [racer-st-ranking/db-draft.md](../racer-st-ranking/db-draft.md) と同じ。

## 目的
「直近30走の2連対率」の順位表を出す。既定の絞り込みは A1。順位表の行は、直近30走（30走中k回）・前の1年（n走）・うち1コース走数。差の列と棒は出さない。「調子」と呼ばない（30走の2連対率の揺れの約85%は偶然、data-scientist 2026-12-16）。

画面から全選手を数えられない理由は racer-st-ranking の db-draft と同じ（run_facts は RLS で1選手ずつ、1600人分の RPC は重い）。`racer_period_stats` の拡張では作れない（期の集計で、直近N走の窓を持たない）。

## 置き場
新しい小さな表（1選手1行）＋毎朝の Vercel Cron（共通ラッパ）が RPC を登録番号の帯ごとに呼んで upsert する。racer_st_ranking と同じ型（ADR-0066 改訂1・ADR-0104 決定2）。**元は `run_facts`・`race_facts` だけ**（本体と kb の両方の時代を含む。2連対は `finish_rank <= 2`）。

## 表（案）`racer_recent_form`
率・順位は持たず、読み手の純関数が件数から出す。

| 列 | 中身 |
|---|---|
| racer_id（PK）・racer_class | 窓の最新の走の級 |
| recent_runs・recent_top2・recent_course1 | 直近 window_size 走（欠場を除く）の走数・2連対の数・1コースの走数 |
| recent_start・recent_end | その窓の最古・最新の走の日 |
| prev_runs・prev_top2 | 直近の窓より前で、recent_start から prev_days 日以内の走の数と2連対の数（「前の1年」） |
| first_run_date | その選手の run_facts の最古の日（初走から730日未満を外す線に使う） |
| window_size（30）・prev_days（365）・rule_version・last_updated・computed_at | racer_st_ranking と同じ扱い |

- RLS 有効、anon・authenticated は SELECT のみ（USING true）、書き手は service_role だけ。076 以降は既定で権限を剥がすので GRANT を明示する
- 載せる線は読み手（`src/pure/racerRecentForm.js` の定数）が決める（表は窓の事実だけ）: 直近30走がそろう（recent_runs = 30）・recent_start が今日−180日以内・prev_runs >= 90・初走から730日以上。**いずれも根拠のない目安**（REPORT §1）。**線と p_since はつながっている**（下の RPC の節）。定数を変えるときは job が出す p_since も変わる形にする
- 札は「直近30走の2連対率（当社集計）」とし、「?」に定義を書く。公式の2連対率と母数が違う（公式は S0 を出走に数えず K1・L1 は数える。ここは欠場だけを除き S0・L0 を含む。差は小さい見込み、未検証）。公式にそろえるかは official-data-spec に聞く（`finish_code` は本体の直近の日に NULL がありうる）
- first_run_date は run_facts の最古（2019-04-01）が下限。それより前に初走した選手は 2019-04-01 になるが、730日の線には効かない
- コース補正はしない（補正の有無で順位相関 0.974、REPORT）
- 使い道の限り: その日のレースが窓に入るので、レース詳細・予想の事前の判定には使わない。表の COMMENT に書く

## RPC（案）`compute_racer_recent_form(p_racer_from, p_racer_to, p_since, p_until, p_window, p_prev_days)`
- 母数の選び方は racer_st_ranking と同じ: `has_result` かつ `race_status <> 'no_race'` のレースで、欠場（finish_mark = '欠'）を除いた新しい順の p_window 走。日付は race_id の文字で絞る（索引 `run_facts_racer_race_idx`）。row_number の前に絞る
- 前の1年は `k > p_window かつ race_date > recent_start − p_prev_days`（recent_start の前の365日。recent_start の日を含め365暦日）。**p_since は job が読み手の定数から出す**（線の日数 180 ＋ prev_days 365 ＋ 余裕 15 ＝ 今日−560日。`racerStRankingJob.js` の p_since の出し方と同じ形）。線だけを緩めると prev が黙って欠けるので、定数を1か所にする。載せない選手（recent_start が線より古い）の prev は欠けうるが、読み手が外す
- マイグレーションは 235 の形にそろえる: 頭の注釈に戻しの SQL、`BEGIN; SET LOCAL lock_timeout = '10s'; … COMMIT;`、`COMMENT ON FUNCTION`
- STABLE・SECURITY INVOKER・`SET search_path = public`、service_role だけに EXECUTE（1関数1文の REVOKE・GRANT）。Node 側が登録番号の帯 100 ずつ直列に呼ぶ
- 所要は未測定（racer_st_ranking は最大の帯で 394ms。こちらは p_since が560日で約1.5倍の行を読む）。LANGUAGE sql の一般の計画を疑い、人が SQL エディタで `PREPARE`＋`SET LOCAL plan_cache_mode = force_generic_plan`＋`EXPLAIN (ANALYZE, BUFFERS) EXECUTE` を帯 4400〜4499 で測る（racer_st_ranking の db-draft と同じ手順）。4秒を超えたら plpgsql に替える（目安、根拠なし）

## Cron（案）
racer_st_ranking の節とそろえる。`RELAY_TABLES` は、racer_st_ranking の分がまだ master に無いので、2つの表を一緒に足すかを窓口が決める（`api/cron/racer-recent-form.js`・`scripts/lib/racerRecentFormJob.js`・レジストリ・`RELAY_TABLES`・UTC 21:20＝JST 06:20 と取り直し 06:50）。数える前の歯止め（`checkRunFactsCoverWindow` を until＝昨日で呼ぶ。p_since＝今日−560日は kb の時代に入り、race_entries は本体の時代だけなので kb の欠けはこの歯止めでは捕まらない。kb は手動の CLI でしか変わらず害は小さい。さらに昨日の has_result の件数と race_results の rank1 の件数をそろえる）、帯の返りが1000行に届いたら throw、返りが0ならエラー、`upsertChangedRows`（`ignoreColumns: ["last_updated"]`・`chunkColumn: "racer_id"`）も同じ。共通ラッパは最初の起動で mode='off' の行を作り、live にするのはオーナー。

## 画面の側（案、表が live になって行がそろった後）
`src/services/racerQueries*.js` に `getRacerRecentForm()`（`.range()` の輪、withCache の鍵 `racer-recent-form-v1`、0行は「まだ集計していません」）、`src/pure/racerRecentForm.js` が率と線を出す。画面は racer-st-ranking の画面と同じ部品（`InlineFetchError`・名前に `translate="no"`・「結果を保証しない」・「投票は日本国内に住む20歳以上」）。

## 適用と戻し
1. 事前（claude_ro、読み取りだけ）: `docs/reference/data-readers.md` に同じ名前が無いか。帯 4400〜4499 の所要。5人で RPC の件数と選手ページの純関数の件数が一致するか。載る人数（上の線で）。マイグレーションの番号は PR を作るときの origin/master の最大＋1
2. 書き込み: マイグレーション（人の PR）→ オーナーの db-apply → crons の行・registry・RELAY_TABLES の PR → mode を shadow で1回 → live（オーナー）→ 2回目 → 画面の PR
   - **ADR-0113 に追記1節**（racer_st_ranking の追記 2026-12-13 と同じ形）: racer_recent_form も件数だけを持ち（走ごとの値は持たない）、匿名に開く。使い道の限り（窓にその日のレースが入るので事前の判定に使わない）を同じに書く
3. 事後: anon の SELECT が true・INSERT が false。anon の RPC の EXECUTE が false。relrowsecurity が true、pg_policies が1行。行は約1,600、recent_end の最大が昨日
4. 戻し（順を守る）: ①オーナーが mode を off にする（live のまま cron の行を外すと scrape-monitor の daily_overdue が毎日通知する、`monitorAlerts.js:333`）→ ②画面を「出せない」に戻す → ③crons の行・registry・RELAY_TABLES の行を外した版が**本番に出た**ことを Vercel の SHA で確かめる（古い版は最大約12時間動き、42P01 で落ちる）→ ④DROP の前に `docs/reference/data-readers.md` と `prosrc` の ILIKE で参照を確かめる → ⑤`DROP FUNCTION` → `DROP TABLE`（行は作り直せる）

## verify（PGlite、マイグレーションの PR に足す）
マイグレーションを2回流す。`service_role` は BYPASSRLS で呼べ、anon は 42501。場面: 欠場は窓の枠を食わない／結果なし・no_race は入らない／window を超える走は前の1年に入る／前の1年の端（recent_start − 365日）／2連対は finish_rank 1・2 のみ／finish_rank が NULL（失格等）は走数に数え2連対に数えない／course が NULL。**案の SQL は PGlite で試した（下の「試した場面」）。**

## 未検証
- 公式の2連対率との母数の差（official-data-spec に聞く）
- 所要時間・載る人数・1年の基準での持ち越し（約7か月の写しでしか見ていない、REPORT）
- 本番の `run_facts.finish_rank` が NULL になる走の割合（失格・事故。走数に数える扱いでよいか）

### 試した場面（PGlite、案の SQL をそのまま2回流した）
選手1人、40日連続の走。直近30走の窓（recent_start は11番目の走の日）で recent_top2 = 15・recent_course1 = 6、前の10走で prev_runs = 10・prev_top2 = 5、first_run_date は最初の走の日。欠場・結果なし・no_race の走は、窓より新しい日に置いても数えられず窓をずらさない。service_role で呼べ、anon は permission denied。

## SQL（そのまま流せる形。窓口がマイグレーションの PR に写す）
```sql
CREATE TABLE IF NOT EXISTS public.racer_recent_form (
  racer_id        integer      PRIMARY KEY,
  racer_class     text,
  recent_runs     smallint     NOT NULL CHECK (recent_runs > 0),
  recent_top2     smallint     NOT NULL,
  recent_course1  smallint     NOT NULL,
  recent_start    date         NOT NULL,
  recent_end      date         NOT NULL,
  prev_runs       smallint     NOT NULL,
  prev_top2       smallint     NOT NULL,
  first_run_date  date         NOT NULL,
  window_size     smallint     NOT NULL,
  prev_days       smallint     NOT NULL,
  rule_version    smallint     NOT NULL,
  last_updated    date         NOT NULL,
  computed_at     timestamptz  NOT NULL DEFAULT now(),
  CHECK (recent_end >= recent_start AND recent_start >= first_run_date),
  CHECK (recent_top2 <= recent_runs AND recent_course1 <= recent_runs AND prev_top2 <= prev_runs)
);
COMMENT ON TABLE public.racer_recent_form IS
  '選手ごとの直近 window_size 走の2連対の件数と、その前 prev_days 日の件数（1選手1行）。率は持たない（src/pure が出す）。その日のレースが窓に入るので事前の判定には使わない（docs/design/racer-recent-form/db-draft.md）';
ALTER TABLE public.racer_recent_form ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS racer_recent_form_read ON public.racer_recent_form;
CREATE POLICY racer_recent_form_read ON public.racer_recent_form FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.racer_recent_form FROM anon;
REVOKE ALL ON public.racer_recent_form FROM authenticated;
GRANT SELECT ON public.racer_recent_form TO anon;
GRANT SELECT ON public.racer_recent_form TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.racer_recent_form TO service_role;

CREATE OR REPLACE FUNCTION public.compute_racer_recent_form(p_racer_from integer, p_racer_to integer, p_since date, p_until date, p_window integer, p_prev_days integer)
RETURNS TABLE (
  racer_id integer, racer_class text, recent_runs bigint, recent_top2 bigint, recent_course1 bigint,
  recent_start date, recent_end date, prev_runs bigint, prev_top2 bigint, first_run_date date
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH mine AS (
    SELECT f.racer_id, f.racer_class, f.race_date, f.course, f.finish_rank,
           row_number() OVER (PARTITION BY f.racer_id ORDER BY f.race_id DESC) AS k
      FROM run_facts f
      JOIN race_facts rf ON rf.race_id = f.race_id
     WHERE f.racer_id BETWEEN p_racer_from AND p_racer_to
       AND f.race_id >= to_char(p_since, 'YYYY-MM-DD')
       AND f.race_id < to_char(p_until + 1, 'YYYY-MM-DD')
       AND rf.has_result
       AND rf.race_status IS DISTINCT FROM 'no_race'
       AND coalesce(f.finish_mark, '') <> '欠'
  ), rec AS (
    SELECT racer_id,
           (array_agg(racer_class ORDER BY k))[1] AS racer_class,
           count(*) AS runs,
           count(*) FILTER (WHERE finish_rank <= 2) AS top2,
           count(*) FILTER (WHERE course = 1) AS c1,
           min(race_date) AS s, max(race_date) AS e
      FROM mine WHERE k <= p_window GROUP BY racer_id
  ), prv AS (
    SELECT m.racer_id, count(*) AS runs, count(*) FILTER (WHERE m.finish_rank <= 2) AS top2
      FROM mine m JOIN rec r ON r.racer_id = m.racer_id
     WHERE m.k > p_window AND m.race_date > r.s - p_prev_days
     GROUP BY m.racer_id
  )
  SELECT r.racer_id, r.racer_class, r.runs, r.top2, r.c1, r.s, r.e,
         coalesce(p.runs, 0), coalesce(p.top2, 0),
         (SELECT left(min(g.race_id), 10)::date FROM run_facts g WHERE g.racer_id = r.racer_id)
    FROM rec r LEFT JOIN prv p ON p.racer_id = r.racer_id
$$;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM anon;
REVOKE ALL ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compute_racer_recent_form(integer, integer, date, date, integer, integer) TO service_role;
```

## live にする段取り（2026-12-19 追記。racer_st_ranking と同じ流れ。表は適用済み・書き手と cron は master 済み・`scrape_job_state` は mode=off で一度も数えていない）
cron は UTC で `20 21 * * *`＝**06:20 JST**（racer_st_ranking の 06:10 の後）と `50 21 * * *`＝**06:50 JST**（06:20 が失敗・途中で打ち切りのときだけ処理する補足。処理済みなら `last_target_date` で何もしない）。どちらも `vercel.json` に入っていて合っている。mode は off（何もしない）→ shadow（数えるだけで書かない）→ live（書く）。

1. **shadow にする（オーナー。SQL エディタに1行）**
   ```sql
   update scrape_job_state set mode = 'shadow' where job = 'racer_recent_form';
   ```
   次の 06:20 JST（12/20）に1回数える。書かないので画面と表は変わらない。
2. **shadow の記録を確かめる（06:30 JST 以降。窓口が claude_ro で、読み取りだけ）**
   ```sql
   select mode, last_tick_at, last_success_at, last_target_date, consecutive_failures, last_error, last_rows_written, last_report
   from scrape_job_state where job = 'racer_recent_form';
   ```
   live にしてよい条件（全部）: `mode` が `shadow`・`last_success_at` がその日の 06:20〜06:30 JST（UTC で 21:20〜21:30。Vercel Cron の遅れは 06:20〜06:30 なら可）・`consecutive_failures` が 0・`last_error` が null・`last_report` の `racers` が約 1,600（racer_st_ranking の初回は 1,664 人。載せない人も含めた数えた人数）・`until` が前日・`since` が今日−560日（`RECENT_MAX_DAYS`180＋`PREV_DAYS`365＋15）・`written` が `racers` と同じ（shadow は書かないので「書く予定の行数」）。あわせて、関数の所要（Vercel の runtime log の duration）が `maxDuration` 300s に十分収まること（目安 120s 以内、根拠なし。帯ごとの RPC は 1回 8 秒が上限）。所要は未測定のため、この回が最初の測り。
   - 数の確かめ（db-draft の「適用と戻し」の事前確認と同じ）: 5人ほどで、`compute_racer_recent_form` の件数（`recent_runs`・`recent_top2`）と選手ページの直近30走が一致するか（窓口が claude_ro で RPC を直接呼ぶ。書かない）。
3. **live にする（オーナー。同じく1行）**
   ```sql
   update scrape_job_state set mode = 'live' where job = 'racer_recent_form';
   ```
   `last_target_date` で同じ日は処理済みとして飛ばされるので、12/20 の 06:20 に shadow が成功していれば、**最初に書く回は 12/21 の 06:20 JST**（06:50 の補足は処理済みで動かない見込み。shadow の成功が `last_target_date` に残るかは未確認。残らなければ同日の 06:50 に書かれることもある）。
4. **行が画面に出る時刻**: 12/21 の 06:20 JST に数えて、全帯を数え終えてから1回の upsert で書くので、完了は 06:21〜06:25 JST ごろ（racer_st_ranking の初回は 06:10 開始・06:11 完了。所要の見込み、未測定）。表は匿名に SELECT が開いており、画面（#5200）は表を直に読む（ブラウザのキャッシュは 0行を保存しない）ので、画面の PR が master に入って配備されていれば、書き込みの直後から行が出る。画面の配備は定時（JST 05:45・11:45・17:45）なので、**12/20 の 17:45 までに #5200 を入れておけば足りる**。入れてから行が無い間は「まだ集計していません」が出る。
5. **2回目の確かめ**: 12/22 の 06:30 JST 以降に `last_success_at`・`last_report` を再び読み、`consecutive_failures` が 0・`written` が日々の変化（走った選手の分）に収まること。
- 速い道（ST のときの流れと違う）: shadow を飛ばして今すぐ live にすると、行は 12/20 の 06:20 JST に出る（1日早い）。数えた全帯を揃えてから1回で書くので、途中で失敗しても行は書かれず（`error` で終わり、06:50 の補足が取り直す）、止めるときは mode を off にするだけ。ただし所要・人数を測る回が無くなる。racer_st_ranking と同じ流れ（shadow を1回）を推奨する。
- 止める・戻す: `update scrape_job_state set mode = 'off' where job = 'racer_recent_form';`。live のまま `vercel.json` の cron の行を外すと scrape-monitor の `daily_overdue` が毎日通知するので、先に mode を off にする。
