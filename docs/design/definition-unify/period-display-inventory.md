# 集計期間の見せ方の棚卸し（2026-11-30）

<!-- inventory: what=集計期間の見せ方（訳のキー・JSX の直書き、行1〜150）; key=部品:行×訳のキー; as-of=2026-11-30 -->

依頼: オーナー 2026-11-30「集計期間がだらだらと文で書かれていて美しくない。『?』のような印にして hover で見せたい」を受け、先に全部を洗い出す（見せ方だけ。決まりも部品も変えない）。

- 時点: origin/master b289600d2
- **件数は未検証**。grep（期間語）で拾った訳のキーと JSX の直書きを、今の文・使用箇所・字数から機械で分けたあと、目で通した物。型・案は審査（visual-designer・data-scientist、11/30）の分け方を当てはめた **想定** で、行ごとに人が確かめたものではない
- 値の期間と札の正しさは `windows-inventory.md`（窓の棚卸し、11/29）が持つ。この表の「窓」の列は、文に出てくる語から引いた同ファイルの節（§1 公式・§2 90日・§3 180/365/730日・1年・2年・§4 走数・§5 節・期・§6 全期間・入れ替え・固定の期間）で、部品ごとの F-xxx への突き合わせはしていない
- 指標の行ID（race-・racer-・tool-・venue-・list-・acc-）は `indicator-parts/inventory/` を参照。新しい ID は振っていない
- 見せ方の決まりは `indicator-parts/plan.md` §14（値・母数・期間を値の横に短く、説明は「?」へ）
- 表は 2 ファイルに分けた: `period-display-inventory.md`（この要約と行 1〜150）、`period-display-inventory-2.md`（行 151〜352）

## 0. 拾い方と除いた物

- 訳: `src/locales/ja/common.json` の文字列のうち、期間語（集計期間・期間・直近N日/走/期/年・過去N日・入れ替え・全期間・前日まで・今節・今期・前期・2025年12月以降・時点・N走 等）を含む物から、期間・母集団・時点を書いていない物（ニュースの文面・会員の案内・FAQ の一般文・お気に入り・メタ説明）を除いた 312 件。他の言語（en 等）は ja と同じキーなので数えない
- JSX 直書き: 画面の部品に直に書かれた期間の文 40 件（コメント・console・管理画面・利用規約等は除く）
- 使用箇所は訳のキーの文字列を grep した最初の行（末尾の「?」は、キーの末尾の語だけで一致した推定、「+」は一致が複数）。キーを組み立てて呼ぶ部品（`t(\`...${x}\`)`）は「動的参照・未特定」とした（87 件）
- 字数は日本語の文字数（JSX 直書きの長い文は引用した部分の字数＝下限）。{{…}} の差し込みは文字として数えた
- 出し方の分けは訳のキーの語尾（Note・Title・Legend・hint 等）と字数からの機械分け。`termHints.*` は既に「?」の中

## 1. 要約

| 今の出し方 | 件数 |
|---|---|
| 値の下の文 | 116 |
| 注の段落 | 88 |
| 値の横の短い札 | 42 |
| 「?」の中 | 33 |
| 見出し | 31 |
| 列見出し・札 | 22 |
| 空・失敗・待ちの文 | 19 |
| 開閉の見出し | 1 |

| 型（複数に当たる行は両方に数える） | 件数 |
|---|---|
| A 同じ画面に期間の違う値が並ぶ | 40 |
| B 同じ呼び名でも母集団が違う（公式と別物） | 35 |
| C どの時点の値かを決める | 85 |
| D 小標本の印の根拠になる | 22 |
| なし | 198 |

| 案（「案B なら」の想定） | 件数 |
|---|---|
| 札で残す | 130 |
| 「?」の頭へ | 79 |
| 両方（札を残し、長い文は「?」へ） | 82 |
| 変えない | 61 |

注: 型 A・B の行に付く「一致しない1文」は、案が「札で残す＋一致しない1文」または「両方（…一致しない1文は残す）」の行。走数（母数）は畳まない。

**例外（オーナー 2026-12-12、§14 の母数）**: 出走表の勝率・2連率・3連率（基本情報の6艇の横棒と、開いた欄の期別の箱の「出走表の値（全国）」）は、走数を出さず、集計期間だけを「?」の頭に出す。
- 原文: 「横棒と期別の箱の母数（走数）は、今は出さずに集計期間の「?」だけにしてよい」（取りまとめのセッション経由）
- 理由: 公式の出走表も走数を出さない。同じ窓で数えるには新しい DB の集計が要るので、DB の案は作らない。
- 窓は全国＝節の初日の月を含む6か月、当地＝2年前の1月1日〜前検日の前日。どちらも今節を含まない（`docs/knowledge/data-definitions.md`、`src/pure/racecardRateWindow.js`）。

### 長い文（40字以上）の上位15

| 字数 | 部品:行 | 訳のキー | 今の出し方 | 型 |
|---|---|---|---|---|
| 256 | （動的参照・未特定） | `termHints.prevResult` | 「?」の中 | C |
| 254 | `src/components/race/RaceStConsiderationCard.jsx:292?` | `termHints.stBreakout` | 「?」の中 | なし |
| 248 | `src/components/race/RaceMeetTabForecast.jsx:251` | `meetTab.forecastDetail` | 値の下の文 | B,C |
| 244 | `src/components/race/RaceStConsiderationCard.jsx:458` | `stConsideration.caveat` | 注の段落 | D |
| 214 | `src/components/race/basic-info/RacerMotorBand.jsx:129?` | `termHints.racerMotorBand` | 「?」の中 | B,C |
| 203 | （動的参照・未特定） | `analysis.motor.genTrend.noteExhibitionDiff` | 注の段落 | C |
| 203 | `src/components/race/RaceMeetTabSparks.jsx:48?` | `termHints.meetSparks` | 「?」の中 | C |
| 201 | `src/components/analysis/MotorGenerationTrend.jsx:44?` | `termHints.motorGenTrendExhibitionDiff` | 「?」の中 | C |
| 195 | `src/components/race/RaceMeetTabForecast.jsx:236` | `meetTab.forecastNote` | 注の段落 | なし |
| 192 | `src/components/race/analogy/DataSources.jsx:57?` | `aiPredictionTab.analogy.sources.factsWind` | 値の下の文 | C |
| 188 | `src/components/race/analogy/DataSources.jsx:55?` | `aiPredictionTab.analogy.sources.factsItems` | 値の下の文 | A,C |
| 175 | `scripts/lib/racerSeasonStats.js:29?` | `termHints.flyingCount` | 「?」の中 | A,C |
| 168 | `src/components/analysis/MotorConditionDrillSections.jsx:198` | `analysis.motor.usageHistoryNote` | 注の段落 | なし |
| 155 | `src/components/race/MeetFormTrendCard.jsx:151` | `beforeInfo.meetFormNote` | 注の段落 | なし |
| 155 | `src/components/race/RaceWakuInfoTabBody.jsx:32` | `wakuInfo.note` | 注の段落 | A |

40字以上は全部で 179 件（全体の 51%）。

### 画面ごとの件数

| 画面 | 件数 |
|---|---|
| 分析 モータ | 40 |
| レース詳細 AI予想（ソナー） | 37 |
| レース詳細 基本情報（選手） | 28 |
| レース詳細 枠情報 | 28 |
| 「?」ヒント（共通） | 26 |
| 選手ページ | 26 |
| 分析 案内文 | 23 |
| 分析 会場 | 19 |
| レース詳細 その他 | 16 |
| レース詳細 今節タブ | 16 |
| レース詳細 基本情報 | 15 |
| レース詳細 直前情報 | 13 |
| 会場ページ | 13 |
| AI用コピー文 | 11 |
| 出走表のデータ表 | 10 |
| 分析 選手 | 7 |
| イン崩れ・実績 | 5 |
| 節ページ | 5 |
| 説明ページ（ポアロ） | 5 |
| 的中実績 | 3 |
| ダイジェスト | 3 |
| 説明ページ（マイクロフト） | 2 |
| 履歴 | 1 |

## 2. 一覧

列: 型 A=同じ画面に期間の違う値が並ぶ／B=同じ呼び名でも母集団が違う／C=どの時点の値かを決める／D=小標本の印の根拠／なし。案は札で残す（6字ほどまでの呼び名を値の横か列見出しに）・「?」の頭へ（日付の範囲・何を除いたか・なぜ違うか）・両方・変えない。

| 画面 | 部品:行 | 訳のキー | 今の文 | 今の出し方 | 字数 | 型 | 案 | 窓 |
|---|---|---|---|---|---|---|---|---|
| イン崩れ・実績 | `src/components/analysis/InCautionAccuracyChart.jsx:262` | `accuracy.inCaution.notePre` | 公開前の検証: 公開前のレースに、同じ作り方の値（前日までの過去レー… | 値の下の文 | 58 | C | 両方（札＋「?」へ） | — |
| イン崩れ・実績 | `src/components/race/TodaysVolatilityHighlights.jsx:276+` | `inCaution.listNote` | 割合は、1号艇と、他の艇で一番高い全国勝率の差（勝率差）が同じくらい… | 注の段落 | 109 | なし | 「?」の頭へ | — |
| イン崩れ・実績 | `src/components/race/VolatilityDisplay.jsx:189` | `volatility.collectingDataDesc` | この会場のイン崩れ傾向を判定するための実績データを蓄積中です。運用開… | 空・失敗・待ちの文 | 53 | なし | 変えない | — |
| イン崩れ・実績 | `src/components/race/RaceAiPredictionTab.jsx:318+` | `volatility.description` | 過去90日・同会場のレースと比較した、1号艇が崩れやすいかどうかの相… | 値の下の文 | 39 | なし | 札で残す | §2 |
| イン崩れ・実績 | `src/components/accuracy/VolatilityAccuracySection.jsx:119` | `volatilityAccuracy.title` | 🌪️ イン崩れ予測の実績（2026年8月11日以降） | 見出し | 26 | なし | 札で残す | — |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.avgSt` | 公式の出走表と同じ平均ST（秒、公式の期別成績・全会場。小数2桁。「… | 値の下の文 | 77 | B | 両方（札＋「?」へ。一致しない1文は残す） | §5・§1 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.avgSt30` | 前日までの直近30走の本番STの平均（秒、F・Lを除く。龍神ソナー・… | 値の下の文 | 58 | C | 両方（札＋「?」へ） | §4 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.courseRate` | 今回と同じ枠番で走った直近1年のレースの1着率（1着数/出走数） | 値の下の文 | 32 | なし | 札で残す | §3 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.exhibition` | 当日の展示タイム（秒）。括弧付きの値は当日の展示前のため、代わりに出… | 値の下の文 | 49 | なし | 「?」の頭へ | §2 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.expectedCourseWinRate` | 想定コース（枠なり）に直近3期で進入したときの1着率（1着数/進入数… | 値の下の文 | 35 | なし | 札で残す | §5 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.motor` | このモーターの過去90日（モーター入れ替え後の分のみ）を当サイトで集… | 値の下の文 | 61 | A,B,C | 両方（札＋「?」へ。一致しない1文は残す） | §2・§6・§1 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.returnRate` | その選手がこの枠番で走った過去180日の単勝の実績値。参考値で、結果… | 値の下の文 | 45 | D | 「?」の頭へ | §3 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.st` | 過去90日の展示STと本番STのズレの平均（秒）。±の後の数字が小さ… | 値の下の文 | 51 | なし | 「?」の頭へ | §2 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.technique` | その選手が1着になったときの決まり手で最も多いもの（括弧は過去90日… | 値の下の文 | 53 | なし | 「?」の頭へ | §2 |
| AI用コピー文 | （動的参照・未特定） | `aiCopy.note.winRate` | F1・F2は出走表の今期フライング本数、「(今節)」付きはそのうち今… | 値の下の文 | 79 | A,C | 両方（札＋「?」へ。一致しない1文は残す） | §5 |
| AI用コピー文 | `src/utils/aiCopyText.js:248` | `aiCopy.premiseExhibitionUnpublished` | 展示: 未反映（展示前、またはこのページを開いた後に発表されたため、… | 値の下の文 | 93 | なし | 「?」の頭へ | §2 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/ConditionFactsTab.jsx:341?` | `aiPredictionTab.analogy.facts.firstDayNote` | 初日は前日までの着順点が無いので、今節の平均着順点は出していない | 値の下の文 | 32 | C | 両方（札＋「?」へ） | §5 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/ConditionFactsTab.jsx:298` | `aiPredictionTab.analogy.facts.foot.finalNcr` | 優勝戦に絞ったときは、今節の平均着順点を出していない（優勝戦の枠は準… | 値の下の文 | 74 | C | 両方（札＋「?」へ） | §5 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/ConditionFactsTab.jsx:299` | `aiPredictionTab.analogy.facts.foot.series` | 今節の平均着順点は、節の序盤（1〜2走）の値も含めて出している（過去… | 値の下の文 | 60 | なし | 「?」の頭へ | §4・§5 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.motor_2.label` | モーター2連率（公式・節の時点） | 見出し | 16 | C | 両方（札＋「?」へ） | §1 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.recent_win30.desc` | その選手の直近30走で1着だった割合（選手の成績） | 「?」の中 | 25 | なし | 変えない | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.recent_win30.label` | 直近30走の1着率 | 列見出し・札 | 9 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.recent_win30.short` | 直近30走1着率 | 列見出し・札 | 8 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.series_score.desc` | この節の前日までのレースの着順を、1着10点・2着8点・3着6点・4… | 「?」の中 | 93 | C | 変えない | §5・§1 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.series_score.label` | 今節の平均着順点（前日まで） | 見出し | 14 | C | 両方（札＋「?」へ） | §5 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.series_score.short` | 今節の着順点 | 列見出し・札 | 6 | なし | 札で残す | §5 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.st_mean30.desc` | その選手の直近30走のスタートタイミングの平均（小さいほど早い） | 「?」の中 | 32 | なし | 変えない | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.items.st_mean30.label` | 平均ST（直近30走） | 列見出し・札 | 11 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/FactCard.jsx:348?` | `aiPredictionTab.analogy.facts.noteEarly` | 節の序盤（前日までの走が少ない艇がいる）は、差が小さめに出やすい | 値の下の文 | 32 | C,D | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.wind.foot` | {{venue}}で風{{band}}だったレースで、各艇番が{{f… | 注の段落 | 130 | C | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | `src/components/analysis/WeatherInEscapeChart.jsx:215?` | `aiPredictionTab.analogy.facts.wind.footWave` | {{venue}}で{{band}}だったレースで、各艇番が{{fi… | 注の段落 | 129 | C | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.facts.wind.heading` | 今日の風・波（風{{wind}}m・波{{wave}}cm）に近いレ… | 値の下の文 | 45 | C | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/WindWaveFacts.jsx:43?` | `aiPredictionTab.analogy.facts.wind.headingWind` | 今日の風（{{wind}}m）に近いレースでは（今日の波{{wave… | 値の下の文 | 49 | C | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/DataSources.jsx:87` | `aiPredictionTab.analogy.notes.period` | 期間 | 値の横の短い札 | 2 | なし | 札で残す | — |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.outlook.dir.higher.pastSt` | 6艇の中で平均ST（直近30走）が遅いほど見込みが上がる | 値の下の文 | 28 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `scripts/lib/racerProfileSync.js:102?` | `aiPredictionTab.analogy.outlook.dir.higher.recent` | 6艇の中で直近30走の1着率が高いほど見込みが上がる | 値の下の文 | 26 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.outlook.dir.lower.pastSt` | 6艇の中で平均ST（直近30走）が早いほど見込みが上がる | 値の下の文 | 28 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `scripts/lib/racerProfileSync.js:102?` | `aiPredictionTab.analogy.outlook.dir.lower.recent` | 6艇の中で直近30走の1着率が低いほど見込みが上がる | 値の下の文 | 26 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.outlook.groups.pastSt` | 平均ST（直近30走） | 値の横の短い札 | 11 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `scripts/lib/racerProfileSync.js:102?` | `aiPredictionTab.analogy.outlook.groups.recent` | 直近30走の成績 | 値の横の短い札 | 8 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/scenario/ScenarioEntryStep.jsx:43?` | `aiPredictionTab.analogy.scenario.agreeSource` | 全国・{{since}}以降の{{n}}レース | 値の下の文 | 23 | なし | 札で残す | — |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/SlitHint.jsx:254?` | `aiPredictionTab.analogy.scenario.hintFilled` | {{boats}}号艇はこのコースの走が5走未満なので、「全体」（コ… | 「?」の中 | 53 | D | 変えない | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/SlitHint.jsx:248?` | `aiPredictionTab.analogy.scenario.hintPicCourse` | 各選手が、今日のコースで枠なりだったときの直近30走の平均ST（期間… | 「?」の中 | 99 | A | 変えない | §3・§4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/SlitHint.jsx:251?` | `aiPredictionTab.analogy.scenario.hintPicOverall` | 各選手の直近30走の平均ST（コースを問わない）。コースごとのスター… | 「?」の中 | 66 | なし | 変えない | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/SlitHint.jsx:262?` | `aiPredictionTab.analogy.scenario.hintVenueFoot` | {{venue}}での平均STは参考（直近30走まで）。 | 「?」の中 | 28 | D | 変えない | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/scenario/ScenarioSlitStep.jsx:93?` | `aiPredictionTab.analogy.scenario.meetFormLink` | 攻める{{b}}号艇の今節の足 → | 値の下の文 | 17 | なし | 札で残す | §5 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.similar.items.recent_top3_30_6.label` | 6艇の直近30走の3連率 | 列見出し・札 | 12 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.similar.items.recent_win30_6.label` | 6艇の直近30走の1着率 | 列見出し・札 | 12 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.similar.items.st_mean30_6.label` | 6艇の平均ST（直近30走） | 見出し | 14 | なし | 札で残す | §4 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/SimilarityItems.jsx:191?` | `aiPredictionTab.analogy.similar.weightOrder` | 近さで重く見た順: 全国の成績・直近の成績・平均ST・当地の成績・会… | 値の下の文 | 55 | なし | 「?」の頭へ | — |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/DataSources.jsx:55?` | `aiPredictionTab.analogy.sources.factsItems` | 項目: 今節の平均着順点（前日まで）・全国勝率・当地勝率・直近30走… | 値の下の文 | 188 | A,C | 両方（札＋「?」へ。一致しない1文は残す） | §4・§5 |
| レース詳細 AI予想（ソナー） | `src/components/race/analogy/DataSources.jsx:57?` | `aiPredictionTab.analogy.sources.factsWind` | 今日の風・波: 風速と波高（展示の時点の値）。風速の区分は0〜1m／… | 値の下の文 | 192 | C | 両方（札＋「?」へ） | — |
| レース詳細 AI予想（ソナー） | （動的参照・未特定） | `aiPredictionTab.analogy.sources.period` | 過去の割合は{{from}}〜{{to}}のレースから。AIの見立て… | 値の下の文 | 50 | なし | 「?」の頭へ | — |
| 分析 会場 | `src/components/analysis/ExhibitionTimeTopChart.jsx:235` | `analysis.exTop.description` | 過去90日間のレース結果から、各ボートレース場で「どの枠番が展示タイ… | 注の段落 | 77 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/ExhibitionTimeTopChart.jsx:135` | `analysis.exTop.summary` | 過去90日間の展示タイム実績 | 見出し | 14 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/LosingTechniqueChart.jsx:208` | `analysis.lt.base` | 過去90日。棒は、その枠が1着を逃した走（行の走数）を100%とした… | 値の下の文 | 44 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/LosingTechniqueChart.jsx:196` | `analysis.lt.description` | 過去90日間のレース結果から、各ボートレース場で「1着を逃した際、勝… | 注の段落 | 75 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/LosingTechniqueChart.jsx:120` | `analysis.lt.summary` | 過去90日間の負け決まり手構成比 | 見出し | 16 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/NigeOutcomeChart.jsx:101` | `analysis.nige.description` | 過去90日間のボートレース結果から、「逃げ（先頭独走）」で1着になっ… | 注の段落 | 92 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/NigeOutcomeChart.jsx:159` | `analysis.nige.summary` | 過去90日間の逃げ成功 {{count}}レース | 見出し | 24 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/OutcomeDistributionTable.jsx:100` | `analysis.outcome.description` | 過去90日間のボートレース結果から、各ボートレース場の3連単出現パタ… | 注の段落 | 88 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/OutcomeDistributionTable.jsx:162` | `analysis.outcome.summary` | 過去90日間 {{count}}レース | 見出し | 19 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/TopStartChart.jsx:184` | `analysis.topStart.description` | 過去90日間のレース結果から、各ボートレース場で「どの枠番が最速でス… | 注の段落 | 76 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/TopStartChart.jsx:32` | `analysis.topStart.summary` | 過去90日間のトップスタート実績 | 見出し | 16 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/VenueRankingChart.jsx:197` | `analysis.venueRanking.descriptionToday` | 本日の結果が確定したレースから会場ごとの値を並べます（上）。下は直近… | 注の段落 | 65 | なし | 「?」の頭へ | §2 |
| 分析 会場 | （動的参照・未特定） | `analysis.venueRanking.firstWinRateNote` | 💡 この指標のみ直近90日の実績を集計しています（他の4指標は本日結… | 値の下の文 | 50 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/VenueRankingChart.jsx:120` | `analysis.venueRanking.ninetyDayGroupHeading` | 📊 直近90日実績 | 列見出し・札 | 9 | なし | 札で残す | §2 |
| 分析 会場 | `src/components/analysis/WinningTechniqueChart.jsx:174` | `analysis.wt.base` | 過去90日・{{total}}レース（中止・不成立・決まり手の無いレ… | 値の下の文 | 40 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/WinningTechniqueChart.jsx:295` | `analysis.wt.description` | 過去90日間のレース結果から、各ボートレース場で「1着艇がどの決まり… | 注の段落 | 68 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/WinningTechniqueChart.jsx:177` | `analysis.wt.headline` | {{venue}}の過去90日では、1号艇の1着は{{total}}… | 値の下の文 | 84 | なし | 「?」の頭へ | §2 |
| 分析 会場 | `src/components/analysis/WinningTechniqueChart.jsx:195` | `analysis.wt.rateNote` | 2〜6号艇は1着の件数が少なく、会場の順位は期間によって変わりうる | 値の下の文 | 33 | なし | 札で残す | — |
| 分析 会場 | `src/components/analysis/WinningTechniqueChart.jsx:158` | `analysis.wt.summary` | 過去90日間の決まり手構成比 | 見出し | 14 | なし | 札で残す | §2 |
| 分析 選手 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:246` | `analysis.exTrend.description` | 本日開催中のレースを選ぶと、各選手の展示タイムが過去90日間でどう推… | 注の段落 | 90 | なし | 「?」の頭へ | §2 |
| 分析 選手 | `src/components/analysis/RacerFormRankingChart.jsx:72` | `analysis.formRanking.description` | 本日出走する全選手を対象に、現在の全国勝率と約90日前時点の全国勝率… | 注の段落 | 101 | C | 両方（札＋「?」へ） | §2 |
| 分析 選手 | `src/components/analysis/RacerFormChart.jsx:207` | `analysis.racerForm.description` | 本日開催中のレースを選ぶと、各選手の現在の全国勝率と約90日前時点の… | 注の段落 | 63 | C | 両方（札＋「?」へ） | §2 |
| 分析 選手 | `src/components/analysis/RacerBoatReturnRateChart.jsx:54` | `analysis.returnRate.description` | 本日開催中のレースを選ぶと、出走する6選手それぞれについて、過去18… | 注の段落 | 102 | なし | 「?」の頭へ | §3 |
| 分析 選手 | `src/components/analysis/RacerBoatReturnRateChart.jsx:87` | `analysis.returnRate.note` | 💡 回収率は過去180日間・同じ艇番から出走した全レースを対象に、単… | 注の段落 | 95 | D | 「?」の頭へ | §3 |
| 分析 選手 | `src/components/analysis/RacerTechniqueProfileChart.jsx:72` | `analysis.techProfile.description` | 本日開催中のレースを選ぶと、出走する6選手それぞれについて、過去90… | 注の段落 | 115 | なし | 「?」の頭へ | §2 |
| 分析 選手 | `src/components/analysis/RacerTechniqueProfileChart.jsx:191` | `analysis.techProfile.note` | 💡 決まり手の構成比は、その選手が過去90日間で勝ったレースの中での… | 注の段落 | 71 | D | 「?」の頭へ | §2 |
| 分析 モータ | `src/components/analysis/MotorConditionDrillSections.jsx:33` | `analysis.motor.championshipHistoryEmpty` | 現行モーターの使用開始以降、優勝戦での1着記録はまだありません | 空・失敗・待ちの文 | 31 | なし | 変えない | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionDrillSections.jsx:37` | `analysis.motor.championshipHistoryNote` | 💡 現行モーターの使用開始日以降に「優勝戦」と判定されたレースで、こ… | 注の段落 | 118 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionDrillSections.jsx:32` | `analysis.motor.championshipHistoryUnknownGeneration` | 現行モーターの使用開始日が取得できていないため、表示していません（入… | 値の下の文 | 59 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:218` | `analysis.motor.drillPreGeneration` | このレースの{{n}}号機は入れ替え前のモーターで、現在の{{n}}… | 値の下の文 | 73 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionListRow.jsx:46` | `analysis.motor.freshRate2Header` | 2連率（節時点） | 列見出し・札 | 8 | C | 札で残す | — |
| 分析 モータ | `src/components/analysis/MotorTrendChart.jsx:127` | `analysis.motor.genTrend.axisNote` | 横は入れ替えからの日付（6基とも同じ） | 値の下の文 | 19 | なし | 札で残す | §6 |
| 分析 モータ | `src/components/analysis/MotorGenerationTrend.jsx:128` | `analysis.motor.genTrend.empty` | {{date}}に入れ替えたばかりです（{{days}}日目）。 ま… | 空・失敗・待ちの文 | 71 | なし | 変えない | §6 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.genTrend.noteExhibition` | 💡 各点はその時点の直近30走の展示タイムの平均で、24走たまってか… | 注の段落 | 93 | C | 両方（札＋「?」へ） | §4 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.genTrend.noteExhibitionDiff` | 💡 各点は、その節の初日より前の直近30走で、そのレースの6艇の平均… | 注の段落 | 203 | C | 両方（札＋「?」へ） | §4・§5 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.genTrend.noteRate` | 💡 各点はその節の初日の公式{{metric}}（入れ替えからの累計… | 注の段落 | 131 | C | 両方（札＋「?」へ） | §5・§6・§1 |
| 分析 モータ | `src/components/analysis/MotorTrendChart.jsx:118` | `analysis.motor.genTrend.swapped` | {{date}} 入れ替え | 値の下の文 | 13 | なし | 札で残す | §6 |
| 分析 モータ | `src/components/analysis/MotorMeetTooltip.jsx:66` | `analysis.motor.genTrend.tipValue` | 節の初日の公式{{metric}} {{value}}（それまで{{… | 値の下の文 | 45 | C | 両方（札＋「?」へ） | §5・§1 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.genTrend.title.exhibition` | 展示タイムの推移（直近30走の平均） | 値の下の文 | 18 | なし | 札で残す | §4 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.genTrend.title.exhibitionDiff` | 展示タイムの推移（レース内の平均との差・直近30走） | 値の下の文 | 26 | なし | 札で残す | §4 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:102` | `analysis.motor.officialModeSourceNote` | ※ 過去のレースでは、「2連率」「3連率」「前検」は出走表時点の B… | 注の段落 | 112 | C | 両方（札＋「?」へ） | — |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:101` | `analysis.motor.officialModeSourceNoteFresh` | ※ 過去のレースでは、「2連率」「3連率」「前検」は出走表時点の B… | 注の段落 | 128 | C | 両方（札＋「?」へ） | §1 |
| 分析 モータ | `src/components/analysis/MotorConditionListRow.jsx:47` | `analysis.motor.officialRate2Header` | 公式2連率（節時点） | 列見出し・札 | 10 | C | 札で残す | §1 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:104` | `analysis.motor.officialSourceNote` | ※ 「前検」と「公式2連率（節時点）」は BOAT RACE オフィ… | 注の段落 | 123 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §6・§1 |
| 分析 モータ | （動的参照・未特定） | `analysis.motor.partsCountHeader` | 今節の部品交換 | 列見出し・札 | 7 | なし | 札で残す | §5 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:21` | `analysis.motor.partsCountNote` | 交換N＝この節の初日からこのレースの展示までに記録された部品交換（プ… | 注の段落 | 85 | C | 両方（札＋「?」へ） | §5 |
| 分析 モータ | `src/components/analysis/MotorConditionListRow.jsx:28` | `analysis.motor.period30` | 直近1ヶ月 | 値の横の短い札 | 5 | なし | 札で残す | — |
| 分析 モータ | `src/components/analysis/MotorConditionListRow.jsx:28` | `analysis.motor.period90` | 過去90日 | 値の横の短い札 | 5 | なし | 札で残す | §2 |
| 分析 モータ | `src/components/analysis/MotorConditionControls.jsx:41` | `analysis.motor.periodClippedNote` | 💡 {{date}}のモーター入れ替えより前は別のモーターのため、期… | 値の下の文 | 54 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionControls.jsx:51` | `analysis.motor.periodOfficialNote` | 💡 過去のレースのため、モーター成績は出走表時点の公式値で表示してい… | 値の下の文 | 47 | C | 両方（札＋「?」へ） | §1 |
| 分析 モータ | `src/components/analysis/MotorConditionDrill.jsx:50` | `analysis.motor.periodSinceGeneration` | {{date}}のモーター入れ替え以降 | 値の下の文 | 19 | なし | 札で残す | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionListRow.jsx:25` | `analysis.motor.periodSinceGenerationShort` | 入れ替え後 {{date}}〜 | 見出し | 15 | なし | 札で残す | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionControls.jsx:53` | `analysis.motor.racePreGenerationNote` | このレースのモーターは入れ替え前のもので、現在の同じ番号のモーターと… | 値の下の文 | 57 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorRacerWakuDrillDown.jsx:84` | `analysis.motor.racerWakuNote` | 💡 現行モーターの使用開始以降に、このモーターがこのコースで使われた… | 注の段落 | 73 | D | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorConditionDrillSections.jsx:81` | `analysis.motor.trendStartNote` | 💡 公式の累計は入れ替え後の最初の節が終わってから付くため、このグラ… | 注の段落 | 74 | なし | 「?」の頭へ | §6・§1 |
| 分析 モータ | `src/components/analysis/MotorConditionDrillSections.jsx:198` | `analysis.motor.usageHistoryNote` | 💡 直近90日（現行モーターの使用開始以降に限る）にこのモーターを使… | 注の段落 | 168 | なし | 「?」の頭へ | §2・§4・§6 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:125` | `analysis.motor.venueColsTodayNote` | {{venueCols}}は各会場公式サイトの値で、節の終わりにしか… | 注の段落 | 65 | B | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:70` | `analysis.motor.venueRankSourceNote` | 会場内順位は、{{venue}} 公式サイトのモーター成績（取得日 … | 注の段落 | 104 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 分析 モータ | `src/components/analysis/MotorConditionList.jsx:69` | `analysis.motor.venueRankSourceNotePeriodEnd` | 会場内順位は、{{venue}} 公式サイトのモーター成績（{{da… | 注の段落 | 103 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 分析 モータ | `src/components/analysis/MotorWakuStatsGrid.jsx:123` | `analysis.motor.wakuStatsUnknownGeneration` | 現行モーターの使用開始日が取得できていないため、表示していません（入… | 値の下の文 | 59 | なし | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/MotorWakuStatsGrid.jsx:223` | `analysis.motor.wakuStatsWindowNote` | 💡 集計期間: {{date}}のモーター入れ替え以降（入れ替え前の… | 注の段落 | 77 | D | 「?」の頭へ | §6 |
| 分析 モータ | `src/components/analysis/VenueMotorRanking.jsx:68` | `analysis.motorRanking.empty` | この会場の直近の節のモーターのデータがありません | 空・失敗・待ちの文 | 24 | なし | 変えない | — |
| 分析 モータ | `src/components/analysis/VenueMotorRanking.jsx:88` | `analysis.motorRanking.linkNote` | 機番を押すと、そのモーターが直近の節で最後に走ったレースの直前までの… | 注の段落 | 79 | C | 両方（札＋「?」へ） | — |
| 分析 モータ | `src/components/analysis/VenueMotorRanking.jsx:60` | `analysis.motorRanking.sourcePretest` | 出典: BOATRACE 公式の前検データ（直近の節で使われたモータ… | 値の下の文 | 38 | なし | 札で残す | §1 |
| 分析 モータ | `src/components/analysis/VenueMotorRanking.jsx:38` | `analysis.motorRanking.userHeader` | 今節使用者 | 列見出し・札 | 5 | なし | 札で残す | §5 |
| 分析 モータ | `src/components/analysis/VenueMotorRanking.jsx:39` | `analysis.motorRanking.userHeaderRecent` | 直近の節の使用者（{{date}}） | 見出し | 18 | なし | 札で残す | — |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.features.extrend.description` | 選手ごとの展示タイムが過去90日でどう推移しているかを分析 | 値の下の文 | 29 | なし | 札で残す | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.features.racer.description` | 出走選手の全国勝率が直近90日でどう変化しているかを分析 | 値の下の文 | 28 | なし | 札で残す | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.features.returnrate.description` | 出走選手ごとに、過去180日間・同じ艇番で出走した際の単勝・複勝回収… | 値の下の文 | 38 | なし | 札で残す | §3 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.features.techprofile.description` | 出走選手ごとに、過去90日間で勝った時にどの決まり手で勝っているかを… | 値の下の文 | 36 | なし | 札で残す | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.features.venueranking.description` | 本日の結果確定済みレースを会場別に集計した固い場・荒れている場・1号… | 注の段落 | 64 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.extime.dataView` | 過去90日間のレース結果から、各ボートレース場で「どの枠番が展示タイ… | 注の段落 | 82 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.extrend.dataView` | 出走選手ごとに、展示タイムが過去90日間でどう推移しているかを表示し… | 注の段落 | 90 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.formranking.dataView` | 本日出走する全選手を対象に、現在の全国勝率と約90日前時点の全国勝率… | 注の段落 | 132 | C | 両方（札＋「?」へ） | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.losing.dataView` | 過去90日間のレース結果から、各ボートレース場で「1着を逃した際、勝… | 注の段落 | 108 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.motorranking.dataView` | 各会場の公式サイトが公開しているモーター成績（2連率・優出・優勝）を… | 注の段落 | 142 | なし | 「?」の頭へ | §1 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.motorranking.tips.0.text` |  = 会場の中で2着以内に入りやすいモーター。今節の使用者が誰かとあ… | 値の下の文 | 54 | なし | 「?」の頭へ | §5 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.motorranking.tips.1.text` |  = 節の初日の前に計測した、今節の足の目安 | 値の下の文 | 22 | C | 両方（札＋「?」へ） | §5 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.nige.dataView` | 過去90日間のレース結果から、「逃げ（先頭独走）」で1着になったレー… | 注の段落 | 113 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.outcome.dataView` | 過去90日間のレース結果を集計し、各ボートレース場で「1着が何号艇の… | 注の段落 | 70 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.racer.dataView` | 選手の全国勝率は期（開催）単位で更新されます。現在の勝率と約90日前… | 注の段落 | 77 | C | 両方（札＋「?」へ） | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.returnrate.dataView` | 出走選手ごとに、過去180日間・同じ艇番で出走したレースを対象に、単… | 注の段落 | 116 | なし | 「?」の頭へ | §3 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.technique.dataView` | 過去90日間のレース結果を集計し、各ボートレース場で「1着艇（枠番）… | 注の段落 | 62 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.technique.tips.1.text` |  = 1着の件数が少なく、内訳は期間によって変わりうるので、出現回数… | 値の下の文 | 45 | なし | 「?」の頭へ | — |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.techprofile.dataView` | 出走選手ごとに、過去90日間で勝った時にどの決まり手（逃げ・差し・ま… | 注の段落 | 99 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.topstart.dataView` | 過去90日間のレース結果から、各ボートレース場で「どの枠番が最速でス… | 注の段落 | 104 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.venueranking.dataView` | 本日、結果が確定したレースを会場ごとに集計し、3連単配当の平均値（固… | 注の段落 | 142 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.venueranking.tips.2.text` | 固い場・荒れている場・1号艇の逃げ率・万舟率は本日限定のリアルタイム… | 値の下の文 | 65 | なし | 「?」の頭へ | §2 |
| 分析 案内文 | （動的参照・未特定） | `analysisPage.info.weather.dataView` | 公式の競走成績（Kファイル）2020年2月以降の約37万レースで、レ… | 注の段落 | 118 | C | 両方（札＋「?」へ） | §1 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/ExpandedPanel.jsx:45` | `basicInfo.accidentFetchError` | 今期の事故率を取得できませんでした | 値の下の文 | 17 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/BasicInfoNotes.jsx:17` | `basicInfo.accidentLegend` | 事故率＝今期の事故点÷出走回数（目安）。0.70を超えると次の級別審… | 注の段落 | 114 | C | 両方（札＋「?」へ） | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/AccidentSummary.jsx:30` | `basicInfo.accidentNoStarts` | 今期の出走はまだありません | 値の下の文 | 13 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/AccidentSummary.jsx:65` | `basicInfo.accidentNote` | 事故点は公式の配点（F・出遅れ20点、妨害失格15点、選手責任の失格… | 注の段落 | 141 | B | 両方（札＋「?」へ。一致しない1文は残す） | §5・§1 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/AccidentSummary.jsx:64` | `basicInfo.accidentNoteB2` | 事故点は公式の配点（F・出遅れ20点、妨害失格15点、選手責任の失格… | 注の段落 | 150 | なし | 「?」の頭へ | §5・§1 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/AccidentSummary.jsx:23` | `basicInfo.accidentTitle` | 今期の事故率（目安・{{from}}〜{{to}}） | 見出し | 26 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/AccidentSummary.jsx:24` | `basicInfo.accidentTitleOpen` | 今期の事故率（目安・{{from}}〜） | 見出し | 20 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/FilterControls.jsx:133` | `basicInfo.periodCurrentNote` | 今期は {{from}} 以降の当サイトに記録した走から計算（勝率は… | 値の下の文 | 38 | なし | 札で残す | §5 |
