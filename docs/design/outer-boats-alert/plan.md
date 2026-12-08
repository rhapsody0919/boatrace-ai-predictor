# 5号艇・6号艇アラートと新人・女子戦の一覧: システム設計（plan）

元: [spec.md](spec.md)（FR-5 朝の生成）、承認したモック [mock/approved.md](mock/approved.md)。DB の案は [db-draft.md](db-draft.md)（未審査の案）
決定: オーナー 2026-12-07 モック承認・2026-12-08「plan に進む」。12/8 に URL を増やす手の止めが解けた（窓口経由、公開日の段取りは §9）

## 0. 目的と最短の道

- 目的: 研究で登録した2つのモデルを本番で毎朝回す。研究の台本と同じ値を、締切の前に出し、締切の後は書き換えない
- 最短の道: 今のポアロ・ワトソンと同じ形にする。Python で推論し、Node で DB に書く。モデルは Storage に置く。新しい仕組みは作らない。起動だけはイン崩れ注意度と同じ Vercel Cron→workflow_dispatch にする。GitHub の schedule は遅れや抜けがよく起きる（in-caution-nightly.yml の注釈）
- 同じ原因で直す物: 研究の特徴量の作り方を本番用に別に書くと、値がずれる。研究の `features.py` の計算は本番の共通部品へ移し、研究と本番の両方がそれを読む（§2）

## 1. 全体の流れ

```
Vercel Cron JST 07:40（api/cron/outer-alert-dispatch.js → scripts/lib/analogyDispatch.js に1行）
  ↓ workflow_dispatch
outer-alert-morning.yml（GitHub Actions、environment prod-jobs）
  1. storage-models.js download（outer_alert_v1.txt・rookie_growth_v1.txt。sha256 を manifest と照らす）
  2. node scripts/ml/outer_alert/export.js --date=今日    … 今日の出走表＋過去の集計を JSON に
  3. python scripts/ml/outer_alert/predict.py              … 汎用モデル → 3連単 → 艇ごとの3着内 → 新人は成長モデル
  4. node scripts/daily/generate-outer-alert.js            … 締切前のレースだけ書く。書いたレースは上書きしない
  5. node scripts/daily/generate-rookie-daily.js           … 今日走る新人の要約と節目（モデルなし）
        ↓
Supabase: outer_alert_predictions・rookie_daily・rookie_milestones（db-draft.md）
        ↓ anon の SELECT（RLS）
画面: トップ・/today（FR-1〜3）、レース詳細 AI予想タブ（FR-4）
```

- 時刻: 12/8 の出走表（race_entries）は JST 05:01〜05:08 に 792行（132R）が入り、全部の列が埋まっていた（観測は1日だけ。実装の PR で2週を見る）。最初のレースの締切は 11/25〜12/8 で一番早い日が 08:35。07:40 に回せば、遅れて入った出走表も拾えて締切にも間に合う。失敗したら Cron がもう1回だけ 08:10 に回す。2回目は書いていないレースだけを書く
- 書いた後の訂正はしない。欠場や選手の変更は、画面が race_start_timings の「欠」で一覧と結果から外す（spec FR-1）。アラートを付け直すことはしない

## 2. 特徴量（研究と本番で同じ値にする）

研究の `features.py`（FULL の26列）を本番の材料と照らした。12/8 の朝に、本番の DB を claude_ro で読んで確かめた。

| 特徴量 | 研究の出どころ | 本番の朝の出どころ | 差と扱い |
|---|---|---|---|
| boat・cls・nwr・lwr・m2・age | race_entries（本体の期） | 同じ表の今日の行 | 差なし。12/8 は全列 792/792 |
| v・rn・grade・stage・fixed_course | race_facts（結果の後） | race_facts は今日の行が欠ける（12/8 10:38 で 123/132R）。races・race_conditions・race_series から、race_facts の組み立て（`scripts/lib/raceFactsMain.js`）と同じ関数で作る | 関数を共有するので差は出ない |
| sd（節の日目） | race_conditions.series_day（結果の後は全部埋まる） | 朝は欠ける（12/8 は 19/123）。前日の同じ場の series_day に1を足す。無ければ race_series.start_date からの日数 | start_date の差だけで作ると 97.5% が一致し、376/15,012 がずれた（9/1〜12/7。順延とみられるが原因は未検証）。前日に1を足す方法の一致率は実装の PR で測り、99% 未満なら止める |
| female・n_female | 前月までの女子戦の出走（2019-04 から） | run_facts×race_facts.field_gender で同じ定義 | 差なし。racer_sex は使わない（研究と定義を変えない） |
| days_since_debut・rookie・n_rookie | 表での初出の日（初出が 2019-07-01 以降の選手だけ。730日以内なら新人） | run_facts の選手ごとの最初の race_date | 差なし。**公式のデビュー日は使わない**（下の注） |
| maezuke・form・race_maezuke_max_outer | run_facts の月ごとの集計（前月末まで） | 同じ SQL（研究の fetch.js の monthlySql）で前月末まで | 差なし。今月の走は使わない |
| nwr_rank・nwr_minus_b1・n_a1・b1_cls・gap_band・venue_boat | レースの中の相対 | 同じ計算 | 差なし |

- 注（spec の未決 4）: 公式のデビュー日を入れる方法は、作らないことを推す
  - racer_profiles の列は登録期（registration_period）だけで、デビュー日が無い（列で確かめた）。公式サイトにデビュー日の欄があるかは未検証
  - 研究のモデルは「表での初出の日」で学んだ。本番で定義を変えると、モデルの入力がずれる
  - run_facts は 2019-04-01 から途切れずにある。登録番号 >5069 の新人は全員、デビューが表の範囲に入る
  - spec の「本番は公式のデビュー日で決める」は、この PR で「run_facts の初出の日」に直す
- 共通にする: `features.py` の計算を `scripts/ml/outer_alert/features.py` へ移す。入力は「レースの行と月ごとの集計」、出力は FULL の表。研究の台本はこれを import する（研究の枝を出す PR で直す）
- days_since_debut は年とともに伸び、学習の範囲（2023年までで最大で約4.5年）を超える。730日以内の新人の判定には効かない。LightGBM は範囲の外を端の値として扱う。月ごとの見張り（§6）で較正のずれを見る

## 3. モデルと固定する値

| 物 | 置き場 | 固定のしかた |
|---|---|---|
| 汎用モデル `outer_alert_v1.txt`（研究の registered.txt、2023年までで学習） | Storage `poirot/models/` | `scripts/ml/outer_alert/manifest.json` に sha256・学習の期間・特徴量の並び・λ(0.6/0.5) |
| 成長モデル `rookie_growth_v1.txt`（2020〜2023 で学習、235回、rookie_growth.py の成長GBM） | 同上 | 研究ではメモリの中だけで、保存していない。実装の最初の PR で同じ設定で学び直して保存する。確認の期の予測が rookie-growth.json の値と一致することを確かめてから登録する（確認の期を測り直すのではなく、同じ物ができたかの照合） |
| アラートの線と帯 | manifest.json | 線 5号艇 0.5939・6号艇 0.5070（探索の期の上位5%）。帯の境目は確認の期のアラートの3分位: 5号艇 0.6257・0.6705、6号艇 0.5446・0.6027 |
| 帯の実績（画面の「同じ見込みの過去 n件中m件」） | manifest.json | 確認の期の値: 5号艇 帯0 1,264/1,895・帯1 1,324/1,894・帯2 1,460/1,894、6号艇 帯0 1,080/1,774・帯1 1,184/1,773・帯2 1,317/1,773 |
| 普段の率（比べる相手） | 画面の読み | 直近30日の全レースから毎日数える（spec FR-1。固定しない） |

- モデルは学び直さない。変えるときは研究で登録し直し、manifest の版を上げ、帯の実績も測り直す
- Storage のモデルが manifest の sha256 と違えば、何も書かずに失敗する

## 4. 表（詳細は db-draft.md）

```mermaid
erDiagram
  races ||--o{ outer_alert_predictions : race_id
  outer_alert_predictions {
    text race_id PK
    smallint boat_number PK
    integer racer_id
    real p_win
    real p_top3
    real p_top3_rookie
    boolean is_rookie
    smallint alert_band
    text model_version
    timestamptz generated_at
  }
  rookie_daily {
    date race_date PK
    integer racer_id PK
    date debut_date
    integer runs_before
    jsonb monthly_top3
    text_array race_ids
  }
  rookie_milestones {
    integer racer_id PK
    text kind PK
    date achieved_on
    text race_id
    integer days_since_debut
    integer run_no
  }
```

- outer_alert_predictions: 1レース6行（1日 約900行）。alert_band は 5・6号艇が線を超えたときだけ 0〜2、ほかは NULL。新人の艇は p_top3_rookie を持ち、画面は p_top3 と p_win を出さない（spec FR-4）
- 書き込みは upsert（race_id, boat_number）。ただし「同じ race_id の行が既にある」か「締切を過ぎた」レースは送らない（締切の後に書き換えない）
- rookie_milestones は、初勝利・初優出・初の3着内を1回だけ書く。毎朝、前日までの run_facts から足りない行を足す。過去の分は同じ CLI で埋める（`scripts/maintenance/backfill-rookie-milestones.js`）
- RLS: 3表とも anon の SELECT だけ。書くのは service_role のジョブだけ

## 5. 画面への経路

- 取得は `src/services/predictionQueries*.js` に足す。名前付きの import にする。データの層の決まりは AGENTS.md
- 今日のアラート: 今日の outer_alert_predictions で alert_band が NULL でない行（約17行）
- 昨日の結果と直近30日: アラートの行（約17×31 = 約530行）と race_facts の finish_order・refund_boats。1000行を超えうるので `.range()` の輪で取る。返還や欠場があったレースは数えない（研究の prep と同じ）
- 普段の率: 直近30日の race_facts で、5号艇・6号艇がそれぞれ3着内に入った割合を数える。母数は返還の無いレース
- 新人: rookie_daily（今日）と rookie_milestones（直近7日）
- 女子戦の1号艇の1着率の表は、研究の固定の値を文の中に置く（29,531R 対 337,914R、2019-04〜2025-12）。毎日は数えない
- 失敗は throw し、画面は InlineFetchError を出す。「アラート0件」と取り違えない

## 6. 見張り

- ジョブ: 07:40 と 08:10 の2回とも書けなかった日は、job-watch に「その日の行が0」を足す（今の data_health の型）
- 較正: 月に1回、前月のアラートの「帯ごとの実際の率」と manifest の確認の期の率を比べる。どれかの帯で二項の95%の幅から外れたら Slack に出す（`scripts/maintenance/outer-alert-drift.js`、記述だけ。モデルは自動で変えない）
- 件数: アラートの1日の件数が7日続けて 5件未満か 40件超（確認の期の5〜95%の外。値は実装の PR で確認の期から取る）なら、同じく Slack

## 7. 検証

| 何を | どこで | 通る条件 |
|---|---|---|
| 研究と本番の一致 | `scripts/ml/outer_alert/tests/test_parity.py`（ml-tests の pytest） | 本体の期の20レース（会場・格・女子戦・新人を混ぜて固定）で、本番の features と predict が研究の preds の p_full と 1e-6 以内で一致する。入力の写しは公式の公開の値だけで、結果を含めない |
| 締切の後は書かない | 同じ pytest（書き込みの選別は純粋関数にする） | 締切を過ぎたレースと、行が既にあるレースを送らない |
| 帯と線 | 同じ pytest | manifest の値で、帯の境目の上下の例が正しい帯に入る |
| 取得と画面 | `e2e/outer-alert.spec.js`（録画） | アラート・昨日の結果・新人の一覧・カードが出る。0件の日の文 |
| レイアウト | `e2e/layout/today-layout.spec.js` 等 | 375〜1920px |

## 8. PR の分け方（1つは300行・5ファイル以内）

1. この plan と db-draft（docs だけ）
2. 研究の台本と結果を stat-findings に（研究の枝。`features.py` を共通の部品へ移すのは 3 の後）
3. `scripts/ml/outer_alert/features.py`・`predict.py`・manifest・一致の pytest（DB に書かない。手元で研究の preds と一致を確かめる）
4. 成長モデルの保存（学び直し＋照合）と Storage への置き方
5. マイグレーション（db-draft を人がマイグレーションの PR にし、オーナーが db-apply）
6. export.js・generate-outer-alert.js・generate-rookie-daily.js と、起動の Cron と workflow。`.github/workflows/` と `vercel.json` の cron の行は作り手が変えられない（AGENTS.md の安全の4）。どちらも人の PR にする
7. 画面: FR-1（トップ・/today）、FR-4（レース詳細）、FR-2、FR-3 の順。1画面ずつ PR にする。ファン評価と mock-diff-checker を通す
8. 見張り（§6）

- 5 と 6 が入るまでの間に、3 の出力で 2〜3週の影の運転をする。手元で毎朝回して表に書かず、値と件数を見る。画面の PR は影の運転と並行して出してよいが、公開は影の運転が済んでから

## 9. 公開の日取り

- 12/8 のオーナーの決定で、URL を増やす手の止めは外れた（窓口経由）。ほかの URL を増やす手と出す日を1週ずつずらす（data-scientist の推奨）
- この作業で新しい URL を作るかは spec の未決 3。今の案は、既存のトップ・/today・レース詳細の中に置き、URL を増やさない。新しいページにするかは窓口・マーケの取りまとめが決め、日取りもそちらに合わせる
- /holmes の公開（12/6 の SEO の判定。レース詳細のタブ、トップと会場ページの要約）と同じ週に重ねない

## 10. 壊れ方

| 起きること | 壊れ方 | 備え |
|---|---|---|
| 07:40 の時点で出走表が欠ける | そのレースの行が無い | 08:10 にもう1回回し、書いていないレースだけ書く。それでも無ければ画面にそのレースを出さない |
| sd の推定が外れる（順延） | 見込みが少しずれる | sd の寄与は小さいとみられるが、実装の PR で sd を±1動かしたときの p_top3 の差を測る |
| モデルの取り違え | 全部の値がずれる | manifest の sha256 で止める |
| 結果が遅れて入る | 昨日の結果が欠ける | 結果の無いレースは「確定待ち」と出し、数えない |
| 1日に2回書いてしまう | 締切の後の上書き | 行があれば書かない。pytest で守る |

## 11. 決まっていない点

1. 新しい URL にするか（spec の未決 3。§9）→ 窓口・マーケの取りまとめ
2. 影の運転の長さ（2週か3週か）→ 推奨は2週。件数と較正が確認の期の幅に入っていれば公開
3. rookie_milestones の「初優出」を、優勝戦への出走で数えるか、優出（準優を勝ち上がった）で数えるか。推奨は優勝戦への出走（race_facts.is_final）
