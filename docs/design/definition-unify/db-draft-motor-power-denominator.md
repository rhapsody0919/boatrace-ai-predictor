# 未審査の案。適用の根拠にしない

# 機力指数（B）の分母を、使用履歴・進入コース別と同じ数え方にする（E-17）

状態: DB の変更の案（2026-12-07）。マイグレーションのファイルは作らない（AGENTS.md 安全の3）。適用はオーナーの db-apply。
審査: system-architect（2026-12-07、「直せば推す」。P1 2件・P2 4件・P3 2件は本文に入れた、§8）。
依頼: 部品化 E-17（definition-unify `inventory.md` §1.3「B・D・E・F の自社の分母を1つの数え方にそろえる」、オーナー承認 2026-12-07）。
前提: D（使用履歴の節ごとの2連率）は枝 `claude/e17-motor-usage-denominator` で E・F と同じ数え方にした（`isUsableRaceResult` と `courseOfBoat` の1〜6。JS だけで済む）。B は本番の RPC `get_motor_power_sums`（マイグレーション 221）と JS の読みが同じ走を数えることを `verify-motor-power-sums-rpc.js` が守るので、JS だけ変えると食い違う。この案は B の RPC と JS を同時にそろえる手順。

## 1. 今の数え方の違い

| 記号 | 画面 | 分母（今） | 2着以内 |
|---|---|---|---|
| B | 機力指数・モーター2連率（自社）・選手ページの機力指数・番付 | 結果の行があり、選手の global_2rate がある走。**不成立（race_status='no_race'）も欠場も数える** | 生の rank1・rank2 |
| D | 使用履歴の節ごと | 結果の出たレース（不成立を除く）で進入コースが1〜6の走（E-17 の後） | 生の rank |
| E・F | 進入コース別・選手×コース | 同じ（`isUsableRaceResult` と `courseOfBoat` の1〜6、`motorQueries5.js:130・262`） | `isPlaceHit`（生の rank1・rank2） |

`courseOfBoat`（`src/services/motorQueries.js:45`）は、その艇の `actual_course_N` が NULL でなければそれ、6艇とも NULL（実進入の取り込みの前の古いレース）なら艇番をコースとみなす。

B を読む道は2つある: レース詳細の `getMotorPowerIndexes`（RPC）と、JS の `computeMotorPowerIndex` を通すモーター調子（`motorConditionLoad.js:242`）・選手ページ（`motorQueries7.js:104`）・番付（`scripts/sns/rank-data.js:60`）。

## 2. そろえる数え方（B を D・E・F に寄せる）

分母 = 次をすべて満たす走:
1. 結果の行があり、不成立でなく（`race_status IS DISTINCT FROM 'no_race'`）、rank1 がある。`isUsableRaceResult`（`src/utils/raceResultUsable.js`）と同じ（2026-12-07 に照らした。中止は結果の行が無いか rank1 が無いのでここで外れる）
2. 進入コースが1〜6（その艇の `actual_course_N`、6艇とも NULL なら艇番）＝欠場を外す。範囲外の値も外す（`actual_course` と `race_entries.boat_number` に CHECK が無い、063・001）
3. 選手の global_2rate がある（機力指数の残差に要る）

2着以内は今のまま生の rank1・rank2。

### 2.1 今回入れないもの（理由と次の票）

- **2連率の分母から「global_2rate がある」を外す**（inventory §1.3 の推し。新人の走を落とす偏り）: 戻り値に `sample_count_all・hits2_all・hits3_all` を足すことになり、RETURNS TABLE は CREATE OR REPLACE では変えられない（DROP＋CREATE と PostgREST の再読込 `NOTIFY pgrst` が要る）。今回まとめるかは **オーナーの判断**（まとめれば RPC に手を入れるのは1回で済む。分ければ今回は本文の差し替えだけで、出ている版と両立しやすい）
- **返還艇を2着に数えない**（`placedRanks`、BOA-579）: 完走が3艇未満のレースで rank1〜3 に返還艇が入る件（全体で43件、BOA-576）。JS の読みに `refund_boats` を足すと e2e の録画の URL が変わる。§5 の録画の撮り直しと同時なら入れられる
- 公式の数え方（選手責任外の失格 S0 を分母に数えない）: 公式サイトに説明が無く、見分ける列が無い

## 3. RPC の案（221 の本文を差し替える新しいマイグレーション NNN）

```sql
-- NNN: 機力指数の分母から不成立・欠場を外す（E-17、docs/design/definition-unify/db-draft-motor-power-denominator.md）
-- 戻し: 221 の本文を写した新しい番号のファイルを db-apply で流す（221 の頭の DROP は差し替えの戻しには使わない）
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
    -- E-17: 不成立と欠場を外す（isUsableRaceResult・courseOfBoat の1〜6 と同じ）
    AND rr.race_status IS DISTINCT FROM 'no_race'
    AND rr.rank1 IS NOT NULL -- 001 で NOT NULL。JS と並べて読むために書く
    AND (
      CASE re.boat_number
        WHEN 1 THEN rr.actual_course_1 WHEN 2 THEN rr.actual_course_2 WHEN 3 THEN rr.actual_course_3
        WHEN 4 THEN rr.actual_course_4 WHEN 5 THEN rr.actual_course_5 WHEN 6 THEN rr.actual_course_6
      END BETWEEN 1 AND 6
      OR (
        num_nonnulls(rr.actual_course_1, rr.actual_course_2, rr.actual_course_3,
                     rr.actual_course_4, rr.actual_course_5, rr.actual_course_6) = 0
        AND re.boat_number BETWEEN 1 AND 6
      )
    )
  GROUP BY re.motor_number
  ORDER BY re.motor_number
$$;

-- CREATE OR REPLACE は持ち主と権限を残すが、SET・STABLE・SECURITY は書いた定義で置き換わるので 221 と同じに書く。
-- 権限も 221 と同じ形で書き直す（1関数1文、verify-migration-rls）
REVOKE ALL ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_motor_power_sums(SMALLINT, SMALLINT[], DATE, TEXT) TO service_role;

COMMIT;
```

引数の名・型・既定値と戻り値の形が 221 と同じなので、OR REPLACE で通り、多重定義（PGRST203）もできず、PostgREST の再読込も要らない。出ている古い版も同じ形を読む（値が変わるだけ）。

## 4. 1つの PR にまとめる物（審査 P1）

マイグレーションと JS と試験を分けると、verify が 221 を見たまま新しい SQL を試さずに入るか、新しい SQL を指して古い JS と値が合わず CI が落ちる。次を1つの PR にする:

1. `docs/db-migration/NNN_motor_power_sums_usable.sql`（§3）
2. `src/utils/motorPowerIndex.js` の `computeMotorPowerIndex`: `isUsableRaceResult(result)` と `courseOfBoat` の1〜6 を満たさない走を数えない。行に `race_status` か `actual_course_1` の鍵が無ければ throw する（読み足し忘れを試験で落とす。列が無いと race_status は「不成立でない」、actual_course は「6艇とも NULL」になり黙って絞らない）
3. 読み手の select を全部直す: `src/services/motorQueries2.js:126`（RPC が使えないときの読み）と `scripts/sns/rankDataMotor.js:66`（番付）に `race_status, actual_course_1〜6` を足す。他に `computeMotorPowerIndex`・`computeVenueMotorPowerIndexes` を呼ぶ読み手が無いか、PR を作るときに grep し直す
4. 画面のキャッシュの版を上げる: `motor-power-index-v3-…`（`motorQueries2.js:73`）→ v4、`motor-power-indexes-v1-…`（`:188`）→ v2（過去のレースは localStorage に7日残る、`core.js:21`）
5. 新しい verify（prSize の線の外）: NNN を PGlite に流し、不成立・欠場・6艇とも NULL の古いレース・race_status NULL・範囲外のコースを入れた世界で、RPC と JS が同じ走を数えることを見る。PGlite の `race_results` に `race_status`・`actual_course_1〜6` の列を足す（今の `verify-motor-power-sums-rpc.js:27` は rank1〜3 だけ）
6. 古い `verify-motor-power-sums-rpc.js`（`verifyData/motor-power-sums-sql.js` が 221 を名前で読む）は、不成立・欠場の行を持たないのでそのまま通る。本番の関数でなくなるので、後で NNN へ向けるか消す（緩める変更ではない）

e2e の録画: select の列が変わると `race_results` の要求の URL が変わる。モーターの機力指数を開く spec の録画を撮り直す（本番の読み取りなので人の手）。撮り直すまで CI は本番へ素通しする。

## 5. 試験・適用・戻し

**適用前（読み取り、人）**
1. `SELECT md5(prosrc), proconfig, proacl, provolatile, prosecdef FROM pg_proc WHERE proname='get_motor_power_sums' AND pronamespace='public'::regnamespace;` — 期待: 1行。md5 は 221 の本文から手元で計算した `23905ddf4aeaa1aa3e9abe1e1e0c1669`（本番とは未照合）。proacl を控える
2. 影響: 会場ごと・90日で、外れる走（no_race と、欠場＝一部だけ NULL）の数と、機ごとの sample_count の差
3. 異常と遅れ: `actual_course_N NOT BETWEEN 1 AND 6` の件数（期待 0）。直近7日に結果があるのに6艇とも NULL のレースの数（K ファイルの遅れ。遅れの間は欠場も艇番に落ちて数え、入った後で外れる）
4. 221 の EXPLAIN（PREPARE＋force_generic_plan、90日と世代全体）を基準に取る

**適用**: §4 の PR をマージ → 定時の配備（05:45・11:45・17:45、ADR-0106）の少し前にオーナーが db-apply → 配備。RPC を先に適用するとレース詳細だけ新しい数え方になり、配備まで同じ機の値が画面の間でずれる。この順で数十分に縮める（値の差は小さく、壊れはしない）

**適用後（読み取り、人）**
- md5(prosrc) が NNN の本文の md5 と一致し1行だけ。proconfig が `{"search_path=public, pg_temp"}`、proacl が適用前と同じ。`has_function_privilege('anon', 'public.get_motor_power_sums(smallint, smallint[], date, text)', 'EXECUTE')` が true
- 同じ引数で sample_count が適用前以下。新しい条件で手で結合した件数と一致する
- EXPLAIN を2組取り直し、基準と比べて Seq Scan が無いこと、anon の 3秒より十分短いこと
- e2e の録画を撮り直す

**戻し**: 221 の本文を写した新しい番号のファイルを db-apply で流す（台帳 APPLIED.md の順を崩さない）。表・データは変えない。

## 6. CDN

中継の `RELAY_RPCS` は空（`api/_lib/sbRelay.js:35`）で、この RPC は今は CDN に載っていない。古い応答が残る心配は無い。

## 7. 値の変わり方（未検証）

欠場・不成立の走が分母から抜けるので、その走が多い機ほど 2連率と機力指数が少し上がる（欠場は「2着以内でない・残差 −global_2rate」として数えられていた）。会場ごとの差は §5 の適用前 2 で測る。

## 8. 審査の指摘と反映（system-architect 2026-12-07）

| 重さ | 指摘 | 反映 |
|---|---|---|
| P1 | JS の読み手の select が足りない（番付 `rankDataMotor.js:66`） | §4 の 2・3 |
| P1 | マイグレーション・JS・試験を分けると新しい SQL が試されない | §4（1つの PR） |
| P2 | localStorage のキャッシュの版 | §4 の 4 |
| P2 | コースの範囲（1〜6）が SQL と JS で違う | §2 の 2、§3 |
| P2 | global_2rate の条件を残す理由が無い | §2.1（オーナーの判断） |
| P2 | 事前・事後の期待値が無い | §5 |
| P3 | 戻し方が台帳の順を崩す | §3 の頭・§5 |
| P3 | `rank1 IS NOT NULL` は冗長 | 注釈を付けて残した |
