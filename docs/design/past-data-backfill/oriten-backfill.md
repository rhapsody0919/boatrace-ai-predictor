# 段1: オリジナル展示（bc_oriten）の過去分の取り込み

> 設計（2026-11-29）。正本の流れは [plan.md](./plan.md) §4、DB は [db-draft.md](./db-draft.md) §3・§3.1・§5（§3・§5 は 212 で適用済み、§3.1 は未審査の案）、送信元と止め方は [ADR-0101](../../adr/0101-official-site-fetch-budget-and-stop-policy.md) の追記 2026-11-29。オーナーの承認 2026-11-29（原文「オリジナル展示の過去分は今から取り始めて良い」。ADR-0067 の取得を増やす承認）。審査は §9。

## 1. 目的と範囲

- 目的: 効き目が確かめ済みのオリジナル展示（周回 +0.130・まわり足 +0.115、docs/design/analogy-finder/analysis/original-exhibition-effect.md）を、公式に残る最古から取り、スリット7形×まわり足の判定（各区分約400艇）を前に倒す
- 遡れる最古: **2024-03-11**（official-data-spec 2026-11-29 の実リクエスト。大村1R が 200、2024-03-08〜10 は開催10会場で 403）。固定の始まりか、古い日から消える保持の窓かは未判定（§5 の見張りで判定する）
- 範囲: 2024-03-11〜前日（JST）。2025-12-02 以前は `kb_archive_extra`、2025-12-03 以降は本体の `race_original_exhibition`・`race_original_exhibition_values`（定時の取得で行がある所は除く。ただし NULL の値のあるレースは、翌日の書き直しの後の版で埋める。§3）
- 量（推定、未検証）: kb の期間 2024-03-11〜2025-12-02 が約632日×約165レース≒約10万、本体の期間のうち定時の取得（091、2026-09-21〜）より前の 2025-12-03〜2026-09-21 が約293日×約165≒約4.8万。**合計約15万**。承認の時の見積り「約4.5万」の約3倍。**済（2026-11-30）**: オーナーはこの量で進め、夜の数を短くする（§5 の段）。見込みは live 約23夜＋V0 約2夜（未検証）

## 2. 流れ

```mermaid
flowchart TD
  C[Cron 5分ごと<br/>JST 23:00〜05:55] --> W{窓 23:00〜05:30 の中か・今夜の数 < 今の段の上限<br/>今夜は止めていないか}
  W -- いいえ --> E[何もしない]
  W -- はい --> K[カナリア2つ<br/>bc_mst・既知の bc_oriten]
  K -- どちらか 200 以外 --> OFF[mode を off・report.selfStopped<br/>再開はオーナー]
  K -- 200 --> M{mode}
  M -- shadow --> V0[V0 §6。書かない]
  M -- live --> T[対象: race_facts の has_result のレース<br/>公開の会場・休みの会場を除く・台帳に行が無い・本体は行が無い]
  T --> F[1レース1ファイルを2.2秒おき]
  F -- 200 --> P[kb は kb_archive_extra / 本体は本体の表<br/>台帳 done]
  F -- 403 --> R[台帳 retry（3回で failed）]
  F -- 429・503・開いたブレーカー --> N[今夜を止める]
  F -- 5xx・時間切れ・形の違う本文 --> S[この起動を error。ラッパの失敗の数で3回目なら off]
  P & R --> X{50件ごとにカナリア<br/>1日まるごと 403 が2日<br/>会場ごとに3日}
  X -- 異常 --> OFF
```

## 3. 対象のレースの作り方

- 出所は `race_facts`（kb 層 2019-04〜2025-12-02・main 層 2025-12-03〜）。`kb_archive_races` は読まない（1つの表で両方の期間を引ける）。kb 層が全部入っていることが前提（未検証、§8 の事前の確かめ）。kb の期間で結果のあるレースが0件の日は report の warnings に出す
- 条件: `race_date` が cursor の日、`has_result = true`（中止・不成立はファイルが無く、403 を数える列を汚す。kb は「K にその行がある」、main は「1着が整数」で意味は少しずれるが、目的には足りる）、会場が公開マップ（`publicMap.js`）で `public`（江戸川を除く23会場）、休みの会場（§5）でない
- 除く: 台帳（`backfill_progress`、source=`boatcast_oriten`）に行がある race_id（done・failed・retry。retry は別に取り直す）。main 層は `race_original_exhibition` に行がある race_id（NULL の値が1つでもあるレースは除かない。下の「本体の埋め直し」）。JST の前日より後（定時の取得の領分。定時のスロットの窓の終わりは発走の20分後、registry.js の boatcast_oriten）
- 本体の埋め直し（2026-12-01、窓口の依頼。審査 system-architect 2026-12-01「直してから」→ 反映）: 定時の取得は、値の埋まる前の版を保存していることがある。本体で まわり足が NULL のレースは 桐生 112/441（窓口の読み取り）。公式は翌日 JST 00:0x に前日のファイルを書き直し、その版では値が埋まっている（2026-12-01 に手で取った Last-Modified は 00:02〜00:14）。本体に行のあるレースは次の2つの関門を通ったときだけ、`processOritenRace` で書く
  - (1) Last-Modified がレースの日の翌日 JST 00:00 以降。前なら台帳を retry にして次の夜に取り直す。「前日」は JST 0:00 に切り替わるので、0時台の起動は書き直しの前の版を取りうる
  - (2) 埋めるだけ: 新しい版が計測ありで、保存の（艇, 項目）を全部含み、保存の NULL でない値が全部同じ。外れれば書かずに done、warnings に出す。`deleteStaleValues` が発走前の値を消すと戻せないため
  - 本体の意味は「定時が最初に取った版」から「翌日の最終版で埋めることがある」に変わる。埋めるだけで、消さない。埋めた値が発走前に見えたかは保証しない（埋まる時刻は未検証）。指標の評価で発走前の値と扱う前に確かめる
  - 量: 各レースは台帳で1回きり（retry は最大3回）。全艇 NULL のレースは約308（2026-09-21〜11-30）。「NULL が1つでも」の数は未検証
- 順: **古い日から**（2024-03-11 → 前日）。保持の窓なら古い端から消えるので、古い方を先に取る。日の中は race_id の順。書く先は日付（`KB_LAST_DATE`）で分ける（2025-12-02 は kb）
- 進みは `scrape_job_state.cursor`（`{date, targets, ok, emptyDays, dayVenues, venueStreaks, pausedVenues, stoppedNight, oldestProbe}`）。取り直し（retry）は、その夜の最初に、前の夜までに試した物から古い順に取る（limit つき）

## 4. 1つのレースの扱い（台帳 `backfill_progress` の status）

| 応答 | 書く物 | status | 起動 |
|---|---|---|---|
| 200・計測あり | kb: `kb_archive_extra` のレースの行（boat 0: item_labels・measure_status=1、§3.1 の列があれば元の情報）と艇の行（1〜6: oriten_lap〈一周・桐生は半周〉・oriten_turn・oriten_straight を、値が無くても明示の NULL で）を別の upsert で。main: 今の `processOritenRace`（races の行の代わりに `{race_id}`、mode=live。oritenJob.js は変えない） | done | 続ける |
| 200・計測不可 | レースの行だけ（measure_status=2） | done | 続ける |
| 200・形が違う（unrecognized） | 書かない | retry | error |
| 403（カナリアは 200） | 書かない | retry、attempts が3で failed（3回は目安（根拠なし）） | 続ける |
| 429・503・BreakerOpenError | 書かない | 変えない | ok で返し、今夜を止める（cursor.stoppedNight） |
| 5xx・時間切れ | 書かない | 変えない | error |

- 共通ラッパは outcome:"error" のとき cursor を保存しない（cronWrapper.js の run の注釈）。なので止めの状態（今夜を止めた・まるごと空の日・会場の休み）は ok の返り値の cursor に置き、自分で off にするときも ok で返して `report.selfStopped` に理由を書く。error の続きの数はラッパの `consecutive_failures`（失敗の記録で1足す）を使い、今回を足して3回で off
- 1つのレースはその夜に1回だけ試す。`no_file` は使わない（範囲の始まりを最古の日にしたので範囲の外を取りに行かない。最古が後ろに動いたと分かったら、cursor より前の failed を no_file に書き換える CLI を後で足す）
- 解析・行の形は今の関数（`parseOritenText`・`buildOritenRows`・`computeOritenHash`）。kb の行は `oritenBackfillPlan.js` の純関数
- 取り込んでも、facts の書き手（raceFactsKb.js・raceFactsMain.js）は今 oriten_* を NULL で埋めるので run_facts には入らない。書き手を直す票は別（§7 の後）

## 5. 止め方とカナリア（ADR-0101 の追記 2026-11-29 の具体）

- **時間**: JST 23:00〜05:30（ADR-0101 の 11-27 の追記の 22〜06 の内）。定時のオリジナル展示のスロットの窓（発走の20分後まで）と、06:30 のモーター使用開始日を避ける。間隔の制御（2.2秒）はプロセスごとにしか効かないので、時間で分ける。起動は5分ごとに78回
- **量（段、ADR-0101 の追記 2026-11-30）**: 1夜の上限を 1,000 → 3,000 → 6,000 → 窓で取れるだけ（1起動100件×78回≒7,800件）の段にする（値は目安（根拠なし））。台帳の `last_attempt_at` がその夜の始まり（JST 23:00）以降の行を `count:'exact', head:true` で数え、読めなければ取らない。1起動の上限は 100 件、始めから240秒（maxDuration 300 − 60）を過ぎたら新しい1件を始めない（強制終了は cursor を残さない）。カナリアと最古の見張りは台帳に入らない（約5%）
- **段の上げ下げ（cursor.ramp、純関数 `nextRamp`）**: 夜が変わった最初の live の起動で、前の夜を台帳の数で締める。上限まで取り、止めも異常の起動（起動の始めに consecutive_failures > 0）も無い夜が2夜続けば1段上げる。429・503・開いたブレーカー・カナリアの 429/503 で夜を止めた夜と、自分で off にした夜の次は段0に戻し、止めた段の一つ下までしか上げない（`ceilingStage`。外すのはオーナーが cursor から消す）。「範囲内の 403 が0」は使わない（無いファイルも 403 なのでブロックと分けられない。ブロックはカナリアの 403 で off）
- **見込み（未検証）**: 1,000×2＋3,000×2＋6,000×2＋約7,800×17 で live 約23夜、V0 約2夜を足して約25夜（止めが無いとき。止めるたびに延びる）
- **カナリア**: 起動の始めと50件ごと（目安（根拠なし））に、(1) `bc_mst`（hp_txt/、今の定時と同じ）、(2) 過去の日付で 200 を確かめた `bc_oriten_20250614_12_01`（txt/）。429・503 ならその夜を止め（過負荷）、それ以外で 200 でなければ off（再開はオーナー）
- **最古の見張り**: 毎夜の最初に、最古の既知のファイル（2024-03-11 大村1R）を1件取り、状態を `cursor.oldestProbe` に残す（止めない）。403 になった夜が、保持の窓である証拠
- **N の決め方（「本来ある範囲でファイル無しが続く」の線）**: 1つの日の対象が24件以上あり、その日の 200 が0件なら `emptyDays` を1足し、200 が1件でもあれば0に戻す。**2日続けば off**。続けて N 件でなく「1日まるごと」で数えるのは、会場ごと・1日ごとの欠け（1会場の1日＝12件の 403）で誤って止めないため
- **会場ごとの休み**: 今の公開マップを過去に当てると、当時非公開の会場は全部 403 になり、3夜ぶん取り直して上限を食う。会場ごとに、対象6件以上の日で 200 が0件の日が3日続いたら、その会場を休ませる（`cursor.pausedVenues`、report の warnings）。再開はオーナーが cursor から消す。日と件数は目安（根拠なし）で、V0 の kb の抜き取り（§6）で確かめる
- **ブレーカー**: 429・503 は今の定時と共有（ADR-0101 決定5、段階は24時間残る）。夜の 429 1回で、翌日の boatcast_oriten の1起動の上限が10から5になる（cronWrapper.js の閉じた後の絞り）。過去分は最初の 429・503・開いたブレーカーでその夜を止め、report に出す（朝の知らせは §7 の監視の PR）
- 予算の段階（ADR-0101 決定2・3）が止めるようになったら、このジョブを決定3 の「90% で止める低い優先」に名指しで入れる（今は数えるだけで止めないので、上の量がジョブの中の唯一の歯止め）

## 6. V0（過去のファイルが当時の値か）と、live の前に決めること

- shadow の mode で回す（書くのは scrape_job_state だけ。shadow は「取得・解析だけ」の意味と合う）。数は cursor で数え、1夜の上限は段を使わず1,000件・1起動60件（台帳に書かないので台帳では数えられない）
- (a) 当時の値か: 本体の `race_original_exhibition`（091、2026-09-21〜の約68日）から、日ごとに最大5レース（約340）を選び、いま取り直して `computeOritenHash` を保存済みの `content_hash` と比べる（parser_version が同じ物）。一致・不一致・403 の件数と、不一致の race_id（最大20）を report に出す。合格は300レースで一致率99%以上（目安（根拠なし））
  - 言えることの限界: 「保存してから最大約2か月の間、ファイルが変わっていない」まで。2024 年のファイルが当時の値かは示せない。そのため §3.1 の Last-Modified を残し、取り込んだ後に「Last-Modified がレースの日の近くか」で確かめる
- (b) N と会場の休みの線: kb の期間を抜き取りで取る（会場×日ごとに1レース、月に2日、約20か月で約900件、2夜。取るだけで書かない）。日ごと・会場ごとの 200 の割合を report に出し、§5 の線（2日・3日・6件）がふさわしいかを、live にする前に確かめる（ADR-0101 の 11-27 の追記「決まるまで live にしない」）
- (c) 2024 年のファイルの形: (b) の抜き取りで unrecognized が0件か（形が違えば最初の夜に止まる）

## 7. 作り（PR に分ける。どれも 300行5ファイル以内）

| PR | 中身 |
|---|---|
| 1（この PR） | 設計（この文書）・plan.md §4 の最古・ADR-0101 の追記 2026-11-29・db-draft §3.1 |
| 2 | 純関数 `scripts/lib/boatcast/oritenBackfillPlan.js`（夜の窓・今夜の数・応答の扱い・台帳の行・kb の行・まるごと空・会場の休み・失敗の続き）と verify |
| 3 | ジョブ `oritenBackfillJob.js`・DB の読み書き `oritenBackfillIo.js`・レジストリの行 `boatcast_oriten_backfill`（continuous、race.boatcast.jp、maxDurationSec 300）・`api/cron/boatcast-oriten-backfill.js` と verify |
| 4 | V0（shadow の道、§6 の (a)〜(c)） |
| 5 | 監視: 自分で off にした行（`last_report.selfStopped`）と、夜に止めた理由（429 等）を朝に知らせる。今の監視は mode が off の行を読み飛ばす（monitorAlerts.js）。死活は日をまたぐ稼働時間を持てない（monitorWindowStats.js の livenessCheckable）ので、PR 3 では activeHoursJst を 23:00〜23:59 にして昼に誤って鳴らさない形にとどめる |
| 人 | vercel.json の cron の行（`*/5 14-20 * * *` = JST 23:00〜05:55）。db-draft §3.1 のマイグレーション（入れるなら live の前） |

- 変えない物: 今の定時の取得（`oritenJob.js`）・共通ラッパ・ブレーカー

## 8. オーナーがすること

1. ~~量（約15万）で進めてよいかを決める~~ 済（2026-11-30、段で約25夜に短くする）。関数の動く時間は1夜約1時間から約5時間に増える。費用の見積もり（2026-11-30、窓口のサブエージェント。前提は未検証）は25夜で約 $4〜$6（関数のメモリ 2GB の前提。1〜4GB なら $2.5〜$10）。効くのは関数のメモリで、I/O 待ちの間も課金される。`vercel.json` は `api/cron/*.js` にメモリを指定しておらず、プロジェクトの既定に従う。既定のメモリは 2GB（2026-11-30 オーナーが確かめた）で、見積もりの前提どおり
2. ~~db-draft §3.1（kb_archive_extra に元の情報の3列）を入れるか決める~~ 済（2026-11-30、入れる。マイグレーションは窓口が作る、番号は PR を作るときの次の番号）。オーナーが db-apply を live の前に当てる（ジョブは列の有無を見て、あれば書く）
3. 事前の読み取り（SQL Editor か窓口の読み取り）: race_facts の月ごと・era ごとの件数（has_result の真偽別）を kb_archive_races・races と照らす／race_original_exhibition の最古の race_id／backfill_progress の source='boatcast_oriten' が0行／scrape_job_state の `host:race.boatcast.jp` の breaker_level
4. PR 3 のマージの後、vercel.json に cron の行を足す PR（人）をマージ。最初の起動で job=`boatcast_oriten_backfill` の行が mode='off' でできる
5. PR 4 のマージの後、mode を shadow（`update scrape_job_state set mode='shadow' where job='boatcast_oriten_backfill';`）。翌朝 report の V0 を窓口が読む。合格で mode を live
6. 自分で off にした（report.selfStopped）ときは、理由を見て、直ってから live に戻す。会場の休みを解くときは cursor の pausedVenues から消す
7. 最初の live の夜の翌朝（窓口が読む）: その夜の last_attempt_at の件数が今の段の上限以下（report.ramp の cap）／cursor.ramp の stage・cleanNights・ceilingStage が予想どおり／host:race.boatcast.jp の breaker_level／起動の秒数（240秒を大きく超える起動が無い）／台帳の status ごとの件数／kb_archive_extra のレースの行の数が kb の done と同じ／measure_status=1 で艇の3列が全部 NULL の行が0件

## 9. 審査

- system-architect（2026-11-29）: 直してから進める。P1 = 共通ラッパが error のとき cursor を保存せず止めの状態が消える／自分で off にしても監視は off の行を読まない・死活は昼に鳴る・稼働時間は日をまたげない／V0 の 300 に届かず言えることも弱い／量は約15万で承認の約3倍。P2 = writeOritenLive は export されていない（processOritenRace で代える）／夜の 429 が翌日を絞る／kb の N を live の前に決めていない／今の公開マップを過去に当てる／kb 層が全部入っているかは未検証／kb_archive_extra に元の情報が残らない／決定3 への名指し・hosts・fetchPaths。P3 = has_result の意味のずれ・数え方・起動の回数・注釈の出典・ADR は新しい追記で。全部を §1・§3〜§8・db-draft §3.1・ADR-0101 の追記 2026-11-29 と PR 2・3 のコードに反映した
- system-architect（2026-11-30、段の上限）: 直してから進める。P1 = 1起動110件だと末尾が maxDuration で強制終了される隙（→100件・240秒で切る）／429 の後に同じ段へ登り直して往復する（→ ceilingStage）／1,000件の線を外すのに ADR の追記が要る（→ 追記 2026-11-30）。P2 = 自分で off も止めた印に／前の夜は台帳で数え直す／V0 の上限を分ける／カナリアの 429・503 は夜を止める／予算の止めとの衝突（spec §4.5 に前提）／関数の時間の費用。全部を反映した
