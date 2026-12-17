# 決まり手別の1着率ランキング（まくり・まくり差し・差し）の元の列（DB の変更の案）

> **未審査の案。適用の根拠にしない。** マイグレーションは作り手が作らない（AGENTS.md 安全の3）。この案を system-architect に通したうえで、人がマイグレーションの PR を作り、オーナーが db-apply で当てる。
> 審査: system-architect 2026-12-17（そのままは危険。P1 2点＝書き手の検査を出す順と戻しの順を直せば A で進めてよい。反映済み）。
> 依頼: オーナー 2026-12-17（取りまとめ経由）「決まり手は案D。まくり（2〜5コース）・まくり差し（3〜5）・差し（2〜4）の3つを並べる。逃げは1コースの1着率の全国順位へリンク。抜きは作らない。既存の `racer_course_technique_stats` に列を足す案を審査に出す」。判定と見本: `side-session-notes/local_7dd0ee68-…/form-ranking/REPORT-2026-12-16.md` §2。

## 目的
決まり手別の「その決まり手で1着になった率」を、選手の全国順位で3列に並べる（上位だけ。低い側の一覧は作らない）。

- 分子: そのコース群に入った走のうち、その決まり手で1着になった走（`rank1 = 自分の艇` かつ `winning_technique` が一致）
- 母数: そのコース群の走（実際の進入コースで数える。枠番でない）
- 直近365日の窓で、コース群で90走以上の選手だけを載せる。**90走・365日は目安（根拠なし）**。信頼性は90走で 0.64（まくり）・0.58（まくり差し）・0.49（差し）（data-scientist、公式 K・B の写し）
- 素の率で出す（O−E や縮めた値と順位は Spearman 0.99）。偶然の幅の帯は出さず、全国平均の縦線・率・k/n だけ（決定 3、§14）

## 置き場の比較
| 案 | 判定 | 理由 |
|---|---|---|
| A 既存 `racer_course_technique_stats` に365日の窓の4列を足す | **オーナーの指示。推す** | 選手×実進入コース（1〜6）の行がすでにあり、読み手がコース群を足し合わせるだけ。新しい表・Cron・RPC が要らない。日次の書き手（`scripts/daily/update-racer-course-technique-stats.js`）と検証の枠も既存 |
| B `run_facts`＋`race_facts.technique` から、racer_recent_form と同じ型の新しい表 | 代案 | kb の時代も含められ、帯で呼ぶので8秒の打ち切りに強い。表・RPC・Cron が増える。A の日次の計算が遅いと分かったときの退路 |

### A の限り（審査で見てほしい点）
- この表の元は `races`・`race_results`・`race_entries`（本体）。run_facts の kb の時代（〜2025-12-02）は入らない。直近365日の窓は今日から数えて本体の範囲に収まる見込みだが、**`races` の最古の日は 2025-12-02（59,184 レース。窓口の本番の読み取り、2026-12-17）**。直近365日の窓（2025-12-17〜）は本体の範囲に収まる。窓は実際には「今日−365日〜昨日」（進入の値は K の同期の後に入り、13:00 に回る）。母数は `winning_technique` と `actual_course_1` が入ったレースだけで、K の同期が欠けた日は分子と母数の両方から落ちる（率はずれず n が小さくなる。「?」に書く）
- 計算は全表1回の関数（帯に分けない）。足す4列は既存の FILTER 式と同じ型で、行数も同じ。所要の増えは小さい見込みだが**未測定**
- 行は「地力窓（全期間）に走のある選手×コース」。365日に走が無い行は runs_365 = 0 で、読み手が外す
- 当てた直後から次の 13:00 の実行までは全行が runs_365 = 0。読み手は全行0を「まだ集計していません」にする
- 値は毎日の窓のずれで全行が変わりうる（`last_updated` を除いた比較で書く既存の仕組みのまま。書く行は約9,000）

## 列（案）
`racer_course_technique_stats` に4列。すべて `INTEGER NOT NULL DEFAULT 0`（既存行は0で埋まり、次の日次で正しい値になる）。

| 列 | 中身 |
|---|---|
| runs_365 | 今日（JST）−365日以降の、そのコースへの進入走数 |
| makuri_365 | そのうち、まくりで1着になった回数 |
| makurizashi_365 | まくり差しで1着になった回数 |
| sashi_365 | 差しで1着になった回数 |

- 追加の直後に `ALTER COLUMN … DROP DEFAULT`（既定値を残すと、将来この列を省いた書き手が黙って0を書く。外せば NOT NULL で落ちる。既存行は0のまま）。`SET LOCAL lock_timeout = '10s'` を付ける
- CHECK: `makuri_365 + makurizashi_365 + sashi_365 <= runs_365`、`runs_365 <= runs`（決まり手は互いに排他）
- 抜きは足さない（オーナー決定 2026-12-17、ランキングにしない）。逃げ・逃がしは既存の列で足りる（逃げは1コースの `nige_*`）
- 読み手のコース群の足し合わせ: まくり＝コース2〜5、まくり差し＝3〜5、差し＝2〜4。分子はその群の行の `*_365` の和、母数は `runs_365` の和。**1コースの決まり手は定義上ない**ので群に入れない

## 関数の変更（案）
戻り値の列を足すので `CREATE OR REPLACE` は使えない（出力列は変えられない）。`DROP FUNCTION` → `CREATE`（**`CREATE` の文に `SET search_path = public, pg_temp` を書く**。ALTER の後付けにしない）→ `REVOKE`（関数の既定の権限は 076 では剥がれておらず、作り直すと PUBLIC・anon・authenticated に EXECUTE が付き直す。毎回 REVOKE が要る）→ COMMENT を付け直す。全部1つのトランザクションに入れる。
- **事前に本番の `md5(prosrc)` が 187 の注釈の `1326878b43067b711178bde03ed807e0` と一致することを claude_ro で確かめる**。違えば止める（098 の後に本文が変わっている）
- DROP の前に `prosrc` の ILIKE で参照を確かめる（LANGUAGE sql の本文は pg_depend に出ない。repo の中で呼ぶのは書き手1つだけ）本文は 098 の `compute_racer_course_technique_stats` を写し、次の3か所だけ足す。

```sql
-- (1) RETURNS TABLE の末尾に
  runs_365 INTEGER, makuri_365 INTEGER, makurizashi_365 INTEGER, sashi_365 INTEGER
-- (2) cutoff に
cutoff AS (SELECT ((now() AT TIME ZONE 'Asia/Tokyo')::date - 90) AS d90,
                  ((now() AT TIME ZONE 'Asia/Tokyo')::date - 365) AS d365)
-- (3) 最後の SELECT の末尾に
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = 'まくり' AND w2.is_self_win)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = 'まくり差し' AND w2.is_self_win)::INTEGER,
  COUNT(*) FILTER (WHERE w2.race_date >= c.d365 AND w2.winning_technique = '差し' AND w2.is_self_win)::INTEGER
```

- `winning_technique` の文字列（'まくり差し'・'差し'）は `src/pure/techniqueNames.js` の表記と同じ。**本番の値は確かめ済み**（窓口、claude_ro の読み取りだけ、2026-12-17 22時台）: 逃げ 31038・まくり 9201・差し 7147・まくり差し 6962・抜き 3646・恵まれ 482・NULL 8・逃げ抜き 1。'まくり'・'まくり差し'・'差し' の表記は案と一致。NULL 8 件と「逃げ抜き」1 件はどの分子にも入らず害は無い見込み。**全体の件数と分子の和を突き合わせる確かめは、この9件ぶんずれうる**ので、式は「全体 − NULL − 逃げ抜き（の走数ぶん）」で照らす
- `REVOKE ALL … FROM PUBLIC, anon, authenticated`。`GRANT EXECUTE … TO service_role` は 098 に無いが、明示しても害は無いので足す

## 日次の書き手の変更（案）
- **出す順: マイグレーションの適用の後**（P1）。新しい検査を持つ書き手が先に出ると、列が無い戻り値で `undefined <= n` が偽になり、毎日 consistencyError で落ちる（`update-racer-course-technique-stats.js:177-197`・`378-383`。ADR-0106 のもとで定時のデプロイとマイグレーションの順は決まらない）。今の書き手は、マイグレーションの後なら新しい4列をそのまま upsert に渡せる（検査を足さなくても通る）ので、マイグレーションを先にすれば安全。検査はキーが無いときは飛ばす形にもする
- `scripts/daily/update-racer-course-technique-stats.js` の `racerValueProblems` に: `runs_365 <= runs`、3つの決まり手の和が `runs_365` 以下、`runs_365 = 0` のとき3つとも0
- 書き込みは戻り値の行をそのまま渡すので、列の追加だけで upsert に載る（`ignoreColumns: ["last_updated"]` は変えない）
- 書き手の PR に、逃げ（1コース）・まくり・まくり差し・差しの件数が `src/pure/winningTechniques.js` 側の定義と合うことの試験

## 画面の側（案、列が live になって値が入った後）
- `src/services/racerQueries*.js` に `getRacerTechniqueRows()`（`.range()` の輪。約9,000行）、`src/pure/racerTechniqueRanking.js` がコース群の足し合わせ・90走の線・順位・全国平均を出す
- **既存の選手別の決まり手タブは枠番で数えており、実際のコースでない**。同じ画面の近くに並べると値が合わない。ランキングの「?」に「実際の進入コースで数えた」と書き、選手別タブへのリンクは張らない
- 逃げは1コースの1着率の全国順位（選手ページの racer-rank-card の `course1Win`）へリンクする
- 差し・まくり差しの上位は A1 に偏る（上位50人のうち45・41人）。そのまま出し、理由は「?」に書く（決定 4）
- 画面は ja のみ、「結果を保証しない」と「投票は日本国内に住む20歳以上」、名前に `translate="no"`、失敗は `InlineFetchError`、0行は「まだ集計していません」

## 適用と戻し
1. 事前（claude_ro、読み取りだけ。**済み 2026-12-17**）: `winning_technique` の値の一覧（上の表記と一致）、`races` の最古の日（2025-12-02）、`md5(prosrc)` = `1326878b43067b711178bde03ed807e0`（187 の注釈と一致、DROP→CREATE の前提を満たす）。**所要は測れていない**（関数は表に書き込むので本番では回せない）。今の約27秒（cron の記録）のままにし、適用の後の最初の日次の記録で測る
2. 書き込み: マイグレーション（人の PR）→ オーナーの db-apply → 次の日次の実行 → 値の確かめ（3つの決まり手の分子の和が、同じ窓の全体の件数と合うか）→ 画面の PR
3. 事後: 新しい4列が NOT NULL で、CHECK が効く。anon の SELECT が true（既存のポリシーのまま）。関数の proconfig が `search_path=public, pg_temp`。
4. 戻し（**順を守る**。逆にすると 13:00 の日次が落ちる。日次は /today の材料）: ①画面を外す → ②検査を外した書き手を出し、本番の SHA で入ったことを確かめる → ③1つのトランザクションで `DROP FUNCTION` → 098 の本文で `CREATE`（`SET search_path = public, pg_temp` つき）→ `REVOKE` → `COMMENT` → `ALTER TABLE … DROP COLUMN` ×4（CHECK は列と一緒に消える）→ ④13:00 の実行と `window_end` を確かめる。13:00 の前後には当てない。事後は proconfig が `search_path=public, pg_temp` か、本文の md5 が `1326878b…` か

## verify（PGlite、マイグレーションの PR に足す）
**同じ材料について、098 の版の出力と新しい版の旧19列が全部一致すること**を照らす（`verify-rpc-key-regression` は RETURNS TABLE の作り直しを見ない）。縮約の表（races・race_results・race_entries・venue_course_technique_baseline）を作り、マイグレーションを2回流す。場面: 決まり手ごとの件数が一致／他の艇の決まり手は自分の分子に入らない（`is_self_win`）／365日より前の走は入らない／窓の端（今日−365日）／決まり手が NULL・空のレースは入らない／欠場・不成立・中止は入らない／1コースは まくり・まくり差し・差しが0／CHECK（和 <= runs_365 <= runs）。

## 未検証
- 本体の表（2025-12〜）で、REPORT の写し（公式 K・B の 2024-10〜2026-09）と同じ値・同じ順位になるか
- 物差し（全国平均の縦線の目盛り 0〜14%）が本物の分布に合うか
- 載る人数（コース群で90走以上）
- A の計算の所要時間（本番では測れない。適用の後の最初の日次の記録で見る。関数は全期間を読み、1000行のページごとに評価し直す。今の約27秒・300秒は `api/cron/racer-course-technique-stats.js` による）
- **B へ移る線**（目安、根拠なし）: RPC の1ページが4秒を超える、または日次全体が150秒を超える
