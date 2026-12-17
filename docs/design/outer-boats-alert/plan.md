# 5号艇・6号艇アラートと新人・女子戦の一覧: システム設計（plan）

元: [spec.md](spec.md)（FR-5 朝の生成）、承認したモック [mock/approved.md](mock/approved.md)。DB は [db-draft.md](db-draft.md)（未審査の案）
決定: オーナー 2026-12-07 モック承認・2026-12-08「plan に進む」。12/8 に URL を増やす手の止めが解けた（窓口経由、§9）
審査: system-architect・design-reviewer 2026-12-08（P1 9件を反映。§12）

## 0. 目的と最短の道

- 目的: 研究で登録した2つのモデルを本番で毎朝回す。研究の台本と同じ値を締切の前に出し、締切の後は書き換えない
- 最短の道: 今のポアロ・ワトソンと同じく、Python で推論して Node で書く。起動はイン崩れ注意度と同じ Vercel Cron→workflow_dispatch（GitHub の schedule は遅れ・欠落が常態、in-caution-nightly.yml）。新しい仕組みは作らない
- 同じ原因で直す物: 特徴量を本番用に書き直すと研究とずれる。研究の `features.py` と `more_model.py` の load() の M の部分（コース別・F・ST・前6日・地元・b2_rank）を本番の部品へ移し、研究も本番もそれを読む

## 1. 全体の流れ

```
Vercel Cron JST 07:40 と 08:10（両方とも毎回起動。冪等）
  → api/cron/outer-alert-dispatch.js → outer-alert-morning.yml（prod-jobs、concurrency group で直列）
     1. node scripts/ml/outer_alert/download.js        … models/outer_alert/v1/ の manifest の全部（C1 で8本、#4618）。無い・sha256 が manifest と違えば失敗
     2. node scripts/ml/outer_alert/export.js          … 今日の出走表＋選手の履歴の集計（RPC）を JSON に
     3. python scripts/ml/outer_alert/predict.py       … 関門 → 汎用モデル → 3連単 → 艇ごとの3着内 → 新人は成長モデル
     4. node scripts/daily/generate-outer-alert.js     … 締切の10分前より先のレースだけ、ON CONFLICT DO NOTHING
     5. node scripts/daily/generate-rookie-daily.js    … 新人の要約・節目・前日の結果の要約
        ↓
outer_alert_predictions・outer_alert_daily・rookie_daily・rookie_milestones → 画面（anon の SELECT）
```

- 時刻: 12/8 の出走表は JST 05:01〜05:08 に 132R 分が全部入った（観測は1日。影の運転はしない、オーナー 2026-12-09。初日の朝に関門の結果を見る）。最初の締切は 11/25〜12/8 で最も早い日が 08:35
- 関門（純粋関数、pytest で守る）: 6艇がそろい、研究で欠けなかった列（cls・nwr・m2・age・stage）が全部ある。満たさないレースは書かず、08:10 の回へ回す。08:10 でも満たさなければ、そのレースは出さない
- 書いた後は直さない。欠場・中止は画面の側で外す（race_start_timings の「欠」、races.cancellation_status）

## 2. 特徴量（研究と本番で同じ値にする）

12/8 に本番を claude_ro で読み、照らした。研究の `features.py` は FULL の26列。

| 特徴量 | 研究 | 本番の朝 | 扱い |
|---|---|---|---|
| boat・cls・nwr・lwr・m2・age | race_entries | 同じ（12/8 は 792/792 埋まる） | 差なし。lwr の0は NaN（研究と同じ） |
| v・rn・grade | race_facts | race_facts の今日の行は欠ける（12/8 10:38 で 123/132R）。races・race_series と特別な節の補正（loadJudgeInputs）から、race_facts と同じ部品（`raceFactsMain.js`）で作る | 部品の共有で差なし |
| stage・fixed_course | race_facts.stage_raw（元は race_conditions.race_stage） | 同じ列 | 12/8 10:38 は stage_raw 123/123 が埋まり、series_day は 19/123。朝の埋まり方は初日の朝から関門の記録で見る。欠ければ関門で書かない |
| sd | race_facts.series_day | race_conditions.series_day が無ければ `deriveSeriesDay`（`raceSeriesLookup.js`）で補う | DB も後からこの規則で埋まるので、研究の値の作り方と同じ。節の途中に丸一日の中止があると+1ずれる（既知、0.26%） |
| female・n_female | レースの日より前に field_gender='female' のレースに出た（2019-04〜、has_result だけ） | RPC で選手ごとの「最初の女子戦の日」 | 差なし。racer_sex は使わない |
| days_since_debut・rookie・n_rookie | has_result の走の最初の日（2019-07-01 以降の選手だけ）。今日が初出なら0 | RPC の「最初の走の日」と今日の出走表の小さい方 | 差なし。**公式のデビュー日は使わない**（下の注） |
| maezuke・form・race_maezuke_max_outer | run_facts の月ごとの集計、前月末まで | RPC で直近9か月の月ごとの集計（研究の monthlySql と同じ式） | 差なし |
| nwr_rank・nwr_minus_b1・n_a1・b1_cls・gap_band・venue_boat | レースの中の相対 | 同じ計算 | 差なし |
| （使わない）b2・b2_rank・w | ボート2連率・その順位・体重 | 読まない | 12/9 の検証で外した（§3）。体重は学習（B の登録体重）と本番（出走表の当日の体重）で意味が違い、抜いても 2023 で悪くならない。ボート2連率は抜いた方が良い |
| home（M） | 支部の都道府県が会場の都道府県と同じか（研究の more_model.py の VENUE_PREF。支部が無ければ NaN） | race_entries.branch と同じ表 | 本体の期の 2026-02〜09 は branch が大半欠け。モデルは home の欠けを学んでおらず（分岐91個が全部欠けの扱い None）、NaN は 0（地元でない）と読まれる。朝は出走表の取得の前で branch がほぼ空なので、racer_profiles.branch で埋める（export.js、data-scientist 2026-12-12） |
| c_n・c_win・c_top3（M） | run_facts のその艇番のコースに入った走の数・1着率・3着内率。直近12か月・前月末まで、5走未満は NaN | RPC の月×コースの集計（db-draft の course） | 研究の fetch_more.js の courseSql と同じ式にする |

窓に走が無いときの規則（研究の window_sums に合わせる）: c_n・f6・sr_n は 0、c_win・c_top3・st6・sr_pts は NaN。研究で c_n が NaN になる行（そのコースに全期間で一度も入っていない選手。全期間には後の月も含まれる、2024 年以降で 554 行）は本番では 0 になる。既知の差として記録し、pytest の純粋関数で守る

| f6・st6（M） | 直近6か月・前月末までの F の数と、F・L を除く ST の平均（10走未満は NaN） | RPC の月ごとの集計（fl・st_n・st_sum） | 公式の F 数（期で数え直す）とは別。f_count は使わない |
| sr_pts・sr_n（M） | 同じ選手・同じ会場で、レースの日の前6日（当日を含まない）の走の着順点（10・8・6・4・2・1、着の無い走は0点で数える）の平均と走数 | RPC の直近の走（db-draft の recent） | has_result のレースの走だけを数える（研究の features-all と同じ） |

成長モデルの入力（GBM_COLS）:
- lp3 は汎用モデルの p3 から作る
- 履歴の列（n_runs・avg10・avg30・trend・top3_20）は研究の `history()` と同じ規則で作る
  - has_result のレースの走だけを (日, R) の順に並べる
  - pos=7（失格・欠場）は6に丸める
  - 同じ日の2走目以降も、前日までの値にそろえる
- RPC は新人の全部の走（デビューから前日まで）を返す。1人あたり数百行（推定）

新人の定義:
- 汎用モデルの rookie 列: 研究どおり「初出が 2019-07-01 以降で730日以内」
- 画面の新人（is_rookie・成長モデル・rookie_daily）: 成長モデルの定義で「登録番号 >5069 で730日以内」。5069 は manifest で固定する

例外（オーナー 2026-12-17）: 選手ページの見出しの札だけは、公式の登録期から「1年目・2年目」と出す（`docs/design/race-rookie-badge/spec.md` の「新人の定義」の例外、PR #5090）。この画面の新人（上の「登録番号 >5069 で730日以内」）の定義は変えない。札と警報で対象が時期によって少しずれる。

公式のデビュー日を使わない理由（spec の未決 4。spec も直した）:
- racer_profiles には登録期しかない（列で確かめた）
- 研究は「表での初出の日」で学んだ
- run_facts は 2019-04-01 から途切れずにある

集計の経路（RPC）:
- 朝のジョブの鍵は service_role の PostgREST だけで、GROUP BY を流せない
- そこで `outer_alert_racer_history(p_racer_ids int[], p_before date, p_rookie_min int)` を作る（db-draft。export.js が100人ずつ呼ぶ）。返すのは選手ごとの「最初の走の日」「最初の女子戦の日」、月ごとの集計、新人の走の行
- 対象は今日の出走の約800人で、全期間を読まずに済む
- 実行できるのは service_role だけ

days_since_debut は年とともに学習の範囲を超える。730日の判定には効かない。§6 の較正の見張りで見る。

## 3. モデルと固定する値（`scripts/ml/outer_alert/manifest.json`）

- 汎用モデル `outer_alert_v1.txt`: 研究の M2（FULL の26列＋足した8列＝地元・コース別成績3列・F 数・平均 ST・今節の前日までの着2列、2023年まで、400回、seed 7、λ 0.6/0.5。研究の m2_build.py、置き場 stage1/m2/more_model_M.txt）と sha256。12/8 に旧 FULL から M へ差し替え、12/9 の検証（事前登録 2026-12-09/verify-m-prereg.md の V5・V6）で体重・ボート2連率を外した。1着 log loss は M と同じ水準で、確認の期・本体の期とも FULL より良い（数は非公開の記録）。差の大部分はコース別成績と今節の前日までの着から来る
- 検証（12/9、V1〜V12）: seed・λ・月ごと・返還・集団・帯の幅・2019 年の欠け・学び直しのどれも結論を覆さない。2025-12-02 までで学び直すと本体の期で少し良くなるが線に届かず、v1 は固定。定期の学び直しは次の版の候補
- 本番に近い期の記述: w・branch が埋まった 2026-10-01〜12-05（9,907R）でも、M が FULL より良く、アラートの率も本体の期と同じ水準（数は非公開の記録）
- 成長モデル `rookie_growth_v1.txt`: 研究ではメモリの中だけで、保存していない。研究の `remeasure_m.py` の rookie() と同じ作りで学び直して保存する
  - 入力: M2 の期の外の予測（stage1/m2/m-preds-explore.pkl）と features-all.pkl。学習は 2020〜2022、回数は gbm_rounds の早止めで 193回に固定。deterministic=True・num_threads=1
  - 照合: 本体の期の logloss・AUC・平均の予測が stage1/m2/remeasure-m.json の rookie と小数第4位まで一致すること。2023 も学習に入れるなら測り直しが要る
- 線: 5号艇 0.6537・6号艇 0.5903（2023 年の C1 の期の外の予測の3着内の上位5%、新人を含めて引く。研究の cond_alert.py。前の HS 版は 0.6061・0.5095）
- 帯の境目（2023 年の C1 のアラートの3分位）: 5号艇 0.6877・0.7344、6号艇 0.6261・0.6821（前の HS 版は 0.6426・0.6897、0.5530・0.6165）
- 帯の実績（確認の期、C1 版。本番と同じく新人の艇を除いて数えた。研究の cond_alert.py prod と同じ手順）: 5号艇 1,266/1,842・1,317/1,844・1,402/1,801、6号艇 1,066/1,755・1,339/1,961・1,414/1,883。確認の期の5号艇は帯2と帯1の差の95%の幅が0をまたぐ（帯の順は点では保たれる）。前の HS 版（新人を含む）は 5号艇 1,336/1,982・1,314/1,825・1,378/1,786、6号艇 1,189/1,966・1,266/1,870・1,415/1,906。seed を替えると帯の率は最大約3pt 動く（検証 V4）
- 6艇の2着内・3着内と3連単120組・木: 2着・3着を直に学んだ C1（研究の cond_model.py。2着は1着の艇を条件に残り5艇、3着は1・2着を条件に残り4艇を LightGBM で学び、seed 7・8・9 の3本を seed ごとに割り直して平均。6本の sha256 は manifest）。120組は p_win × P(j|w) × P(k|w,j)、表の2着内・3着内はその周辺（オーナーの決定 2026-12-09、#4618。艇ごとの isotonic はやめた）。本番の列と確率が研究の台本とビットで一致することを pytest の固定値で守る
  - 5・6号艇アラートの線・帯も同じ C1 の3着内で引く（依頼元 2026-12-09。研究の測り直しで C1 版は帯の実績が HS 版以上、帯の順も保たれる）。表と札は同じ値。新人の成長モデルの入力だけ M2→Henery–Stern（λ）の3着内（その値で学んだため）
- 新人の艇はアラートを出さない（db-draft の CHECK）
  - 汎用モデルは新人を約2倍に見る（M2 で1年以内 0.114 対 実際 0.062、本体の期）。帯の実績は新人を含む全体の値なので、新人の艇には当てはまらない
  - 外れるアラートの数は実装の PR で数える
- Python の依存は `scripts/ml/outer_alert/requirements.txt` で研究と同じ版に固定する（lightgbm 4.7.0・pandas 3.1.2・numpy 2.4.6・scikit-learn 1.9.1）
- モデルは自動で学び直さない。変えるときは研究で登録し直し、manifest の版と帯の実績を測り直す
- Storage への上げは鍵を使うのでオーナーが行う。置き場は `poirot/models/outer_alert/v1/`。今の `storage-models.js` の MODEL_FILES には足さない（ポアロのジョブに混ぜない）

## 4. 表（SQL は db-draft.md）

```mermaid
erDiagram
  races ||--o| outer_alert_predictions : race_id
  outer_alert_predictions {
    text race_id PK
    date race_date
    int_array racer_ids
    real_array p_win
    real_array p_top2
    real_array p_top3
    real_array p_top3_rookie
    boolean is_female_race
    smallint alert5_band
    smallint alert6_band
    jsonb inputs
    text model_version
  }
  outer_alert_daily {
    date race_date PK
    jsonb boats
    jsonb alerts
    jsonb calib
    jsonb rookie_day
    jsonb rookie_monthly_avg
  }
  rookie_daily {
    date race_date PK
    integer racer_id PK
    date first_run_date
    jsonb monthly_top3
  }
  rookie_milestones {
    integer racer_id PK
    text kind PK
    date achieved_on
    text race_id
  }
```

- outer_alert_predictions は1レース1行で、艇ごとの値は配列に入れる
  - 1文の INSERT でレースが丸ごと入るか、入らないかのどちらかになる。書きかけが出ない
  - 書くのは `ignoreDuplicates: true`（ON CONFLICT DO NOTHING）。先に読んで有無を確かめない。読むと1000行で切れ、締切の前のレースを上書きしうる
  - 新人の艇は p_top3_rookie を持ち、画面は p_win・p_top3 を出さない（spec FR-4）
- outer_alert_daily は前日の要約で、毎朝1行書く
  - 艇ごとの全レースの n・3着内、アラートの n・3着内
  - 新人全体の月ごとの3着内の平均（FR-2 の点線）
  - 画面は直近30日の普段の率をこの31行から出す。race_facts を毎回ページ送りで読まない
- rookie_milestones（初勝利・初優出＝優勝戦への出走・初の3着内）は ON CONFLICT DO NOTHING で書く
  - 前日の分を race_facts と照らし、結果の訂正で消えた節目は消す
  - 過去の分は同じ規則の CLI で埋める
- 外部キーは付けない。races の作り直しで CASCADE すると、二度と作れない締切の前の値が消える。参照の確かめは、書き手と見張りで行う

## 5. 画面への経路（`src/services/predictionQueries*.js` に名前付きで足す）

| 画面 | 読む物 |
|---|---|
| 今日のアラート（FR-1） | outer_alert_predictions の今日で、帯のある行。欠場・中止は race_start_timings・races.cancellation_status で外す |
| 昨日の結果 | outer_alert_daily.alerts（昨日の帯のある行の着と除外の印。朝のジョブが service_role で race_facts から作る。anon は race_facts を RLS で読めず0行になる、212） |
| 直近30日・普段の率 | outer_alert_daily の31行 |
| 新人と節目（FR-2） | rookie_daily（今日）・rookie_milestones（直近7日）・outer_alert_daily.rookie_monthly_avg |
| 今日の女子戦（FR-3） | outer_alert_predictions.is_female_race（朝の出走表と racer_sex で決める。race_facts の今日の行は欠けうるため）。0件の日の「次の開催」は §11 |
| レース詳細（FR-4） | その race_id の1行（見込みの元の値は inputs。race_entries は後で上書きされうる）、帯の実績（manifest の写しを `src/constants` に）、展示の進入（既存の取得）、確定後の着（race_results。`src/services/raceQueries3.js` の型） |

- 女子戦の1号艇の1着率の表は、研究の固定の値を文に置く（29,531R 対 337,914R、2019-04〜2025-12）
- 失敗は throw し、InlineFetchError を出す。「0件」と取り違えない
- 新しい表は ADR-0116 の中継（RELAY_TABLES）に無いので、Supabase を直に読む。締切の後は値が変わらないので、後で中継に載せる候補になる

## 6. 見張り

- data_health（`coverageSpec.js`）: 締切が 08:20 より後のレースのうち、行のあるレースの割合
- job-watch: workflow の失敗
- 較正（月1回、`scripts/maintenance/outer-alert-drift.js`、記述だけ）: 前月の帯ごとの実際の率を manifest の値と比べる。二項の95%の幅を外れたら Slack。1日の件数が7日続けて確認の期の5〜95%の外でも Slack。モデルは自動で変えない

## 7. 検証

| 何を | どこで | 条件 |
|---|---|---|
| 関門・締切・帯・新人の定義・配列の組み立て | `scripts/ml/outer_alert/tests/`（pytest。モデルの要らない純粋関数） | CI の ml-tests に載せる（人の PR H1） |
| Python の一致 | 手元（モデルは Storage にあり CI には鍵が無い） | 本体の期の1か月の全レースで、export→features→predict の値が研究の more_model.load() の出力（M_DROP=w,b2,b2_rank、FULL の26列＋M2 の8列）と stage1/m2/more-preds-main.pkl の p_M と 1e-6 以内 |
| 朝の値の一致 | 6a の PR と本番の初日 | 例のレースで、本番の朝の特徴量と研究の台本の値を1行ずつ照らす（spec FR-5 の受入）。朝に作った特徴量は Actions の artifact（30日、ops-draft §1）に JSON で残し、初日の翌日に組み直した値と比べる |
| 取得と画面 | `e2e/outer-alert.spec.js`（表に行ができてから録る）・layout | アラート・昨日の結果・新人・カード・0件の日 |

## 8. PR の順（1本は300行・5ファイル以内。H は人の PR）

```
1  この plan・db-draft（docs）
2  研究の台本と結果を stat-findings に（研究の枝）
H1 quality-gates.yml の ml-tests に scripts/ml/outer_alert/tests を足す
3  features.py（研究から移す）・predict.py・manifest・requirements・純粋関数の pytest
4  成長モデルの学び直しと照合 → オーナーが Storage に上げる
5  マイグレーション（人、db-draft から）→ オーナーの db-apply
6a export.js・generate-outer-alert.js・download.js（scripts/lib・.upsert( は人の判断の道。config/pr-path-rules.json）
6b generate-rookie-daily.js・節目の過去分の CLI
H2 outer-alert-morning.yml・job-watch.yml・job-watch.json → master で手動の dispatch で確かめる
6c api/cron/outer-alert-dispatch.js・analogyDispatch.js の1行・registry.js・workflowCoverage.js（H2 の後。verify-analogy-dispatch が workflow のファイルを読む）
H3 vercel.json の cron（UTC 22:40・23:10）→ オーナーが scrape_job_state を off → live（影の運転はしない、オーナー 2026-12-09）
7  画面: FR-1 → FR-4 → FR-2 → FR-3（1画面1PR、ファン評価と mock-diff-checker）
8  見張り（§6）
ADR 締切の前の値を固定する・モデルを sha256 で固定し自動で学び直さない・外部キーを付けない（ワトソンの上書きと逆の方針なので記録する）・facts から作った新人の節目と月の集計を匿名に出す（ADR-0113 決定4 の追記、226 と同じ）
```

## 9. 公開の日取り

- 12/8 のオーナーの決定で、URL を増やす手の止めは外れた。/holmes は検索に出す（noindex を外す）。ほかの URL を増やす手と出す日をずらさない（オーナー 2026-12-08、data-scientist の「1週ずつずらす」の推奨より優先）
- 今の案は既存のトップ・/today・レース詳細の中に置き、URL を増やさない。公開は本番の朝の行が1夜分できて、画面の e2e を録れた後（影の運転はしない、オーナー 2026-12-09）
- 公開の条件（目安、根拠なし）: 初日の全レースで、朝の特徴量と翌日に組み直した値の列ごとの不一致が 1% 以下、p_top3 の差の最大が 0.01 以下。合わなければ公開の前に表を消して作り直す（§10 の公開の前の戻し）
- 朝の関門の記録に M の入力の埋まりを足す: branch の非 NaN 率、course の行がある選手の割合。前日の race_facts の has_result の割合と、今日の選手の course の行の割合が一定以上でなければ書かず、08:10 の回へ回す（前日の結果が入っていない朝を値の固定から外す）

## 10. 壊れ方と戻し

| 起きること | 壊れ方 | 備え |
|---|---|---|
| 出走表・段が欠ける | そのレースが出ない | 関門で書かず、08:10 に再挑戦 |
| 07:40 と 08:10 が重なる | 二重に書く | concurrency の group と ON CONFLICT DO NOTHING |
| 手順5だけ失敗 | 新人・前日の要約が欠ける | workflow が赤になる。08:10 で埋まる（冪等な upsert） |
| モデルの取り違え | 全部の値がずれる | sha256 で止める |
| 結果の訂正 | 節目が誤る | 前日の節目を race_facts と照らす |

- 戻し（公開の前）: 表を消してよい
- 戻し（公開の後）: 画面を外し、ジョブを止めるだけにする。締切の前の値は作り直せないので、表は残す

## 11. 決まっていない点

1. 新しい URL にするか（§9）→ 窓口・マーケの取りまとめ
2. （済）影の運転はしない（オーナー 2026-12-09）。初日の朝の関門の記録と §7 の照合で代える
3. 女子戦の0件の日の「次の開催」: race_series の題（ヴィーナス・レディース等）で決めるかを、official-data-spec に確かめる

## 12. 審査の反映（2026-12-08）

| 指摘 | 対応 |
|---|---|
| GRANT が無いと anon が読めない（076） | db-draft を 226 の型に（REVOKE ALL・GRANT SELECT・DROP POLICY IF EXISTS） |
| 先に読む書き方は1000行で切れ、書きかけが固定される | 1レース1行＋ON CONFLICT DO NOTHING |
| 入力が欠けたまま固定される | 関門（§1） |
| stage も朝に欠けうる | §2 に足し、関門の列に入れた |
| female の定義の書き違い | 「レースの日より前」に直した |
| 朝のジョブは GROUP BY を流せない | RPC（§2・db-draft） |
| pytest を CI が回さない | H1 を足し、モデルの照合は手元と本番の初日に |
| analogyDispatch の1行が workflow より先だと verify が赤 | §8 の順（H2 → 6c） |
| 成長モデルの列・新人の定義・今日デビューの選手 | §2 に足した |
| 普段の率を画面がページ送りで数える／平均の点線の出どころ | outer_alert_daily |
| 新人の艇のアラート | 出さない（§3） |
| storage-models.js は sha256 を見ず、欠けても続く | 専用の download.js |
| 公開の後の DROP は取り返せない | 戻しを2段に |
