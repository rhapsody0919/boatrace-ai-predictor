# 未審査の案。適用の根拠にしない

# 機力指数の取得を RPC 1本にする（データのキャッシュ 段3、ADR-0116）

状態: DB の変更の案（2026-12-03）。マイグレーションのファイルはまだ作らない（AGENTS.md 安全の3）。適用はオーナーの db-apply。画面の切り替えは適用の後の別の PR。
審査: system-architect（2026-12-03、「直せば推せる」。P1・P2 は本文に入れた、§7）。
依頼: 窓口 2026-12-03（オーナーが承認した順「Firewall → 自前のバッチ → RPC → CDN の中継」の RPC の段）。設計の正本は [data-cdn-cache/design.md](../data-cdn-cache/design.md) §3 の B1・§4.4 の段3。

## 1. 目的と、今の読み

- 目的: レース詳細を開くたびに、モーターの機力指数（BOA-265）のために出走6機それぞれが生の行を読む本数を、1本にする。中継（/api/sb）に載せられる形（GET・STABLE・URL がレースごとに決まる）にする
- 今の読み（`src/services/motorQueries2.js:68` の `getMotorPowerIndex`、1機あたり）:
  1. `races` を会場・期間でページ送り（1000行ずつ、世代全体なら最大3本。会場の中で共有のキャッシュ）
  2. `race_entries` を `race_id in (最大500件) and motor_number = 機` で 1〜2本（90日。世代全体 days=null なら約2,100レースで5本）
  3. `race_results` を `race_id in (その機の走)` で 1〜2本
  4. JS の `computeMotorPowerIndex`（`src/utils/motorPowerIndex.js`）で平均
- レース詳細は6機ぶんを呼ぶ（`motorQueries3.js:210`、期間は「このレースの直前まで」BOA-557）。2・3 の id の並びはレースごとに違うので、中継の共有のキャッシュがほぼ当たらない（設計 §2.2）
- 本番の1回の表示で Supabase 直が63本（2026-12-03、唐津2R、内蔵ブラウザの Network）。うちこの読みは 12〜24本（コードからの見積もり。6機×(2〜4本)＋races）

```mermaid
flowchart LR
  subgraph 今（1機ずつ×6）
    A[races ページ送り] --> B[race_entries in 500件 × 機] --> C[race_results in 走] --> D[JS で平均]
  end
  subgraph 案（1本）
    E["rpc get_motor_power_sums(会場, 6機, 期間の始め, このレースより前)"] --> F[機ごとに 走数・2着内・3着内・選手2連率の和] --> G[JS で今と同じ形に]
  end
```

## 2. SQL の案

```sql
-- NNN: 機力指数（BOA-265）の材料を、会場・機の組でまとめて1本で返す RPC（データのキャッシュ 段3、ADR-0116）
BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE OR REPLACE FUNCTION public.get_motor_power_sums(
  p_venue_code SMALLINT,
  p_motor_numbers SMALLINT[],
  p_since DATE,
  p_before_race_id TEXT DEFAULT NULL
)
RETURNS TABLE (
  motor_number SMALLINT,
  sample_count INTEGER,
  hits2 INTEGER,
  hits3 INTEGER,
  baseline_sum NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT
    re.motor_number,
    count(*)::INTEGER AS sample_count,
    (count(*) FILTER (WHERE rr.rank1 = re.boat_number OR rr.rank2 = re.boat_number))::INTEGER AS hits2,
    (count(*) FILTER (WHERE rr.rank1 = re.boat_number OR rr.rank2 = re.boat_number OR rr.rank3 = re.boat_number))::INTEGER AS hits3,
    sum(re.global_2rate) AS baseline_sum
  FROM public.races r
  JOIN public.race_entries re ON re.race_id = r.race_id
  JOIN public.race_results rr ON rr.race_id = r.race_id
  WHERE r.venue_code = p_venue_code
    AND r.race_date >= p_since
    AND (p_before_race_id IS NULL OR (
      r.race_date <= left(p_before_race_id, 10)::DATE
      AND r.race_id::TEXT < p_before_race_id COLLATE "C"
    ))
    AND re.motor_number = ANY (p_motor_numbers)
    AND re.global_2rate IS NOT NULL
  GROUP BY re.motor_number
  ORDER BY re.motor_number
$$;

REVOKE ALL ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO service_role;

COMMIT;
```

### 今の JS と同じ値になる理由（1つずつ）

| 今の JS | SQL |
|---|---|
| races を `venue_code = 会場`・`race_date >= since`・`race_date <= beforeRaceId の日`（無ければ 9999-12-31）で読む（`fetchRacesForVenueSince`） | `r.venue_code`・`r.race_date >= p_since`・`r.race_date <= left(p_before_race_id, 10)` |
| `race_id < beforeRaceId`（JS の文字列の比較＝UTF-16 の順。race_id は ASCII なのでバイトの順と同じ） | `r.race_id::TEXT < p_before_race_id COLLATE "C"`（203 と同じ） |
| race_entries を `race_id in (races) and motor_number = 機` | `JOIN race_entries ... re.motor_number = ANY (p_motor_numbers)` |
| 結果の行が無い走は数えない（`resultByRaceId.get` が無ければ飛ばす） | `JOIN race_results`（内部結合） |
| `global_2rate === null` は数えない | `re.global_2rate IS NOT NULL` |
| 2着内 = `rank1 === 艇番 \|\| rank2 === 艇番`、3着内 = それか `rank3 === 艇番` | 同じ（rank1〜3 は NOT NULL、smallint 同士の比較） |
| `power_index` = 残差（2着内なら100、外なら0 − global_2rate）の平均 | 画面で `(100 × hits2 − baseline_sum) ÷ sample_count`（代数的に同じ。浮動小数の丸めの差は 1e-12 程度で、表示は小数1桁） |
| `actual_rate2` = hits2 ÷ 走 × 100、`actual_rate3` 同様、`avg_baseline_rate2` = 和 ÷ 走 | 画面で同じ式 |
| 走が0なら null | 行を返さない（画面は null） |

- `p_before_race_id` は完全な race_id のほか、日付だけ（`YYYY-MM-DD`、`motorQueries2.js:232` の節の初日）でも来る。`left(…,10)::DATE` と `race_id < 'YYYY-MM-DD'` でどちらも今の JS と同じに動く
- includeTarget（race_id <=、BOA-1297）には対応しない。includeTarget を使う呼び手（getMotorUsageHistory 等）には流用しない
- race_status（no_race 等）は今の JS も見ていない。同じにするため SQL でも見ない（直すなら別の票。§6）
- 期間の始め（`motorWindowFrom`：使用開始日で切り詰め、使用開始日が不明なら集計しない）は今までどおり画面で決めて `p_since` に渡す。`generation_unknown`・`clipped_by_generation` の出し方は変えない

## 3. 量と重さ

- 1回のレース詳細で、機力指数の読みが 12〜24本 → 1本（見積もり）。中継に載せると、同じレースの2人目からは0本
- 応答は最大6行（今は race_entries・race_results の生の行で、1機 数十〜数百行）
- 引き方: races の索引 `idx_races_venue`・`idx_races_date_venue` で会場・期間（世代全体で最大 約2,100行）、race_entries は主キーの先頭 race_id（`idx_entries_race`）、race_results は主キー。motor_number の索引は無いが、race_id で引いた後の絞りなので要らない見込み（本番の EXPLAIN は適用後の確認に入れる）

## 4. 試験（マイグレーションの PR で足す）

- `scripts/maintenance/verify-motor-power-sums-rpc.js`（PGlite。`verify-racer-scoped-race-rpc.js` と同じ形）: 同じ表の行から「今の JS の読み（races→entries→results→computeMotorPowerIndex）」と「RPC＋画面の式」が同じ値になることを、次の組で確かめる
  - beforeRaceId あり（同じ日のそれより後のレース・そのレース自身が入らない）／なし
  - 結果の行の無い走、global_2rate が null の走、3着だけの走、機が1走も無い（行を返さない）
  - 期間の始めの日の境目、会場違い・同じ番号の別の会場のモーターを混ぜない、p_before_race_id が日付だけ
  - 浮動小数は許容幅（1e-9）で比べる。新しい式は numeric で足すので今の JS より誤差が小さいが、厳密には同じにならない（`raceIndicatorsRowDefs.jsx:255` の `powerIndex > 0` のように符号で印を分ける所は、ちょうど0の近くで変わりうる）
- 画面の切り替えの PR では、`getMotorPowerIndex` の結果の形が変わらないことを同じ verify で見る

## 5. 適用と戻し

- マイグレーションの PR で一緒に: `scripts/maintenance/check-anon-access.js` の ANON_RPCS に `get_motor_power_sums` を1行（足さないと「想定外の anon の関数」と出る）
- 適用前の確認（読み取り）: `SELECT count(*) FROM pg_proc WHERE proname = 'get_motor_power_sums' AND pronamespace = 'public'::regnamespace;` 期待 0
- 適用後の確認（読み取り。会場・機・日は例）:
  - `SELECT * FROM public.get_motor_power_sums(23::smallint, ARRAY[55,14,47]::smallint[], '2026-09-04', '2026-12-03-23-02');` 期待: 機ごとに1行、sample_count が0より大きい
  - 同じ機・期間で手で結合した件数と sample_count が同じ:
    `SELECT count(*) FROM races r JOIN race_entries re ON re.race_id = r.race_id JOIN race_results rr ON rr.race_id = r.race_id WHERE r.venue_code = 23 AND r.race_date >= '2026-09-04' AND r.race_date <= '2026-12-03' AND r.race_id < '2026-12-03-23-02' COLLATE "C" AND re.motor_number = 55 AND re.global_2rate IS NOT NULL;`
  - 重さ: `SET search_path` 付きの SQL 関数はインライン化されず、`EXPLAIN SELECT * FROM get_motor_power_sums(…)` は Function Scan しか出さない。本文の SELECT を `PREPARE q(smallint, smallint[], date, text) AS …` にして、`SET plan_cache_mode = force_generic_plan;` の下で `EXPLAIN (ANALYZE, BUFFERS) EXECUTE q(…)` を、90日と世代全体（使用開始日から）の2組で取る。期待: race_entries・race_results に Seq Scan が無く、anon の statement_timeout（3秒、`docs/knowledge/db-operations.md`）より十分短い（50ms 前後、目安・根拠なし）。PG17 で一般の計画になるかは未検証なので、この形で両方を見る
  - `SELECT has_function_privilege('anon', 'public.get_motor_power_sums(smallint, smallint[], date, text)', 'EXECUTE');` 期待 true
  - `SELECT p.provolatile, p.prosecdef, p.proconfig FROM pg_proc p WHERE p.proname = 'get_motor_power_sums' AND p.pronamespace = 'public'::regnamespace;` 期待 1行だけ（重なりが無い）・s・false・{"search_path=public, pg_temp"}。将来引数の形を変えるときは先に DROP する（CREATE OR REPLACE で引数を変えると重なりができ、GET の解決があいまい＝PGRST203）
  - E2E の録画の撮り直し（e2e-rerecord。撮り直すまで画面の切り替えの PR の E2E はこの RPC を本番へ素通しする。203 と同じ）
  - PGRST202 のままなら `NOTIFY pgrst, 'reload schema';`（オーナーが SQL Editor で）
- 戻し方: `DROP FUNCTION IF EXISTS public.get_motor_power_sums(smallint, smallint[], date, text);`（画面は今の読みに落ちる。表・データは変えない）
- 適用の順: 関数が先、画面の切り替えが後。画面は関数が無い（PGRST202・42883・権限なし）とき今の読みに落ちる形にする（203 と同じ）

## 6. 画面の切り替え（適用の後の別の PR）

- `getRaceMotorBreakdown`（`motorQueries3.js:210`）の6機の `getMotorPowerIndex` を、まとめ読みの関数1本（`get_motor_power_sums` を1回）に替える
- **前検の列も同じまとめ読みを通す**: `getRaceMotorFreshness`（`motorQueries2.js:207-209`）は今、出走表と同じキャッシュのキーで6機を呼び、withCache の取り込みの重複の省き（`core.js:225`）で1回にまとまっている。出走表だけ替えると前検の列から機ごとの RPC が6本増える。まとめ読みの結果で機ごとのキャッシュを埋めるか、前検の列もまとめ読みを呼ぶ。節の初日より前の走数（`:232-236`、beforeRaceId が日付だけ）の6本も同じまとめ読み（6機・別の p_before_race_id）で1本にする
- 他の呼び手（選手ページ `motorQueries7.js:104`、モータのタブ `motorConditionLoad.js:241`）は、`getMotorPowerIndex` の中を同じ RPC（機1つ）に替えるだけで形は変えない
- **GET は包みで付ける**（設計 §4.2・ADR-0116 決定4。Queries は変えない）: `src/pure/relayFetch.js` に RPC の道を足し、許可の関数の POST を GET に書き換える。その時
  - **null の引数は鍵ごと外す**（postgrest-js 2.89 は GET の引数の null を「null」の文字列で送る＝`node_modules/@supabase/postgrest-js/dist/index.mjs:1196`。`p_before_race_id=null` が `left('null',10)::DATE` で 22007 になり、関数が無い時の落ち先にも当たらず画面が取得失敗になる）
  - 配列は昇順に並べ、motor_number が null の機は除いて送る（CDN のキーは URL だけ）。null の機の結果は null（今の JS の `.eq("motor_number", null)` の振る舞いは未検証なので、試験で決めた形を固定する）
- 中継（`api/_lib/sbRelay.js` の `RELAY_RPCS`）に `get_motor_power_sums` を足す。区分は「当日の出走表」（120秒。当日の結果が入ると値が変わる）。過去の判定は `p_before_race_id` の完全な race_id と日付だけの形の両方を受ける（今の `RACE_ID` は完全な形にしか当たらない）
- 試験: 上の PGlite の verify と、`verify-sb-relay.js`・`verify-sb-relay-fetch.js` に RPC の GET の組（null の鍵が URL に無い、配列の並び、日付だけの過去の判定）
- 今の読みは関数が無い時の落ち先として残す。その間、既存の verify 5本（verify-motor-power-shared・motor-window-generation・race-motor-breakdown・motor-tab-readability・rank-data-screen-parity）は偽の supabase（`verifyData/fakeServiceSupabase.js`）が RPC を PGRST202 にするので今の読みを試し続ける。RPC の道は新しい PGlite の verify が見る。今の読みを消すときは guard_weakening（AGENTS 安全4）を通す
- 範囲外で気づいたこと（直さない）: 機力指数は race_status が no_race の走（全勝式が不成立）も結果の行があれば数えている。数えるべきかは公式の扱いと合わせて別の票で決める

## 7. 審査の指摘と対応（system-architect、2026-12-03）

| 指摘 | 重さ | 対応 |
|---|---|---|
| GET で null の引数が「null」の文字列になる | P1 | §6 の包みで鍵ごと外す・試験の組 |
| 関数の EXPLAIN では中の引き方が見えない | P2 | §5 を PREPARE＋force_generic_plan の2組に |
| 前検の列が重複の省きを失う | P2 | §6 で前検の列・節の初日より前もまとめ読みに |
| GET を付ける場所が設計と食い違う | P2 | §6 で包みに寄せ、relayFetch に RPC の道 |
| 配列の並び・null の機 | P2 | §6 |
| 日付だけの p_before_race_id と中継の過去の判定 | P2 | §2 の注・§6 |
| check-anon-access・録画の撮り直し・既存の verify の扱い | P2 | §5・§6 |
| 浮動小数の許容幅・ORDER BY・本数の見積もり・重なりの確認・includeTarget・手で結合の SQL | P3 | §2・§4・§5 |
