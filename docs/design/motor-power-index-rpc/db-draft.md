# 未審査の案。適用の根拠にしない

# 機力指数の取得を RPC 1本にする（データのキャッシュ 段3、ADR-0116）

状態: DB の変更の案（2026-12-03）。マイグレーションのファイルはまだ作らない（AGENTS.md 安全の3）。適用はオーナーの db-apply。画面の切り替えは適用の後の別の PR。
依頼: 窓口 2026-12-03（オーナーが承認した順「Firewall → 自前のバッチ → RPC → CDN の中継」の RPC の段）。設計の正本は [data-cdn-cache/design.md](../data-cdn-cache/design.md) §3 の B1・§4.4 の段3。

## 1. 目的と、今の読み

- 目的: レース詳細を開くたびに、モーターの機力指数（BOA-265）のために出走6機それぞれが生の行を読む本数を、1本にする。中継（/api/sb）に載せられる形（GET・STABLE・URL がレースごとに決まる）にする
- 今の読み（`src/services/motorQueries2.js:68` の `getMotorPowerIndex`、1機あたり）:
  1. `races` を会場・期間でページ送り（1000行ずつ、世代全体なら最大3本。会場の中で共有のキャッシュ）
  2. `race_entries` を `race_id in (最大500件) and motor_number = 機` で 1〜2本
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
  - 期間の始めの日の境目、会場違い・同じ番号の別の会場のモーターを混ぜない
- 画面の切り替えの PR では、`getMotorPowerIndex` の結果の形が変わらないことを同じ verify で見る

## 5. 適用と戻し

- 適用前の確認（読み取り）: `SELECT count(*) FROM pg_proc WHERE proname = 'get_motor_power_sums';` 期待 0
- 適用後の確認（読み取り。会場・機・日は例）:
  - `SELECT * FROM public.get_motor_power_sums(23::smallint, ARRAY[55,14,47]::smallint[], '2026-09-04', '2026-12-03-23-02');` 期待: 機ごとに1行、sample_count が0より大きい
  - 同じ機・期間で、`race_entries` と `race_results` を手で結合した件数と sample_count が同じ
  - `EXPLAIN (ANALYZE, BUFFERS)` で race_entries・race_results に Seq Scan が無いこと。50ms 前後より短い（目安・根拠なし）
  - `SELECT has_function_privilege('anon', 'public.get_motor_power_sums(smallint, smallint[], date, text)', 'EXECUTE');` 期待 true
  - `SELECT p.provolatile, p.prosecdef, p.proconfig FROM pg_proc p WHERE p.proname = 'get_motor_power_sums';` 期待 s・false・{"search_path=public, pg_temp"}
  - PGRST202 のままなら `NOTIFY pgrst, 'reload schema';`（オーナーが SQL Editor で）
- 戻し方: `DROP FUNCTION IF EXISTS public.get_motor_power_sums(smallint, smallint[], date, text);`（画面は今の読みに落ちる。表・データは変えない）
- 適用の順: 関数が先、画面の切り替えが後。画面は関数が無い（PGRST202・42883・権限なし）とき今の読みに落ちる形にする（203 と同じ）

## 6. 画面の切り替え（適用の後の別の PR）

- `getRaceMotorBreakdown`（`motorQueries3.js:210`）の6機の `getMotorPowerIndex` を、1本の `get_motor_power_sums`（GET、`{get: true}`）に替える。他の呼び手（選手ページ `motorQueries7.js:104`、モータのタブ `motorConditionLoad.js:241`、新しいモーターの列 `motorQueries2.js:208・232`）は、`getMotorPowerIndex` の中を同じ RPC（機1つ）に替えるだけで形は変えない
- 中継（`api/_lib/sbRelay.js` の `RELAY_RPCS`・`src/pure/relayFetch.js`）に `get_motor_power_sums` を足す。区分は「当日の出走表」（120秒。当日の結果が入ると値が変わる）。`p_before_race_id` が今日より前のレースなら過去の TTL にするため、中継の過去の判定に `p_before_race_id` を足す
- 試験: 上の PGlite の verify と、`verify-sb-relay.js`・`verify-sb-relay-fetch.js` に RPC の GET の組
- 範囲外で気づいたこと（直さない）: 機力指数は race_status が no_race の走（全勝式が不成立）も結果の行があれば数えている。数えるべきかは公式の扱いと合わせて別の票で決める
