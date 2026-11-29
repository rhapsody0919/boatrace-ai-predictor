# 段1: オリジナル展示（bc_oriten）の過去分の取り込み

> 設計（2026-11-29）。正本の流れは [plan.md](./plan.md) §4、DB は [db-draft.md](./db-draft.md) §3・§5（212 で適用済み）、送信元と止め方は [ADR-0101](../../adr/0101-official-site-fetch-budget-and-stop-policy.md) の追記。オーナーの承認 2026-11-29（原文「オリジナル展示の過去分は今から取り始めて良い」。ADR-0067 の取得を増やす承認）。審査は §9。

## 1. 目的と範囲

- 目的: 効き目が確かめ済みのオリジナル展示（周回 +0.130・まわり足 +0.115、docs/design/analogy-finder/analysis/original-exhibition-effect.md）を、公式に残る最古から取り、スリット7形×まわり足の判定（各区分約400艇）を前に倒す
- 遡れる最古: **2024-03-11**（official-data-spec 2026-11-29 の実リクエスト。大村1R が 200、2024-03-08〜10 は開催10会場で 403）。固定の始まりか、古い日から消える保持の窓かは未判定（§5 の見張りで判定する）
- 範囲: 2024-03-11〜前日。2025-12-02 以前は `kb_archive_extra`、2025-12-03 以降は本体の `race_original_exhibition`・`race_original_exhibition_values`（定時の取得で既に行がある所は除く）
- 量（推定、未検証）: 2024-03-11〜2025-12-02 は約632日×約165レース（江戸川を除く）≒ 約10万リクエスト。plan.md §10 の承認の時の見積り「約4.5万」は最古を 2025 年の前半と見た数で、最古が古くなって約2倍になった（オーナーへの報告に書く）

## 2. 流れ

```mermaid
flowchart TD
  C[Cron 15分ごと<br/>JST 23:00〜05:30] --> W{窓の中か・今夜の数 < 上限<br/>今夜は止めていないか}
  W -- いいえ --> E[何もしない]
  W -- はい --> K[カナリア2つ<br/>bc_mst・既知の bc_oriten]
  K -- どちらか 200 以外 --> OFF[mode を off にして終わる<br/>再開はオーナー]
  K -- 200 --> M{mode}
  M -- shadow --> V0[V0: 本体に保存済みのレースを取り直し<br/>content_hash の一致を数える。書かない]
  M -- live --> T[対象を作る: race_facts の has_result のレース<br/>公開の会場・台帳で済み以外・本体は行が無い物]
  T --> F[1レース1ファイルを2.2秒おきに取る]
  F -- 200 --> P[解析 → kb は kb_archive_extra / 本体は本体の表<br/>台帳 done]
  F -- 403 --> R[台帳 retry（3回で failed）]
  F -- 429・503・開いたブレーカー --> N[今夜を止める]
  F -- 5xx・時間切れ・形の違う本文 --> S[この起動を止める。3回続けば off]
  P & R --> X{50件ごとにカナリア<br/>1日ぶん全部 403 が2日続く}
  X -- 異常 --> OFF
```

## 3. 対象のレースの作り方

- 出所は `race_facts`（kb 層 2019-04〜2025-12-02・main 層 2025-12-03〜、どちらも入り済み）。`kb_archive_races` は読まない（1つの表で両方の期間を引ける）
- 条件: `race_date` が cursor の日、`has_result = true`（中止・不成立はファイルが無く、403 を数える列を汚す）、会場が公開マップ（`publicMap.js`）で `public`（江戸川を除く23会場）
- 除く: 台帳（`backfill_progress`、source=`boatcast_oriten`）で done・failed の race_id。main 層は `race_original_exhibition` に行がある race_id（定時の取得の分）。前日より後（定時の取得の領分）
- 順: **古い日から**（2024-03-11 → 前日）。保持の窓なら古い端から消えるので、古い方を先に取る。日の中は race_id の順
- 進みは `scrape_job_state.cursor`（`{date, ok, miss, emptyDays, errorStreak, stoppedNight}`）。取り直し（retry）は、その夜の最初に、前の夜までに試した物から取る

## 4. 1つのレースの扱い（台帳 `backfill_progress` の status）

| 応答 | 書く物 | status | ブレーカー |
|---|---|---|---|
| 200・計測あり | kb: `kb_archive_extra` のレースの行（boat 0: item_labels・measure_status=1）と艇の行（1〜6: oriten_lap〈一周・桐生は半周〉・oriten_turn・oriten_straight）を別の upsert で。main: 今の `writeOritenLive` と同じ | done | — |
| 200・計測不可 | レースの行だけ（measure_status=2） | done | — |
| 200・形が違う（unrecognized） | 書かない | retry（起動を止める） | — |
| 403（カナリアは 200） | 書かない | retry、attempts が3で failed（3回は目安（根拠なし）） | 数えない |
| 429・503・BreakerOpenError | 書かない | 変えない（試行に数えない） | 今のまま共有。**その夜を止める** |
| 5xx・時間切れ | 書かない | 変えない | 起動を止め、3回続けば off |

- 1つのレースはその夜に1回だけ試す（last_attempt_at がその夜の始まりより前の物だけ取る）
- `no_file` は使わない: 範囲の始まりを最古の日にしたので、範囲の外を取りに行かない。最古の日が後ろに動いたと分かったら（§5）、cursor の日より前で failed になった物を no_file に書き換える CLI を後で足す
- 解析・行の形は今の関数（`parseOritenText`・`buildOritenRows`・`computeOritenHash`）を使う。kb の行は新しい純関数で作る

## 5. 止め方とカナリア（ADR-0101 の追記の具体）

- **時間**: JST 23:00〜05:30。ADR-0101 の追記は 22〜06 と書くが、定時の取得の最後（発走の約7分後）は 22:45 ごろまであり（registry.js の boatcast_oriten の注釈）、06:30 のモーター使用開始日の前に余裕を置くため狭める。間隔の制御（2.2秒）はプロセスごとにしか効かないので、時間で分ける
- **量**: 1夜 1,000 件（ADR-0101 の追記の目安（根拠なし））。台帳の `last_attempt_at` がその夜の始まり以降の行を数え、読めなければ取らない。1起動の上限は 60 件（15分ごと×26回のうち約17回で 1,000 件に届く。60件×2.2秒≒2.2分で maxDuration 300秒の内）
- **カナリア**: 起動の始めと50件ごと（目安（根拠なし））に、(1) `bc_mst`（hp_txt/、今の定時と同じ）、(2) 過去の日付で 200 を確かめた `bc_oriten_20250614_12_01`（txt/）。どちらかが 200 でなければ mode を off にして終わる（再開はオーナー）
- **最古の見張り**: 毎夜の最初に、最古の既知のファイル（2024-03-11 大村1R）を1件取り、結果を report に残す（止めない）。403 になった夜が、保持の窓である証拠。そのときは cursor の日が最古より古くても進みを続ける（古い端が消える前に取れる分を取る）
- **N の決め方（「本来ある範囲でファイル無しが続く」の線）**: 1つの日の対象が24件以上あり、その日の 200 が0件なら `emptyDays` を1足し、200 が1件でもあれば0に戻す。**2日続けば off**。数を「続けて N 件」でなく「1日まるごと」で数えるのは、会場ごと・1日ごとの欠け（1会場の1日＝12件の 403 が続く）で誤って止めないため。2日は目安（根拠なし）で、V0 の夜（shadow）の report（日ごとの 200 の割合）を見てオーナーが live にするときに確かめる
- **ブレーカー**: 429・503 は今の定時と共有（決定5、段階は24時間残る）。過去分は最初の 429・503・開いたブレーカーで、その夜を止める（cursor の stoppedNight）

## 6. V0（過去のファイルが当時の値か）

- shadow の mode では、取り込みをせず V0 を回す。本体の `race_original_exhibition` に定時で保存したレースを、保存した日の幅に散らして選び（日ごとに最大2レース、古い日から）、いま取り直して `computeOritenHash` を保存済みの `content_hash` と比べる（parser_version が同じ物だけ）。一致・不一致・403 の件数を `last_report.v0` に足していく。書くのは scrape_job_state だけ
- 合格の線: 300 レースで一致率 99% 以上（目安（根拠なし））。不一致の race_id は report に最大20件残し、人が中身を比べる。不一致が保存の後の公式の直し（Last-Modified が保存より後）なら、過去のファイルは「直した後の値」で、取り込む価値はむしろ上がる
- V0 は定時と同じ窓・量・カナリア・止め方を通る（1夜で終わる量）。shadow の report には日ごとの 200 の割合（§5 の N の確かめ）も出す。kb の期間の 200 の割合は V0 では測れないので、live の最初の夜の report を見て確かめる

## 7. 作り（PR に分ける。どれも 300行5ファイル以内）

| PR | 中身 |
|---|---|
| 1（この PR） | 設計（この文書）・plan.md §4 の最古・ADR-0101 の追記の直し |
| 2 | 純関数 `scripts/lib/boatcast/oritenBackfillPlan.js`（夜の窓・今夜の数・止めの判定・status の決め方・kb の行の組み立て）と verify |
| 3 | ジョブ `scripts/lib/boatcast/oritenBackfillJob.js`（対象・取得・書き込み・台帳・自分を off）・レジストリの行 `boatcast_oriten_backfill`（kind=continuous、maxDurationSec 300）・`api/cron/boatcast-oriten-backfill.js` と verify |
| 4 | V0（shadow の道） |
| 人 | vercel.json の cron の行（`*/15 14-20 * * *` = JST 23:00〜05:45。ジョブの中で 05:30 で切る） |

- 変えない物: 今の定時の取得（`oritenJob.js`）・共通ラッパ・ブレーカー。DB の変更は無い（212 の `kb_archive_extra`・`backfill_progress` で足りる）

## 8. オーナーがすること

1. PR 3 のマージの後、vercel.json に cron の行を足す PR（人）をマージ
2. 最初の起動で `scrape_job_state` に job=`boatcast_oriten_backfill` の行が mode='off' でできる。V0 を回すときは mode を shadow にする（SQL Editor で `update scrape_job_state set mode='shadow' where job='boatcast_oriten_backfill';`）
3. 翌朝 `last_report.v0` の一致率を見る（窓口が読む）。合格なら mode を live。不合格なら off のまま窓口と相談
4. 自分を off にした（カナリア・まるごと空の2日・エラーの3回）ときは、report の理由を見て、直ってから live に戻す

## 9. 審査

- system-architect（2026-11-29）: 未（この PR の後に記録する）
