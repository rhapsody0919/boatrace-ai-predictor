# 集計期間の見せ方の棚卸し（続き 2）

<!-- inventory: what=集計期間の見せ方（続き、行151〜352）; key=部品:行×訳のキー; as-of=2026-11-30 -->

要約・拾い方・列の意味は `period-display-inventory.md`。時点は origin/master b289600d2、件数は未検証。

| 画面 | 部品:行 | 訳のキー | 今の文 | 今の出し方 | 字数 | 型 | 案 | 窓 |
|---|---|---|---|---|---|---|---|---|
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:50` | `basicInfo.periodDiffFallbackNote` | ※前期の成績を取り込むまで、出走表の値との差は出していません | 空・失敗・待ちの文 | 30 | なし | 変えない | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:47` | `basicInfo.periodDiffFallbackNoteDate` | ※前期の成績を取り込むまで、出走表の値との差は出していません（前期と… | 空・失敗・待ちの文 | 57 | なし | 変えない | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:164` | `basicInfo.periodDiffWithheldNote` | ※期が替わって3か月は、出走表の値の大半が前期と同じ期間の成績なので… | 注の段落 | 69 | A | 両方（札＋「?」へ。一致しない1文は残す） | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:74` | `basicInfo.periodFallbackNote` | ※前期（{{from}}〜{{to}}）の成績をまだ取り込んでいない… | 空・失敗・待ちの文 | 48 | なし | 変えない | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/ConditionsView.jsx:160` | `basicInfo.periodFetchError` | 前期成績を取得できませんでした | 値の下の文 | 15 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:141` | `basicInfo.periodRecentRange` | 直近2年（{{from}}〜{{to}}） | 値の下の文 | 21 | なし | 札で残す | §3 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:140` | `basicInfo.periodRecentRangeFallback` | 前々期までの2年（{{from}}〜{{to}}） | 空・失敗・待ちの文 | 25 | C | 変えない | §3 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/FilterControls.jsx:120` | `basicInfo.periodSummary` | ▸ 期間で絞り込む | 値の横の短い札 | 9 | なし | 札で残す | — |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:61` | `basicInfo.periodTitle` | 前期（{{from}}〜{{to}}・公式の期別成績） | 見出し | 27 | B | 両方（札＋「?」へ） | §5・§1 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/PeriodBox.jsx:31` | `basicInfo.periodVsCurrent` | （出走表・全国 {{current}}、前期から{{diff}}） | 値の下の文 | 33 | なし | 札で残す | §5 |
| レース詳細 基本情報（選手） | （動的参照・未特定） | `basicInfo.periods.last1m` | 直近1ヶ月 | 値の横の短い札 | 5 | A | 札で残す＋一致しない1文 | — |
| レース詳細 基本情報（選手） | （動的参照・未特定） | `basicInfo.periods.last3m` | 直近3ヶ月 | 値の横の短い札 | 5 | A | 札で残す＋一致しない1文 | — |
| レース詳細 基本情報（選手） | （動的参照・未特定） | `basicInfo.periods.term` | 今期 | 値の横の短い札 | 2 | A | 札で残す＋一致しない1文 | §5 |
| レース詳細 基本情報（選手） | （動的参照・未特定） | `basicInfo.trend.motorBand.note` | 線の下の段は、選んだ艇の選手が節ごとに乗ったモーターの号機と、その節… | 注の段落 | 145 | なし | 「?」の頭へ | — |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/BasicInfoTrend.jsx:262` | `basicInfo.trend.notEnough` | 30走に満たない選手は線を出しません | 値の下の文 | 18 | なし | 札で残す | §4 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/BasicInfoTrend.jsx:286` | `basicInfo.trend.note` | 💡 各点はその時点の直近30走の{{metric}}。元は当サイトの… | 値の下の文 | 59 | A,C | 両方（札＋「?」へ。一致しない1文は残す） | §3・§4 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/TrendTooltip.jsx:89` | `basicInfo.trend.tipValue` | 直近30走の{{metric}} {{value}} | 値の下の文 | 26 | なし | 札で残す | §4 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/BasicInfoTrend.jsx:29+` | `basicInfo.trend.title` | {{metric}}の推移（直近30走ごと） | 見出し | 22 | なし | 札で残す | §4 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/WinRateTrend.jsx:74` | `basicInfo.trend.winRateNote` | 💡 各期の値は公式の期別成績の勝率（半年ごとの算出期間・全レース）。… | 注の段落 | 110 | B | 両方（札＋「?」へ。一致しない1文は残す） | §5・§1 |
| レース詳細 基本情報（選手） | `src/components/race/basic-info/TrendView.jsx:30` | `basicInfo.trendNote` | このレースより前の直近10走（新しい順。グレード・期間の条件によらな… | 値の下の文 | 49 | なし | 「?」の頭へ | §4 |
| レース詳細 基本情報 | `src/components/race/basic-info/ConditionsView.jsx:131` | `basicInfo.conditionsNote` | 条件ごとの{{metric}}（当社集計・取得できる全期間）。上のバ… | 値の下の文 | 59 | B | 両方（札＋「?」へ。一致しない1文は残す） | §6・§1 |
| レース詳細 基本情報 | `src/components/race/basic-info/ConditionsView.jsx:130` | `basicInfo.conditionsNoteFiltered` | 条件ごとの{{metric}}（当社集計・取得できる全期間）。上のバ… | 注の段落 | 91 | B | 両方（札＋「?」へ。一致しない1文は残す） | §6 |
| レース詳細 基本情報 | `src/components/race/basic-info/VenueRankingView.jsx:29` | `basicInfo.currentVenueRank` | 今節の{{venue}}は全{{total}}会場中{{rank}}… | 値の下の文 | 35 | なし | 札で残す | §5 |
| レース詳細 基本情報 | （動的参照・未特定） | `basicInfo.meetCompareTitle` | この6艇の今節（得点率順） | 見出し | 13 | なし | 札で残す | §5 |
| レース詳細 基本情報 | `src/components/race/RaceMeetTab.jsx:119+` | `basicInfo.meetEmpty` | 今節はまだ走っていません（このレースが初戦です） | 空・失敗・待ちの文 | 24 | なし | 変えない | §5 |
| レース詳細 基本情報 | （動的参照・未特定） | `basicInfo.meetNote` | 今節（この開催）のこれまでの走り。日付をタップでレース詳細へ | 値の下の文 | 30 | C | 両方（札＋「?」へ） | §5 |
| レース詳細 基本情報 | `src/components/race/RaceMeetTabDetail.jsx:78` | `basicInfo.meetScore` | 今節の得点率 {{rate}}（{{n}}走・{{source}}） | 値の下の文 | 34 | なし | 札で残す | §5 |
| レース詳細 基本情報 | `src/components/race/RaceMeetTabDetail.jsx:181` | `basicInfo.meetScoreNote` | 公式の得点率一覧は予選終了時点の値なので、予選中は当社で計算していま… | 注の段落 | 85 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| レース詳細 基本情報 | （動的参照・未特定） | `basicInfo.meetTrendSt` | 今節の平均ST {{meet}}（{{n}}走）／通常 {{base… | 値の下の文 | 36 | なし | 札で残す | §5 |
| レース詳細 基本情報 | `src/components/race/basic-info/FilterControls.jsx:172` | `basicInfo.note` | 選手ごとの成績を条件を変えて比較できます。バーをタップすると詳細（直… | 値の下の文 | 53 | なし | 「?」の頭へ | §4 |
| レース詳細 基本情報 | `src/components/race/basic-info/RecentRunsTrend.jsx:61` | `basicInfo.recentTrendLabel` | 直近10走の本番ST と着順 | 見出し | 14 | なし | 札で残す | §4 |
| レース詳細 基本情報 | `src/components/race/basic-info/VenueRankingView.jsx:25` | `basicInfo.venueRankingNote` | 当社集計・取得できる全期間（グレード・期間の絞り込みにかかわらず）。… | 値の下の文 | 50 | B | 両方（札＋「?」へ。一致しない1文は残す） | §4・§6 |
| レース詳細 基本情報 | （動的参照・未特定） | `basicInfo.viewMeet` | 今節 | 値の横の短い札 | 2 | なし | 札で残す | §5 |
| レース詳細 基本情報 | `src/components/race/basic-info/ExpandedPanel.jsx:10` | `basicInfo.viewTrend` | 直近10走 | 値の横の短い札 | 5 | なし | 札で残す | §4 |
| レース詳細 基本情報 | `src/components/race/basic-info/FilterControls.jsx:188+` | `basicInfo.winRateSwitchCaveat` | ※グレード・期間で絞り込むと、公式の勝率（点数）ではなく、その条件で… | 値の下の文 | 54 | なし | 「?」の頭へ | §1 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTabNotes.jsx:134` | `beforeInfo.bestLegend` | 金の枠は6艇の中で最も良い値（同じ値は全部。「今節〜」の行は前走の値… | 注の段落 | 82 | C,D | 両方（札＋「?」へ） | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTabNotes.jsx:128` | `beforeInfo.detailTableNote` | 展示タイム1位勝率とこの枠からの進入コースは2025年12月以降（い… | 注の段落 | 73 | A | 両方（札＋「?」へ。一致しない1文は残す） | §3・§5・§6 |
| レース詳細 直前情報 | `src/components/race/EntryCourseDistributionCard.jsx:34` | `beforeInfo.entryDistNote` | 今回と同じ枠番で出走したとき、本番で何コースに入ったか（2025年1… | 値の下の文 | 42 | なし | 「?」の頭へ | §6 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTabNotes.jsx:139` | `beforeInfo.exhibitionCourseOutOfRange` | 展示進入（スタート展示のコース）は2026年9月21日以降のレースか… | 値の下の文 | 42 | C | 両方（札＋「?」へ） | — |
| レース詳細 直前情報 | `src/components/race/MeetFormTrendCard.jsx:143` | `beforeInfo.meetFormChartLabel` | {{metric}}の今節の推移（{{boat}}号艇を強調） | 値の下の文 | 31 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/MeetFormTrendCard.jsx:151` | `beforeInfo.meetFormNote` | 点の数字は実際の着順（金は1着）。点を押すと、その走の値とレース詳細… | 注の段落 | 155 | なし | 「?」の頭へ | §4・§5 |
| レース詳細 直前情報 | `src/components/race/MeetFormTrendCard.jsx:119` | `beforeInfo.meetFormTitle` | 今節の足の推移と着順 | 列見出し・札 | 10 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTabRows.jsx:189` | `beforeInfo.rowMeetExhibition` | 今節展示情報 | 値の横の短い札 | 6 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTabRows.jsx:190` | `beforeInfo.rowMeetExhibitionShort` | 今節展示 | 列見出し・札 | 4 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTab.jsx:68` | `beforeInfo.rowMeetOriHalfLap` | 今節半周ラップ | 値の横の短い札 | 7 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTab.jsx:64` | `beforeInfo.rowMeetOriLap` | 今節一周 | 値の横の短い札 | 4 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTab.jsx:78` | `beforeInfo.rowMeetOriStraight` | 今節直線 | 値の横の短い札 | 4 | なし | 札で残す | §5 |
| レース詳細 直前情報 | `src/components/race/RaceBeforeInfoTab.jsx:73` | `beforeInfo.rowMeetOriTurn` | 今節まわり足 | 値の横の短い札 | 6 | なし | 札で残す | §5 |
| 出走表のデータ表 | `src/components/race/raceIndicators.jsx:288` | `dataTable.expectedCourseWinRateNote` | 直近3期・進入コース | 値の横の短い札 | 10 | なし | 札で残す | §5 |
| 出走表のデータ表 | （動的参照・未特定） | `dataTable.meetFirstRace` | 今節初戦 | 値の横の短い札 | 4 | なし | 札で残す | §5 |
| 出走表のデータ表 | （動的参照・未特定） | `dataTable.note` | 勝率・当地・2連率は公式の出走表の値です。平均ST・モーター2連率・… | 注の段落 | 122 | A,B,D | 両方（札＋「?」へ。一致しない1文は残す） | §2・§3・§1 |
| 出走表のデータ表 | `src/components/race/DataRaceTable.jsx:225` | `dataTable.noteExpectedCourse` | 勝率・当地・2連率は公式の出走表の値です。平均ST・モーター2連率は… | 注の段落 | 137 | A,B,D | 両方（札＋「?」へ。一致しない1文は残す） | §2・§3・§5・§1 |
| 出走表のデータ表 | `src/components/analysis/RaceCardDataTable.jsx:172+` | `dataTable.rowAvgSt30` | 平均ST(30走) | 値の横の短い札 | 9 | なし | 札で残す | §4 |
| 出走表のデータ表 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:245` | `dataTable.rowCourseRate` | 枠番勝率（直近1年） | 値の横の短い札 | 10 | なし | 札で残す | §3 |
| 出走表のデータ表 | `src/hooks/useAiCopyTextRows.js:98+` | `dataTable.rowMotor` | モーター2連率（過去90日） | 値の下の文 | 14 | なし | 札で残す | §2 |
| 出走表のデータ表 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:162+` | `dataTable.rowPrevResult` | 今節の前走 | 値の横の短い札 | 5 | C | 札で残す | §5 |
| 出走表のデータ表 | `src/pure/indicatorStart.js:54` | `review.cols.avgSt30` | ST(30走) | 値の横の短い札 | 7 | なし | 札で残す | §4 |
| 出走表のデータ表 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:163` | `review.cols.prevResult` | 今節前走 | 値の横の短い札 | 4 | C | 札で残す | §5 |
| レース詳細 その他 | `src/components/race/FlyingBadge.jsx:51+` | `flyingBadge.currentMeet` | 今節 | 値の横の短い札 | 2 | なし | 札で残す | §5 |
| レース詳細 その他 | `src/components/race/FlyingBadge.jsx:59` | `flyingBadge.lateTitle` | 出走表に載っている今期の出遅れ（L）{{n}}本。スタートラインを1… | 値の下の文 | 73 | なし | 「?」の頭へ | §5 |
| レース詳細 その他 | `src/components/race/basic-info/BasicInfoNotes.jsx:13` | `flyingBadge.legend` | F＝出走表の今期フライング本数（金は1本、赤は2本）。「今節」付きは… | 注の段落 | 136 | A,C | 両方（札＋「?」へ。一致しない1文は残す） | §5 |
| レース詳細 その他 | `src/components/race/FlyingBadge.jsx:45` | `flyingBadge.title` | 出走表に載っている今期のフライング{{n}}本。期（5月1日・11月… | 値の下の文 | 48 | なし | 「?」の頭へ | §5 |
| レース詳細 その他 | `src/components/race/FlyingBadge.jsx:44` | `flyingBadge.titleCurrentMeet` | 出走表に載っている今期のフライング{{n}}本。今節の初日から前日ま… | 値の下の文 | 135 | A,C | 両方（札＋「?」へ。一致しない1文は残す） | §5 |
| レース詳細 その他 | `src/components/race/NigeSimulationCard.jsx:104` | `nigeSimulation.detailWindow` | 集計期間: {{start}}〜{{end}}（{{days}}日） | 値の下の文 | 34 | なし | 札で残す | — |
| レース詳細 その他 | `src/components/race/odds-list/TrendPanel.jsx:120` | `oddsList.finalTrendNote` | ○分前の値は、その時点に取得した公式表示です（公式の更新は数分遅れま… | 値の下の文 | 36 | C | 両方（札＋「?」へ） | §1 |
| レース詳細 その他 | `src/components/race/odds-list/LiveStatus.jsx:51` | `oddsList.snapshotLagNote` | 取得した時点の公式表示です。公式のオッズ更新は数分遅れることがあり、… | 注の段落 | 60 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| レース詳細 その他 | `src/components/race/OutcomePatternPreviewTable.jsx:25` | `outcomePreview.wins` | {{venue}}の過去90日で、{{boat}}号艇が1着になった… | 値の下の文 | 47 | なし | 「?」の頭へ | §2 |
| レース詳細 その他 | `src/components/race/RacePitReportSection.jsx:40?` | `pitReport.notTarget.earlyRace` | 選手コメント: G1・G2 の公式のピットレポートは、通常7R以降の… | 値の下の文 | 44 | なし | 「?」の頭へ | §1 |
| レース詳細 その他 | `src/components/racer/RacerFrontTaking.jsx:24` | `racerFrontTaking.noRuns` | 進入コースが記録された2〜6号艇の走は0走です。 | 空・失敗・待ちの文 | 24 | なし | 変えない | §4 |
| レース詳細 その他 | `src/components/race/RaceStConsiderationCard.jsx:458` | `stConsideration.caveat` | 緑は同コース・同級別の平均より良い、赤は悪い（差が率は±1.0以内・… | 注の段落 | 244 | D | 「?」の頭へ | §5 |
| レース詳細 その他 | `src/components/race/RaceStHistoryTrend.jsx:49` | `stConsideration.trendNote` | 想定コースで走った直近60走までの ST（上ほど速い、右が最新）。F… | 値の下の文 | 46 | C | 両方（札＋「?」へ） | §4 |
| レース詳細 その他 | `src/components/race/RaceStConsiderationCard.jsx:410` | `stConsideration.window` | 比べる平均の集計期間 {{start}}〜{{end}} | 値の下の文 | 28 | なし | 札で残す | — |
| レース詳細 その他 | `src/components/analysis/WeatherInEscapeChart.jsx:200` | `weatherInEscape.footSource` | 期間 {{from}}〜{{to}}、公式の競走成績（Kファイル）{… | 注の段落 | 81 | なし | 「?」の頭へ | §1 |
| レース詳細 その他 | `src/components/analysis/WeatherInEscapeChart.jsx:207` | `weatherInEscape.footTiming` | 風はレース時点の確定値です。直前情報の気象は前のレースの値のことがあ… | 値の下の文 | 38 | C | 両方（札＋「?」へ） | — |
| 節ページ | `src/pages/MeetPage.jsx:412` | `meetPage.borderPending` | まだ1走もしていない選手が{{count}}人いるため、準優の目安は… | 値の下の文 | 47 | なし | 「?」の頭へ | §4 |
| 節ページ | `src/components/meet/MeetRankingTable.jsx:44` | `meetPage.rankingSubOfficialAsOf` | 予選の得点率（{{day}}日目終了時点・公式の得点率一覧の値。今日… | 値の下の文 | 58 | C | 両方（札＋「?」へ） | §1 |
| 節ページ | `src/components/meet/MeetRankingTable.jsx:43` | `meetPage.rankingSubOfficialAsOfToday` | 予選の得点率（{{day}}日目終了時点・公式の得点率一覧の値。今日… | 値の下の文 | 55 | C | 両方（札＋「?」へ） | §1 |
| 節ページ | `src/pages/MeetPage.jsx:430` | `meetPage.source` | 出典: 得点率・順位はボートレース公式サイトの得点率一覧（予選中は前… | 注の段落 | 87 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 節ページ | `src/pages/MeetPage.jsx:430` | `meetPage.sourceConfirmed` | 出典: 得点率・順位はボートレース公式サイトの得点率一覧（予選終了時… | 値の下の文 | 42 | C | 両方（札＋「?」へ） | §1 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompareSide.jsx:59` | `meetTab.borderAsOfRuns` | 出場選手の多くが{{runs}}走した時点の目安で、予選が終わるまで… | 値の下の文 | 40 | C | 両方（札＋「?」へ） | — |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompare.jsx:290` | `meetTab.compareTitle` | 6艇の今節（得点率順） | 列見出し・札 | 11 | なし | 札で残す | §5 |
| レース詳細 今節タブ | （動的参照・未特定） | `meetTab.compareTrendRange` | 横軸は日付（{{from}}〜{{to}}）。1日に2走した日は左右… | 値の下の文 | 79 | C | 両方（札＋「?」へ） | §4 |
| レース詳細 今節タブ | （動的参照・未特定） | `meetTab.compareTrendRangeOneDay` | 横軸は日付（{{day}}）。1日に2走した選手は左右にずらしていま… | 値の下の文 | 54 | C | 両方（札＋「?」へ） | §4 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabTrend.jsx:45+` | `meetTab.compareTrendTitle` | 6艇の今節の推移 | 列見出し・札 | 8 | なし | 札で残す | §5 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabForecast.jsx:251` | `meetTab.forecastDetail` | 目安は予選終了時点の{{slots}}位の得点率です。実際のボーダー… | 値の下の文 | 248 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §4・§1 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabForecast.jsx:236` | `meetTab.forecastNote` | 色が付いたセルは、今日その着順を取れば、今日の終わりに準優の目安（{… | 注の段落 | 195 | なし | 「?」の頭へ | §4 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompareSide.jsx:152` | `meetTab.rankSourceNote` | 節内順位は当社計算です。順位から外すのは、予選が終わるまでに今節F（… | 注の段落 | 96 | なし | 「?」の頭へ | §4・§5 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompareSide.jsx:151` | `meetTab.rankSourceNoteOfficial` | 得点率・節内順位は公式の得点率一覧（予選終了時点）の値です。減点・賞… | 注の段落 | 85 | B,C | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompareSide.jsx:159` | `meetTab.rankSourceNotePrelimOfficial` | 公式の得点率一覧（{{date}}終了時点）で減点がある選手はその点… | 注の段落 | 73 | C | 両方（札＋「?」へ） | §1 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabCompareSide.jsx:184` | `meetTab.smallSampleLegend` | ⚠ は3走未満（得点率がまだ荒い）。 | 値の下の文 | 18 | D | 札で残す | §4 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabSparks.jsx:170+` | `meetTab.sparkExTitle` | 今節の展示 | 列見出し・札 | 5 | なし | 札で残す | §5 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabSparks.jsx:46+` | `meetTab.sparkStTitle` | 今節のST | 列見出し・札 | 5 | なし | 札で残す | §5 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabTrend.jsx:146` | `meetTab.trendChartRange` | 横軸は日付（{{from}}〜{{to}}）。1日に2走した日は左右… | 値の下の文 | 79 | C | 両方（札＋「?」へ） | §4 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabTrend.jsx:145` | `meetTab.trendChartRangeOneDay` | 横軸は日付（{{day}}）。1日に2走した選手は左右にずらしていま… | 値の下の文 | 54 | C | 両方（札＋「?」へ） | §4 |
| レース詳細 今節タブ | `src/components/race/RaceMeetTabTrend.jsx:185` | `meetTab.trendStAvgNote` | 今節平均ST（フライングの走は除く）と6艇の中の速い順。3走未満は出… | 注の段落 | 62 | D | 「?」の頭へ | §4・§5 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.avgSt` | 公式の出走表と同じ平均STです（公式の期別成績・全会場。「選手調子（… | 「?」の中 | 80 | B | 変えない | §5・§1 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.avgSt30` | 前日までの直近30走の平均STです（F・Lを除く）。龍神ソナー・思考… | 「?」の中 | 63 | C | 変えない | §4 |
| 「?」ヒント（共通） | `src/components/race/raceIndicatorsRowDefsSt.jsx:38?` | `termHints.avgStOfficialPeriod` | 公式の出走表と同じ平均STです（{{from}}〜{{to}} の成… | 「?」の中 | 100 | B | 変えない | §5・§1 |
| 「?」ヒント（共通） | `src/components/race/basic-info/FilterControls.jsx:97?` | `termHints.basicInfoOfficial` | 「公式」は公式の出走表と同じ勝率・2連率・3連率・平均ST。平均ST… | 「?」の中 | 131 | B | 変えない | §5・§1 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.courseRate` | その枠番（艇番）での直近1年の勝率（1着率）です | 「?」の中 | 24 | なし | 変えない | §3 |
| 「?」ヒント（共通） | `src/components/race/EntryCourseDistributionCard.jsx:32?` | `termHints.entryCourseDistribution` | 今回と同じ枠番で出走したレースで、本番に何コースから進入したかの割合… | 「?」の中 | 116 | A,D | 変えない | §3・§4・§6 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.exhibitionTimeTrend` | 直近の展示航走タイムの推移を示すグラフです。数値が小さいほど機力が良… | 「?」の中 | 40 | なし | 変えない | — |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTabRows.jsx:172?` | `termHints.exhibitionTopRate` | 自艇の展示タイムが単独最速だったレースに限定した1着率・2連対率・3… | 「?」の中 | 61 | A | 変えない | §3・§6 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.expectedCourseWinRate` | その選手が想定コース（枠なり）に直近3期で進入したときの1着率です。… | 「?」の中 | 116 | なし | 変えない | §5 |
| 「?」ヒント（共通） | `scripts/lib/racerSeasonStats.js:29?` | `termHints.flyingCount` | 級別は、このレースの出走表の値です。Fは今期のフライング本数（金1本… | 「?」の中 | 175 | A,C | 変えない | §5 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.form` | 直近の勝率が、普段の勝率と比べて上がっているか下がっているかを示す差… | 「?」の中 | 37 | なし | 変えない | — |
| 「?」ヒント（共通） | `src/components/race/VolatilityDisplay.jsx:168?` | `termHints.inKuzureIndex` | 1号艇（インコース）がどれだけ崩れやすいかを、過去90日・同会場のレ… | 「?」の中 | 77 | なし | 変えない | §2 |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTabRows.jsx:188?` | `termHints.meetExhibitionTrend` | 今節（このモーターを使い始めてから）の前走展示タイムと平均展示タイム… | 「?」の中 | 36 | C | 変えない | §5 |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTab.jsx:67?` | `termHints.meetOriHalfLap` | 今節の前走と平均の、展示航走の半周（1マークから2マーク）のタイムで… | 「?」の中 | 54 | C | 変えない | §5 |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTab.jsx:64?` | `termHints.meetOriLap` | 今節の前走と平均の、展示航走1周のタイムです。そのレースの展示が出る… | 「?」の中 | 41 | C | 変えない | §5 |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTab.jsx:77?` | `termHints.meetOriStraight` | 今節の前走と平均の、展示航走の直線区間のタイムです。小さいほど直線が… | 「?」の中 | 55 | C | 変えない | §5 |
| 「?」ヒント（共通） | `src/components/race/RaceBeforeInfoTab.jsx:72?` | `termHints.meetOriTurn` | 今節の前走と平均の、展示航走の旋回のタイムです。小さいほどターンが鋭… | 「?」の中 | 54 | C | 変えない | §5 |
| 「?」ヒント（共通） | `src/components/race/RaceMeetTabSparks.jsx:48?` | `termHints.meetSparks` | ST・展示とも今節の走ごとの値で、上ほど速い。STの破線はこの選手の… | 「?」の中 | 203 | C | 変えない | §4・§5 |
| 「?」ヒント（共通） | `src/components/analysis/MotorGenerationTrend.jsx:44?` | `termHints.motorGenTrendExhibitionDiff` | 各点は、その節の初日より前の直近30走で、そのレースの6艇の平均との… | 「?」の中 | 201 | C | 変えない | §4・§5 |
| 「?」ヒント（共通） | `src/components/analysis/MotorGenerationTrend.jsx:44?` | `termHints.motorGenTrendRate` | 各点はその節の初日の公式{{metric}}（入れ替えからの累計）で… | 「?」の中 | 129 | C | 変えない | §5・§6・§1 |
| 「?」ヒント（共通） | （動的参照・未特定） | `termHints.prevResult` | 同じ会場・同じ節で、このレースより前に最後に走ったレースの着順・進入… | 「?」の中 | 256 | C | 変えない | §5・§1 |
| 「?」ヒント（共通） | `src/components/racer/RacerPerformanceTrends.jsx:74?` | `termHints.racerExhibitionTrend` | 1走ごとの展示タイムです。上ほど速い。会場によって出方が違うので、会… | 「?」の中 | 81 | なし | 変えない | §4 |
| 「?」ヒント（共通） | `src/components/race/basic-info/RacerMotorBand.jsx:129?` | `termHints.racerMotorBand` | 線の下の段は、選んだ艇の選手が節ごとに乗ったモーターの号機と、その節… | 「?」の中 | 214 | B,C | 変えない | §5・§1 |
| 「?」ヒント（共通） | `src/components/racer/RacerPerformanceTrends.jsx:147?` | `termHints.racerStTrend` | 1走ごとの本番ST（0がスタートライン）です。上ほど速い。フライング… | 「?」の中 | 83 | なし | 変えない | §4 |
| 「?」ヒント（共通） | `src/components/race/RaceStConsiderationCard.jsx:292?` | `termHints.stBreakout` | 自分より内側のコースの艇すべてより、0.07秒以上早くスタートを切っ… | 「?」の中 | 254 | なし | 変えない | §4 |
| 「?」ヒント（共通） | `src/components/race/raceIndicatorsRowDefsBefore.jsx:31?` | `termHints.todayWeight` | 当日計量時点の実測体重です。値自体の高低が好走・凡走を示すものではあ… | 「?」の中 | 38 | C | 変えない | — |
| 会場ページ | `src/components/venue/VenueCharacteristicsDetailsPlaceRates.jsx:7` | `venueCharacteristics.details.placeRatesTitle` | 艇番別の2連率・3連率（過去90日） | 見出し | 18 | なし | 札で残す | §2 |
| 会場ページ | `src/components/venue/VenueCharacteristicsDetails.jsx:44` | `venueCharacteristics.details.summary` | 艇番で見ると（過去90日の2連率・3連率、勝ったときの決まり手） | 開閉の見出し | 32 | なし | 変えない | §2 |
| 会場ページ | `src/components/venue/VenueCharacteristicsDetailsTechniques.jsx:51` | `venueCharacteristics.details.techniqueTitle` | 艇番別・勝ったときの決まり手（過去90日） | 見出し | 21 | なし | 札で残す | §2 |
| 会場ページ | `src/components/venue/VenueCharacteristicsDetails.jsx:49` | `venueCharacteristics.details.windowNote` | 上の表は直近1年を実際に入った進入コース別に、ここは過去90日を艇番… | 注の段落 | 82 | A | 両方（札＋「?」へ。一致しない1文は残す） | §2・§3 |
| 会場ページ | `src/components/venue/VenueCharacteristicsDetails.jsx:29` | `venueCharacteristics.fetchError` | 過去90日の艇番別のデータを読み込めませんでした。 | 空・失敗・待ちの文 | 25 | なし | 変えない | §2 |
| 会場ページ | `src/components/venue/VenueCharacteristicsCard.jsx:86` | `venueCharacteristics.footnote` | {{from}}〜{{to}}の{{count}}レース（中止・不成… | 注の段落 | 134 | なし | 「?」の頭へ | — |
| 会場ページ | `src/components/venue/VenueCharacteristicsCard.jsx:114` | `venueCharacteristics.sectionTitle` | {{venue}}のコース別成績と特徴（直近1年） | 見出し | 25 | なし | 札で残す | §3 |
| 会場ページ | `src/pages/VenueRaceListPageParts.jsx:58` | `venueRaceList.courseSectionLink` | {{venue}}のコース別成績と特徴（直近1年）を見る ↓ | 値の下の文 | 30 | なし | 札で残す | §3 |
| 会場ページ | `src/utils/venueSummary.js:20` | `venueSummary.course1Higher` | {{venue}}の直近1年（{{to}}まで、{{races}}レ… | 値の下の文 | 104 | なし | 「?」の頭へ | §3 |
| 会場ページ | `src/utils/venueSummary.js:21` | `venueSummary.course1Lower` | {{venue}}の直近1年（{{to}}まで、{{races}}レ… | 値の下の文 | 104 | なし | 「?」の頭へ | §3 |
| 会場ページ | `src/utils/venueSummary.js:41` | `venueSummary.course1Unclear` | {{venue}}の直近1年（{{to}}まで、{{races}}レ… | 値の下の文 | 110 | なし | 「?」の頭へ | §3 |
| 会場ページ | `src/components/venue/VenueSummaryLines.jsx:16` | `venueSummary.label` | この会場の要約（直近1年） | 見出し | 13 | なし | 札で残す | §3 |
| 会場ページ | `src/components/race/VenueTendencyPanel.jsx:81` | `venueTendency.lastUpdated` | 集計基準 {{date}}時点（過去90日・前夜更新、当日結果は未反… | 値の下の文 | 36 | C | 両方（札＋「?」へ） | §2 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.course1Loss.empty` | この期間（当社データ {{from}}〜{{to}}）に、今日の1号… | 空・失敗・待ちの文 | 58 | なし | 変えない | — |
| レース詳細 枠情報 | `src/components/race/Course1LossCard.jsx:60?` | `wakuInfo.course1Loss.note2` | ※1着の多さは、上の「6艇の選手本人のコース別成績」の1着率にありま… | 注の段落 | 114 | B | 両方（札＋「?」へ。一致しない1文は残す） | §5・§1 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.course1Loss.sub` | 今日の1号艇の選手本人が、これまで進入1コースで走った{{n}}走の… | 値の下の文 | 72 | なし | 「?」の頭へ | — |
| レース詳細 枠情報 | `src/components/race/Course1LossCard.jsx:45?` | `wakuInfo.course1Loss.subSmall` | 今日の1号艇の選手本人が、これまで進入1コースで走ったのは{{n}}… | 値の下の文 | 78 | D | 「?」の頭へ | §4 |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabToday.jsx:197` | `wakuInfo.fetchError` | 直近10走を取得できませんでした。時間をおいて再度お試しください | 空・失敗・待ちの文 | 32 | なし | 変えない | §4 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.gridRows.current` | 全期間 | 値の横の短い札 | 3 | A | 札で残す＋一致しない1文 | §6 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.gridRows.last1m` | 直近1ヶ月 | 値の横の短い札 | 5 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.gridRows.last3m` | 直近3ヶ月 | 値の横の短い札 | 5 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabToday.jsx:11` | `wakuInfo.gridRows.recent3` | 直近3期 | 値の横の短い札 | 4 | A | 札で残す＋一致しない1文 | §5 |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabGrid.jsx:224` | `wakuInfo.gridSubtitle` | 実進入コース基準。セルをタップするとそのコースの直近10走が開きます | 値の下の文 | 34 | なし | 札で残す | §4 |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabCards.jsx:94` | `wakuInfo.kimariteTitle` | 決まり手傾向（全艇・直近90日） | 見出し | 16 | なし | 札で残す | §2 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.nigashi.empty` | この期間（当社データ {{from}}〜{{to}}）に、今日の2号… | 空・失敗・待ちの文 | 58 | なし | 変えない | — |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabBody.jsx:32` | `wakuInfo.note` | 選手を選ぶと、その選手がこのレースで入る想定コースでの成績を期間・条… | 注の段落 | 155 | A | 両方（札＋「?」へ。一致しない1文は残す） | §4 |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabGrid.jsx:291` | `wakuInfo.periodCaveat` | ※「全期間」は当社データで確認できる全ての走（2025年12月以降、… | 注の段落 | 95 | A,B | 両方（札＋「?」へ。一致しない1文は残す） | §3・§5・§6・§1 |
| レース詳細 枠情報 | `src/components/race/RaceWakuInfoTabToday.jsx:73` | `wakuInfo.periodHeader` | 期間・条件 | 列見出し・札 | 5 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.recentFinishesNote` | {{course}}コース（実際に進入したコース）から出走した直近1… | 値の下の文 | 36 | なし | 札で残す | §4 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.recentScope.current` | 2025年12月以降で | 値の横の短い札 | 11 | A | 札で残す＋一致しない1文 | §6 |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.recentScope.last1m` | 直近1ヶ月で | 値の横の短い札 | 6 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | （動的参照・未特定） | `wakuInfo.recentScope.last3m` | 直近3ヶ月で | 値の横の短い札 | 6 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | `src/components/race/DataRaceTable.jsx:209+` | `wakuInfo.sixBoat.fetchError` | 直近3期のコース別成績を読み込めませんでした。 | 空・失敗・待ちの文 | 23 | なし | 変えない | §5 |
| レース詳細 枠情報 | `src/components/race/SixBoatCourseTable.jsx:82?` | `wakuInfo.sixBoat.noteLocal` | 当地＝当社データ（2025年12月以降）のうち、この会場で実際に進入… | 注の段落 | 99 | なし | 「?」の頭へ | §6 |
| レース詳細 枠情報 | `src/components/race/SixBoatCourseTable.jsx:83?` | `wakuInfo.sixBoat.notePeriod` | 直近3期＝公式の期別成績（5〜10月・11〜4月の集計）の公開済みの… | 注の段落 | 83 | B | 両方（札＋「?」へ。一致しない1文は残す） | §5・§1 |
| レース詳細 枠情報 | `src/components/race/SixBoatCourseTable.jsx:82?` | `wakuInfo.sixBoat.noteSample` | 進入数が少ない艇（1コース10・2〜4コース30・5コース42・6コ… | 注の段落 | 89 | D | 「?」の頭へ | §4 |
| レース詳細 枠情報 | `src/components/race/SixBoatCourseTable.jsx:25?` | `wakuInfo.sixBoat.periodLabel` | 期間 | 列見出し・札 | 2 | A | 札で残す＋一致しない1文 | — |
| レース詳細 枠情報 | `src/components/race/SixBoatCourseTable.jsx:35?` | `wakuInfo.sixBoat.periodRecent3` | 直近3期 | 値の横の短い札 | 4 | A | 札で残す＋一致しない1文 | §5 |
| レース詳細 枠情報 | `src/components/race/WakuRecentRunsSixBoats.jsx:120` | `wakuInfo.sixBoatRecent.sub` | 各艇が今日の枠と同じコースで走った直近の着順（2025年12月以降） | 値の下の文 | 34 | なし | 札で残す | §6 |
| レース詳細 枠情報 | `src/components/race/WakuRecentRunsSixBoats.jsx:119` | `wakuInfo.sixBoatRecent.title` | 6艇の枠のコースでの直近10走 | 見出し | 15 | なし | 札で残す | §4 |
| レース詳細 枠情報 | `src/components/race/NigeSimulationCard.jsx:50+` | `wakuInfo.venueStatsAsOfToday` | ※最新の集計です（期間 {{start}}〜{{end}}）。このレ… | 値の下の文 | 50 | C | 両方（札＋「?」へ） | — |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:46` | （JSX 直書き） | 期（集計期間） | 列見出し・札 | 7 | なし | 札で残す | — |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:213` | （JSX 直書き） | 進入が10走未満のコースは率を出さず、10〜29走は「参考」と付けて… | 注の段落 | 38 | D | 「?」の頭へ | §4 |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:221` | （JSX 直書き） | 公式サイトの選手のコース別成績のページとは集計の期間が違うため、値が… | 注の段落 | 39 | B | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:252` | （JSX 直書き） | 1着率（■は全選手の同じコース・直近3期） | 見出し | 21 | B | 札で残す | §5 |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:261` | （JSX 直書き） | 全選手の同じコースの1着率（直近3期）と比べています。▲緑・▼赤は、… | 注の段落 | 41 | A,D | 「?」の頭へ | §5 |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:308` | （JSX 直書き） | ボートレース公式の期別成績です。この表の最新は{label}（集計{… | 注の段落 | 74 | C | 両方（札＋「?」へ） | §5・§1 |
| 選手ページ | `src/components/racer/RacerOfficialStats.jsx:335` | （JSX 直書き） | 「この期で決まった級」は、その期の成績の審査で決まった級です（「適用… | 注の段落 | 39 | なし | 「?」の頭へ | — |
| 選手ページ | `src/components/racer/RacerOfficialStatsChart.jsx:180` | （JSX 直書き） | 期ごとの勝率（公式）。右端の値は最新の期で、上の「選手調子（全国勝率… | 注の段落 | 38 | B | 両方（札＋「?」へ。一致しない1文は残す） | §1 |
| 選手ページ | `src/components/racer/RacerSummaryBlock.jsx:125` | （JSX 直書き） | 。上の出走表の値とは集計の期間が違います | 値の下の文 | 20 | B | 変えない（一致しない1文） | — |
| 選手ページ | `src/components/racer/RacerConditionStats.jsx:109` | （JSX 直書き） | 2025年12月以降・{n}走。天候・風速・波高はレース直前の発表値… | 値の下の文 | 36 | B | 両方（札＋「?」へ） | §6 |
| 選手ページ | `src/components/racer/RacerPerformanceStats.jsx:83` | （JSX 直書き） | 2025年12月以降・最大過去2年／過去90日（・勝利時） | 値の横の短い札 | 29 | A | 札で残す＋一致しない1文 | §2・§3・§6 |
| 選手ページ | `src/components/racer/RacerPerformanceTrends.jsx:22` | （JSX 直書き） | 直近{N}走 | 値の横の短い札 | 6 | A | 札で残す＋一致しない1文 | — |
| 選手ページ | `src/components/racer/RacerPerformanceTrends.jsx:25` | （JSX 直書き） | {年}年{月}月以降・最大過去2年 | 値の横の短い札 | 17 | A | 札で残す＋一致しない1文 | §3 |
| 選手ページ | `src/components/racer/RacerPerformanceTrends.jsx:66` | （JSX 直書き） | 展示タイムの推移（{期間}／過去90日） | 見出し | 20 | A | 札で残す＋一致しない1文 | §2 |
| 選手ページ | `src/components/racer/RacerPerformanceCards.jsx:54` | （JSX 直書き） | F率 …%（当サイト集計・2025年12月以降・{n}走） | 値の横の短い札 | 29 | B | 札で残す＋一致しない1文 | §6 |
| 選手ページ | `src/components/racer/RacerPerformanceCards.jsx:64` | （JSX 直書き） | {from}〜{to} の公式の期別成績・全会場 ／ 公式の期別成績… | 値の下の文 | 38 | B | 札で残す＋一致しない1文 | §5・§1 |
| 選手ページ | `src/components/racer/RacerPerformanceCards.jsx:68` | （JSX 直書き） | 直近30走: {平均ST} | 値の下の文 | 13 | A | 札で残す | §4 |
| 選手ページ | `src/components/racer/RacerPerformanceBreakdown.jsx:47` | （JSX 直書き） | 会場別成績（当地成績、2025年12月以降・最大過去2年・出走5走以… | 見出し | 36 | A,B,D | 両方（札＋「?」へ。一致しない1文は残す） | §3・§4・§6 |
| 選手ページ | `src/components/racer/RacerPerformanceBreakdown.jsx:74` | （JSX 直書き） | 枠番別成績（当サイト集計・2025年12月以降・全会場計） | 見出し | 29 | B | 両方（札＋「?」へ。一致しない1文は残す） | §6 |
| 選手ページ | `src/components/racer/RacerPerformanceBreakdown.jsx:102` | （JSX 直書き） | {会場}: 該当する出走がありません（対象期間: 2025年12月以… | 空・失敗・待ちの文 | 43 | なし | 変えない | §3・§6 |
| 選手ページ | `src/components/racer/RacerPerformanceFilters.jsx:137` | （JSX 直書き） | {since}以降で、 | 値の横の短い札 | 11 | A | 札で残す | — |
| 選手ページ | `src/components/racer/RacerBoatReturns.jsx:93` | （JSX 直書き） | 推移（各走の時点までの通算） | 見出し | 14 | C | 札で残す | — |
| 選手ページ | `src/components/racer/RacerMotorStatusCard.jsx:36` | （JSX 直書き） | 現行モーターの使用開始以降／過去90日 | 値の横の短い札 | 19 | A | 札で残す＋一致しない1文 | §2・§6 |
| 選手ページ | `src/components/racer/RacerMotorStatusCard.jsx:62` | （JSX 直書き） | 今節はまだこのモーターでの出走数が少なく、推移は表示できません。 | 空・失敗・待ちの文 | 32 | D | 変えない | §5 |
| 選手ページ | `src/components/racer/RacerMotorStatusCard.jsx:129` | （JSX 直書き） | 前節／今節 | 値の横の短い札 | 5 | なし | 札で残す | §5 |
| 選手ページ | `src/components/racer/RacerMotorStatusCard.jsx:145` | （JSX 直書き） | 直近の節／直近出走のモーター状況 | 値の横の短い札 | 16 | C | 札で残す | — |
| 的中実績 | `src/components/HitRacesVenueSection.jsx:41` | （JSX 直書き） | 全期間（14日間） | 列見出し・札 | 9 | なし | 札で残す | §6 |
| 的中実績 | `src/components/HitRacesListSection.jsx:10` | （JSX 直書き） | 過去14日間の的中レース | 見出し | 12 | なし | 札で残す | — |
| 的中実績 | `src/components/hits/VenueStatsTable.jsx:18` | （JSX 直書き） | 選択期間に展開予測の的中レースがありません | 空・失敗・待ちの文 | 21 | なし | 変えない | — |
| ダイジェスト | `src/components/digest/RateWithBaseline.jsx:102` | （JSX 直書き） | 直近90日 {率}%（{n}走） | 値の横の短い札 | 16 | A | 札で残す＋一致しない1文 | §2 |
| ダイジェスト | `src/components/digest/RateWithBaseline.jsx:106` | （JSX 直書き） | 直近90日 {n}走（母数が少なく率は出しません） | 値の横の短い札 | 25 | D | 札で残す | §2 |
| ダイジェスト | `src/components/digest/FlyingRacerList.jsx:18` | （JSX 直書き） | …2026年9月21日以降のため） | 値の下の文 | 17 | C | 「?」の頭へ | — |
| 履歴 | `src/pages/RaceHistory.jsx:56` | （JSX 直書き） | 過去90日分のデータを確認しています | 空・失敗・待ちの文 | 18 | なし | 変えない | §2 |
| 説明ページ（ポアロ） | `src/components/poirot/explanation/DetailsBlockParts.jsx:77` | （JSX 直書き） | 2025年12月以降の全レースの実戦データ。公式サイトから毎日集めて… | 注の段落 | 37 | なし | 変えない | §6・§1 |
| 説明ページ（ポアロ） | `src/components/poirot/explanation/DetailsBlockParts.jsx:89` | （JSX 直書き） | 実測パフォーマンス（2026年9月時点・学習に使っていない直近の6,… | 見出し | 41 | C | 変えない | — |
| 説明ページ（ポアロ） | `src/components/poirot/explanation/DetailsBlockParts.jsx:121` | （JSX 直書き） | 回収率100%超は未達（2026年9月時点で最良でも約92%） | 値の下の文 | 31 | C | 変えない | — |
| 説明ページ（ポアロ） | `src/components/poirot/explanation/KeyPoints.jsx:46` | （JSX 直書き） | 学習に使っていない約7千レースの検証（2026年9月時点）で単勝ベタ… | 値の下の文 | 45 | C | 変えない | — |
| 説明ページ（ポアロ） | `src/components/poirot/PoirotExplanation.jsx:15` | （JSX 直書き） | ポアロ予想は、2025年12月以降の全レースの実戦データから学習した… | 注の段落 | 35 | なし | 変えない | §6 |
| 説明ページ（マイクロフト） | `src/components/holmes/explanations/MycroftExplanation.jsx:101` | （JSX 直書き） | 選手Aの直近{MAX_HISTORY}走をTransformerに入… | 注の段落 | 40 | なし | 変えない | — |
| 説明ページ（マイクロフト） | `src/components/holmes/explanations/MycroftDiagramLayers.jsx:37` | （JSX 直書き） | 選手の過去32走 | 列見出し・札 | 8 | なし | 変えない | §4 |
