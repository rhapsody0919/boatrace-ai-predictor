# 全国・全場の表（候補④）— 仕様

状態: 承認済み（2026-12-04 オーナーが比べの画像6枚を見て「④は6つとも推奨どおりで良い」、窓口経由）。元の票は無い（部品化の取りまとめの候補④）。持ち主のセッション: local_b2a97497-e408-4dce-b3d6-5225a7eb7a6c（レーン A、時系列の部品）。design-reviewer の審査（2026-12-04、P1 2・P2 5）を反映した

## 目的
競合の X の「保存版」画像（全国のスリット隊形×コース別の率、24会場の出目、24会場の決まり手）を、わざわざ保存しなくても龍神でいつでも1枚で見られるようにする（オーナー 2026-12-04）。効かせたいのは再来（いつでも見に来る）。X の画像は「続きは龍神で、毎日更新」の入口にする。

今の龍神にも同じ数はある（出目分布・決まり手のタブ）。ただし1会場ずつで、24会場を横に並べた1枚が無い。

## オーナーが決めたこと（2026-12-04）

| 論点 | 決定 |
|---|---|
| 置き場 | /winning-technique の新しいタブ（URL を増やさない。canonical は ?tab を付けない今の1本） |
| 級 | 1号艇の級で切り替える（スリットの表の段で使う） |
| B1・B2 | 「B級」にまとめる |
| 出目 | 1-2-3 の率＋1-2-3 を除く上位2つ |
| スリット隊形×コース | 後に回す（前集計が無い。db-draft から別の段） |
| 既定の期間 | 直近90日 |

## レーン A が決めたこと（オーナーの表の外。審査つき）

| 論点 | 決定 | 理由 |
|---|---|---|
| 言語 | 4言語で出す | /winning-technique は TRANSLATED_PATHS の4言語のページで、タブ単位で ja だけにする仕組みが無い。ja だけにすると /en 等で日本語を出す（languages.js:74-77 で禁止）か、TAB_KEYS・AnalysisTabs・JSON-LD・TabInfo・?tab の受け付けの5か所に分岐が要る。新しいページではないので AGENTS の「新しいページは ja 専用」には当たらない（design-reviewer）。オーナーに1行で知らせる |
| タブの位置 | venue（会場の傾向）の組の**末尾** | 先頭に置くと、組の見出しを押した先（`group.tabs[0]`）と JSON-LD の順と `e2e/winning-technique-social-meta.spec.js:57-61` が変わる |
| 段1 の切り替え | 出さない | どちらの表も90日しか無く、級で切る前集計も無い。段3 で足す |
| 決まり手の印 | 下の「全場の決まり手」 | 既存の決まり R3（決まり手に良し悪しの色を付けない）と会場ページの判定にそろえる |

## 作る順

| 段 | 中身 | DB |
|---|---|---|
| 1 | タブ「🗾 全国・全場の表」と、全場の出目・全場の決まり手の2つの表（直近90日） | 変更なし（今ある outcome_distribution・venue_technique_period_stats を全会場で読む） |
| 2 | 案B の条件の残り: X から ?tab= で来たときに道具の札を畳んで表へ寄せる、会場名から「出目分布」「決まり手」のタブへ飛ぶ（会場を選んだ状態で） | 変更なし |
| 3 | スリット隊形×コースの表（隊形の絵つき。描き方は SlitShapeIcon、見本は zz-c4-cmp-5-slit-icon.jpg）と、期間・1号艇の級（全て・A1・A2・B級）の切り替え | 前集計の表とバッチを `docs/design/wt-all-venues-board/db-draft.md` に出す → system-architect → オーナーの db-apply。隊形の判定 `slitForms` を src/pure へ移す前段 |

### 段1 の PR の分け方（300行・5ファイル。新しい試験と ja 以外の locale は数えない）

| PR | ファイル | 新しい試験 |
|---|---|---|
| 1a 計算と取得 | `src/pure/allVenuesBoard.js`（新）、`src/services/venueQueries3.js` | `scripts/maintenance/verify-all-venues-board.js` |
| 1b 画面の部品 | `src/components/analysis/AllVenuesBoard.jsx`（新）・`.css`（新）、`src/locales/ja/common.json`（＋3言語）、`src/components/analysis/index.js` | — |
| 1c つなぐ | `analysisTabGroups.js`、`WinningTechniqueAnalysis.jsx`、タブの数20を固定した既存の試験3本（H5） | `e2e/all-venues-board.spec.js`、`e2e/layout/all-venues-board-layout.spec.js` |

- 1b が300行を超えるなら、出目の表と決まり手の表で部品と PR を分ける
- `scripts/generate-ai-snapshots.js:210` は ja の `analysisPage.tabs` の全キーでボット向けの HTML を作る。1b で `tabs.allvenues` を入れると、1c まではボットにだけ無いタブの節が見える。1b と 1c は同じ定時の配備（ADR-0106）に入るようにマージを頼む

## 画面（段1）
- 頭: 題「全国・全場の表」、一言「出目・決まり手を24会場まとめて1枚に」
- 375px は2つの表を縦に積み、上に飛び先のボタン2つ（出目・決まり手、押せる高さ44px）。1024px 以上は2列
- 各カードの頭に条件と更新の札（「直近90日・24会場」「{日付} 更新」）。X に切り出しても条件が残る。日付は表ごと（出目は last_updated の最大、決まり手は period_to）
- 全国の行を各表の先頭に固定。会場は場コードの順（並べ替えない）
- ?venue_code= があるときはその会場の行を `--text-primary` の線と薄い地で強調（金を使わない）
- 件数が30未満の会場の値は灰の字（number-wording.md:8）

### 全場の出目
- 列: 会場（件数）／1-2-3 の率／1-2-3 を除く上位2つ（組と率）。見出しに「3連単・艇番」
- 率 = count_90days ÷ total_races（probability 列は丸めた値なので使わない）。1-2-3 の行が無い会場は 0.0%。1-2-3 以外の組が2つに満たない会場は「—」
- 全国 = Σ(1-2-3 の count) ÷ Σ(会場ごとの total_races を1回ずつ)。全国の上位2つは組ごとに会場を足した件数の多い順
- 上位2つの並びは count の多い順、同数は組の昇順
- 色・印は付けない（会場×90日で偶然でないと言える順位は1位だけ。data-scientist 2026-12-04）
- 注: 「1〜3着がそろうレースだけ（中止・不成立と、返還で1〜3着がそろわないレースを除く）。2位以下は件数が少なく日によって入れ替わりうる」

### 全場の決まり手
- 列: 会場（件数）／逃げ・まくり・差し・まくり差し・抜き（%）・恵まれ（回）。順は `OFFICIAL_TECHNIQUE_ORDER`（src/utils/techniqueColors.js:18-25）を使う
- venue_technique_period_stats の period_days=90。率 = race_count ÷ total_races。行の無い決まり手は 0
- 全国 = Σrace_count ÷ Σ(会場ごとの total_races を1回ずつ)
- 全国と違う所の印: `judgeRateVsBaseline`（src/pure/compareBaseline.js）で、baseline は「その会場を除く全国」、zLine は `Z_LINE_VENUES`（24会場の同時比較、3.08、2026-11-26 オーナー承認）。期待の件数が10未満は関数の中で正確な二項になる。会場ページの要約と同じ判定
- 印を付けるのは逃げ・まくり・まくり差しだけ（会場の差を言えるのはこの3つまで。差しは90日と12か月の会場順位の相関 0.58、stat-findings.md:89・91）
- 印の見た目は**良し悪しの色を使わない**（R3、docs/design/race-detail-ui-unify/spec.md:33）。太字と全国との差（+5.2）を添える。印の細部は 1b の前に visual-designer に見せる
- 注: 「中止・不成立・決まり手の無いレースを除く。逃げは1コースの1着とほぼ重なる。太字は全国（その会場を除く）と偶然では説明しにくいほど違う所（逃げ・まくり・まくり差しだけ）」
- 出目の90日（今日−90〜今日、12:30 の回は当日の朝のレースを含む）と決まり手の90日（今日−90〜昨日）は終わりの日が1日ずれうる。札の日付で示す

### 断り
- 「参考値であり、結果を保証するものではありません」は既存の `dataTable.tableDisclaimer`。分析ページ共通の NoticeCard も出る
- 「投票は日本国内に住む20歳以上だけ」は `home.aiIntro.ageNotice` をタブの下に出す（新しい案内なので。AGENTS の断り）

### 訳のキー（4言語）
- `analysisPage.tabs.allvenues`（「🗾 全国・全場の表」）
- `analysisPage.features.allvenues.{name,description}`（JSON-LD）
- `analysisPage.info.allvenues.{title,dataView,tips[]}`（TabInfo は `tips.map` を呼ぶので、無いとページが落ちる）
- 表の文言は `analysisPage.allVenues.*`（新しい塊）。会場名は `venues.<番号>`、決まり手は `techniques.*`

## データの取得（src/services/venueQueries3.js）
- `getAllVenuesOutcome()`: outcome_distribution を `.order("venue_code").order("first_boat").order("second_boat").order("third_boat")` で並べてから `.range()` の輪で全件（今は約2,400行）。列は venue_code・first_boat・second_boat・third_boat・count_90days・total_races・last_updated
- `getAllVenuesTechnique90()`: venue_technique_period_stats を period_days=90 で全件（約150行。1000行に届かない）
- 失敗は throw（クライアントは throwOnError）。画面は表ごとに `InlineFetchError`

### 書き直しの最中・止まった会場への守り（design-reviewer の P1 2つ）
2つの表はどちらも会場ごとに「消してから入れ直す」書き方で、トランザクションが無い。outcome は 07:30・12:30 JST にも書き直す。止まった会場（90日に開催が無い）の outcome の行は消えずに残る。
- 会場ごとに Σcount_90days == total_races（outcome）、Σrace_count == total_races（決まり手）を確かめる。合わない会場は書き直しの途中とみなす
- outcome の会場の last_updated が表の中の最新の日より前なら「止まった会場」とみなす
- 合わない・止まった会場は「—」（止まった会場は「—（{日付}で止まっている）」）で出し、全国の行から外して「{N}会場の合計」と書く。黙って24会場の全国に見せない
- 24会場がそろわない・合計が合わないときはキャッシュしない（withCache の第4引数）
- verify に「欠けた会場」「合計の不一致」「止まった会場」の場面を入れる
- 書き手の直し（outcome の失敗の continue、止まった会場の古い行）は範囲外。持ち主へ知らせる

## 計測（マーケの取りまとめが measurement-planner で審査済み、2026-12-04）
- 全文: 共有ノート `side-session-notes/local_1378937f-0e9e-4c87-a473-47f89254cb74/wt-tab-measurement-2026-12-04.md`
- PV: 今のまま取れる。?tab= は page_view に残るので `pagePathPlusQueryString` で `tab=allvenues` を拾う。人数は totalUsers を別の要求で取る。4言語なので `/en/winning-technique?tab=allvenues` 等も足して読む
- 新規の D1・D7: 今は取れない（GA4 の cohort は着いたページで人を選べない）。定義を「初回の日にこのタブを見た同意済みの端末」にし、イベント2つ（`wt_effect_start`・`wt_effect`）で登録済みの `tab_id` を使い回す。GA4 への新しい登録は0。イベントの実装は段1 と別の PR（計測の PR）
- 計測の PR の前に、直近28日の tab 別 newUsers を見る（未検証）

## 試験
- 1a: `verify-all-venues-board.js`（全国の分母を会場ごとに1回だけ足す、0件の決まり手、1-2-3 の無い会場、上位2つの同数の並び、欠けた・合わない・止まった会場）
- 1c: `e2e/all-venues-board.spec.js`（page.route で outcome_distribution の2ページ目以降も差す。全国の行・24会場の行・1-2-3 の率・決まり手の列の順）。`e2e/layout/all-venues-board-layout.spec.js`（375・1024・1920。決まり手の7列が375px で収まるか、「まくり差し」の見出しが折れてあふれないか）
- **H5（1c）**: タブを1つ足すので、タブの数20を固定した既存の試験3本の期待を21に変える。名前と expect の数は変えない
  - `e2e/analysis-tab-emoji.spec.js:27`
  - `e2e/layout/analysis-nav-layout.spec.js:19`（1024px でナビの段の高さ <320px も見ている。venue の組が8個になるので 1c の前に測る）
  - `e2e/winning-technique-tab-groups.spec.js:11`
- タブの頭の絵文字 🗾 は4言語のどのタブとも重ならない

## 確かめていないこと（本番 DB を読まないので。持ち主か人に頼む）
- outcome_distribution に24会場がそろうか、止まった会場が今あるか、Σcount＝total_races か
- venue_technique_period_stats の period_days=90 に24会場がそろうか、6種以外の決まり手が無いか
- `scrape_job_state` の outcome_distribution_update のモード（live なら昼の書き直しが起きる）
- 決まり手の印が前の90日の窓でも同じ所に付くか（印の安定性）
- 決まり手の表（JST 00:35）が前日の結果が埋まる前（07:00）に集計していないか
- 全会場の行（約2,400行）を訪問者のブラウザから読む通信の重さ（30分キャッシュ）。段1 では観測だけ

## 決まっていないこと
- 段3 の前集計の表の形・バッチ・期間の窓（db-draft で出す）
- 段2 の X からの着地の条件（?tab= で来たときに道具の札を畳む条件）
- 決まり手の印の細部（1b の前に visual-designer）
