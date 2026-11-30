<!-- inventory: what=「?」と画面の注釈の説明文; key=指標の棚卸しの行ID（無ければ hint-）; as-of=2026-11-30 -->
# 説明の文の棚卸し（表の前半 H-001〜H-185）

前の棚卸し・拾い方・列の意味・要約・抜けている用語は `hints-1.md`、後半は `hints-3.md`。時点 origin/master feb2b3e18。**件数・種類・案・行ID は機械で当てた想定で、行ごとに人が確かめていない（未検証）**。「~」は近い行で当てた行ID。

| 行ID | 連番 | 画面 | 部品:行 | 訳のキー | 今の文（短く） | 字数 | 置き場 | 種類 | 案 | 期間表の行 |
|---|---|---|---|---|---|---|---|---|---|---|
| hint-001 | H-001 | レース/基本情報 | `src/components/race/basic-info/BasicInfoNotes.jsx:48` | `termHints.basicInfoDayMedian` | 棒の長さは、今日出走する選手（＿人）の勝率の最低〜最高で決めています。縦… | 67 | 「?」の中 | 読み方 | 統計のまま |  |
| race-503 | H-002 | レース/基本情報 | `src/components/race/RaceCardDataTableLogic.js:2` | `termHints.localWinRate` | この会場でのその選手の勝率です。得意な会場かどうかの目安になります | 33 | 「?」の中 | 用語 | 用語のまま |  |
| hint-002 | H-003 | レース/基本情報 | `src/components/race/basic-info/RacerMotorBand.jsx:129` | `termHints.racerMotorBand` | 線の下の段は、選んだ艇の選手が節ごとに乗ったモーターの号機と、その節の初… | 214 | 「?」の中 | 集計+読み方+統計の注意 | 統計のまま | 期:58 期-2:124 |
| race-511 list-54 | H-004 | レース/基本情報 | `src/components/race/raceIndicatorsRowDefs.jsx:276` | `termHints.form` | 直近の勝率が、普段の勝率と比べて上がっているか下がっているかを示す差分で… | 37 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:112 |
| race-001 race-004 race-005 … | H-005 | レース/基本情報 | `src/components/race/basic-info/BarRow.jsx:7` | `termHints.avgSt` | 公式の出走表と同じ平均STです（公式の期別成績・全会場。「選手調子（全国… | 80 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:102 |
| race-512 | H-006 | レース/基本情報 | `src/components/race/raceIndicatorsRowDefsSt.jsx:38` | `termHints.avgStOfficialPeriod` | 公式の出走表と同じ平均STです（＿〜＿ の成績。公式の期別成績・全会場。… | 100 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:104 |
| ~race-512 | H-007 | レース/基本情報 | `src/components/race/raceIndicatorsRowDefsSt.jsx:13` | `termHints.avgSt30` | 前日までの直近30走の平均STです（F・Lを除く）。龍神ソナー・思考アシ… | 63 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:103 |
| ~race-512 | H-008 | レース/基本情報 | `src/components/race/raceIndicatorsRowDefsSt.jsx:15` | `termHints.exSt` | 直前の展示航走でのスタートタイミングです。金の枠は6艇の中で最も良い値で… | 75 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-511 list-54 | H-009 | レース/基本情報 | `src/components/race/raceIndicatorsRowDefs.jsx:284` | `termHints.racerForm` | 出走選手それぞれの、最近の成績推移（勝率の上がり下がり）を示すグラフです | 36 | 「?」の中 | 用語 | 用語のまま |  |
| race-043 | H-010 | レース/基本情報 | `src/components/race/basic-info/FilterControls.jsx:97` | `termHints.basicInfoOfficial` | 「公式」は公式の出走表と同じ勝率・2連率・3連率・平均ST。平均STは … | 131 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:105 |
| race-005 race-274 race-319 … | H-011 | レース/基本情報 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `basicInfo.trend.motorBand.note` | 線の下の段は、選んだ艇の選手が節ごとに乗ったモーターの号機と、その節のそ… | 145 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ | 期-2:20 |
| hint-003 | H-012 | レース/基本情報 | `src/components/race/basic-info/TrendChart.jsx:202` | `basicInfo.trend.axisNote` | の走の日付（横は各艇の走の順、右端が最新） | 21 | 画面に直に | その他 | 画面に短く残す |  |
| hint-004 | H-013 | レース/基本情報 | `src/components/race/basic-info/BasicInfoTrend.jsx:286` | `basicInfo.trend.note` | 💡 各点はその時点の直近30走の＿。元は当サイトの走の記録（直近2年）。… | 59 | 画面に直に | 集計+その他 | 統計の「?」へ | 期-2:22 |
| hint-005 | H-014 | レース/基本情報 | `src/components/race/basic-info/WinRateTrend.jsx:74` | `basicInfo.trend.winRateNote` | 💡 各期の値は公式の期別成績の勝率（半年ごとの算出期間・全レース）。線が… | 110 | 画面に直に | 用語+集計+読み方 | 統計の「?」へ・意味は用語へ | 期-2:25 |
| race-005 | H-015 | レース/基本情報 | `src/components/race/basic-info/FilterControls.jsx:172` | `basicInfo.note` | 選手ごとの成績を条件を変えて比較できます。バーをタップすると詳細（直近1… | 53 | 画面に直に | 集計+読み方+その他 | 統計の「?」へ | 期-2:36 |
| race-030 | H-016 | レース/基本情報 | `src/components/race/basic-info/FilterControls.jsx:188` | `basicInfo.winRateSwitchCaveat` | ※グレード・期間で絞り込むと、公式の勝率（点数）ではなく、その条件で1着… | 54 | 画面に直に | 集計 | 統計の「?」へ | 期-2:41 |
| hint-006 | H-017 | レース/基本情報 | `src/components/race/basic-info/BasicInfoNotes.jsx:34` | `basicInfo.relativeBarNote` | ※棒の長さは、この6艇の中での比較です。差が小さくても長さは大きく開くの… | 53 | 画面に直に | 用語+読み方+その他 | 統計の「?」へ・意味は用語へ |  |
| hint-007 | H-018 | レース/基本情報 | `src/components/race/basic-info/BasicInfoNotes.jsx:41` | `basicInfo.dayMedianNote` | 縦の線＝今日出走する選手（＿人）の真ん中 | 24 | 画面に直に | 用語+読み方 | 画面に短く残す |  |
| race-018 | H-019 | レース/基本情報 | `src/components/race/basic-info/TrendView.jsx:30` | `basicInfo.trendNote` | このレースより前の直近10走（新しい順。グレード・期間の条件によらない）… | 49 | 画面に直に | 集計+読み方 | 統計の「?」へ | 期-2:26 |
| race-026 | H-020 | レース/基本情報 | `src/components/race/basic-info/VenueRankingView.jsx:25` | `basicInfo.venueRankingNote` | 当社集計・取得できる全期間（グレード・期間の絞り込みにかかわらず）。5走… | 50 | 画面に直に | 集計 | 統計の「?」へ | 期-2:38 |
| hint-008 | H-021 | レース/基本情報 | `（未特定）` | `basicInfo.meetNote` | 今節（この開催）のこれまでの走り。日付をタップでレース詳細へ | 30 | 画面に直に | 読み方+その他 | 画面に短く残す | 期-2:32 |
| hint-009 | H-022 | レース/基本情報 | `（未特定）` | `basicInfo.meetCompareNote` | 勝負駆けは「この中で誰が一番欲しがっているか」で決まる | 27 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-028 | H-023 | レース/基本情報 | `src/components/race/basic-info/ConditionsView.jsx:131` | `basicInfo.conditionsNote` | 条件ごとの＿（当社集計・取得できる全期間）。上のバーの公式値とは集計方法… | 59 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期-2:27 |
| race-029 | H-024 | レース/基本情報 | `src/components/race/basic-info/ConditionsHowToRead.jsx:36` | `basicInfo.conditionsBaseNote` | ※母数が他の行と違います。＿が母数で、これはその条件を判定できた走の数で… | 64 | 画面に直に | 集計 | 統計の「?」へ |  |
| race-032 | H-025 | レース/基本情報 | `src/components/race/basic-info/ConditionsView.jsx:141` | `basicInfo.conditionsCourseCaveat` | ※この表は全コース込みの集計です（今日と同じ＿枠での出走は過去＿走）。枠… | 70 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| ~race-030 | H-026 | レース/基本情報 | `src/components/race/basic-info/ConditionsHowToRead.jsx:18` | `basicInfo.conditionsFinalDayCaveat` | ※最終日は優勝戦を含み、勝ち上がった選手が1号艇に入ります。選手の力だけ… | 59 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-030 | H-027 | レース/基本情報 | `src/components/race/basic-info/ConditionsHowToRead.jsx:24` | `basicInfo.conditionsWaveExcludedNote` | ※「波5cm以上」からは、＿の走（＿走）を除いています。＿は波高を5cm… | 83 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| race-031 | H-028 | レース/基本情報 | `src/components/race/basic-info/ConditionsView.jsx:46` | `basicInfo.conditionsFStNote` | F持ちの平均ST ＿（n=＿）／Fなし ＿（n=＿）。Fを持った選手はス… | 103 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ |  |
| race-033 | H-029 | レース/基本情報 | `src/components/race/basic-info/ConditionsView.jsx:86` | `basicInfo.conditionsAllZeroHint` | この指標はどの条件も1%未満で、行ごとの差が読めません。外枠中心の選手は… | 63 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~race-037 | H-030 | レース/基本情報 | `src/components/race/basic-info/PeriodBox.jsx:42` | `basicInfo.periodFallbackNote` | ※前期（＿〜＿）の成績をまだ取り込んでいないため、前々期を表示しています | 48 | 画面に直に | 集計 | 統計の「?」へ | 期-2:10 |
| hint-010 | H-031 | レース/基本情報 | `（未特定）` | `basicInfo.periodDiffFallbackNote` | ※前期の成績を取り込むまで、出走表の値との差は出していません | 30 | 画面に直に | 集計 | 画面に短く残す | 期-2:7 |
| hint-011 | H-032 | レース/基本情報 | `（未特定）` | `basicInfo.periodDiffFallbackNoteDate` | ※前期の成績を取り込むまで、出走表の値との差は出していません（前期との差… | 57 | 画面に直に | 集計 | 統計の「?」へ | 期-2:8 |
| hint-012 | H-033 | レース/基本情報 | `（未特定）` | `basicInfo.periodDiffWithheldNote` | ※期が替わって3か月は、出走表の値の大半が前期と同じ期間の成績なので、前… | 69 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期-2:9 |
| hint-013 | H-034 | レース/基本情報 | `src/components/race/basic-info/BasicInfoNotes.jsx:18` | `basicInfo.accidentLegend` | 事故率＝今期の事故点÷出走回数（目安）。0.70を超えると次の級別審査で… | 114 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ | 期:249 |
| race-014 | H-035 | レース/基本情報 | `src/components/race/basic-info/AccidentSummary.jsx:65` | `basicInfo.accidentNote` | 事故点は公式の配点（F・出遅れ20点、妨害失格15点、選手責任の失格・欠… | 141 | 画面に直に | 集計+その他 | 統計の「?」へ | 期:251 |
| race-041 | H-036 | レース/基本情報 | `src/components/race/basic-info/FilterControls.jsx:133` | `basicInfo.periodCurrentNote` | 今期は ＿ 以降の当サイトに記録した走から計算（勝率は1着率） | 38 | 画面に直に | 集計 | 統計の「?」へ | 期:255 |
| race-005 race-274 race-319 … | H-037 | レース/基本情報 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `dataTable.note` | 勝率・当地・2連率は公式の出走表の値です。平均ST・モーター2連率・枠番… | 122 | 画面に直に | 用語+集計+統計の注意+その他 | 統計の「?」へ・意味は用語へ | 期-2:57 |
| hint-014 | H-038 | レース/基本情報 | `src/components/race/DataRaceTable.jsx:227` | `dataTable.localDiffNote` | 当地勝率の下の数字は、本人の全国勝率との差です（＋は当地のほうが高い。当… | 53 | 画面に直に | 用語+読み方+その他 | 統計の「?」へ・意味は用語へ |  |
| race-064 | H-039 | レース/基本情報 | `src/components/race/RecentRunsBar.jsx:85` | `recentRuns.legend` | いちばん上は月日、次に実際に進入したコース、着順、STとそのレース内での… | 66 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| race-085 race-129 | H-040 | レース/基本情報 | `src/components/race/RaceMeetTabDetail.jsx:181` | `basicInfo.meetScoreNote` | 公式の得点率一覧は予選終了時点の値なので、予選中は当社で計算しています。… | 85 | 開閉の中 | 集計+その他 | 統計の「?」へ | 期-2:34 |
| race-149 | H-041 | レース/直前 | `src/pure/raceIndicatorText.js:64` | `termHints.oriLap` | 展示航走でコースを1周するのにかかった秒数です。小さいほど総合的に足が良… | 104 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-149 | H-042 | レース/直前 | `src/pure/raceIndicatorText.js:65` | `termHints.oriHalfLap` | 展示航走で半周（1マークから2マーク）にかかった秒数です。小さいほど良い… | 103 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-149 race-151 | H-043 | レース/直前 | `src/components/race/RaceBeforeInfoTab.jsx:176` | `termHints.oriTurn` | 展示航走の旋回にかかった秒数です。小さいほどターンが鋭く、差し・まくり差… | 111 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| ~race-149 | H-044 | レース/直前 | `src/pure/raceIndicatorText.js:67` | `termHints.oriStraight` | 展示航走の直線区間の秒数です。小さいほど直線の伸びが良く、まくりや追い上… | 103 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-154 race-526 | H-045 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:59` | `termHints.tilt` | モーターの角度調整（チルト）の設定値です。選手が直前展示で決めた設定で、… | 60 | 「?」の中 | 用語+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-154 race-155 race-526 … | H-046 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:79` | `termHints.adjustmentWeight` | 選手の体重に合わせて艇に積む調整重量です。値自体の高低が好走・凡走を示す… | 45 | 「?」の中 | 用語+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-153 race-515 list-60 | H-047 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:31` | `termHints.todayWeight` | 当日計量時点の実測体重です。値自体の高低が好走・凡走を示すものではありま… | 38 | 「?」の中 | 用語+統計の注意 | 分ける: 意味→用語、残り→統計 | 期-2:127 |
| race-156 race-528 | H-048 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:108` | `termHints.partsChanged` | 今回のレースに向けて交換された部品・プロペラです。交換自体の良し悪しを示… | 46 | 「?」の中 | 用語+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| hint-015 | H-049 | レース/直前 | `src/components/race/RaceBeforeInfoTabRows.jsx:172` | `termHints.exhibitionTopRate` | 自艇の展示タイムが単独最速だったレースに限定した1着率・2連対率・3連対… | 61 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:109 |
| hint-016 | H-050 | レース/直前 | `src/components/race/RaceBeforeInfoTabRows.jsx:188` | `termHints.meetExhibitionTrend` | 今節（このモーターを使い始めてから）の前走展示タイムと平均展示タイムです | 36 | 「?」の中 | （分けられず） | 統計のまま | 期-2:114 |
| race-162 race-163 race-164 … | H-051 | レース/直前 | `src/components/race/RaceBeforeInfoTab.jsx:64` | `termHints.meetOriLap` | 今節の前走と平均の、展示航走1周のタイムです。そのレースの展示が出る前か… | 41 | 「?」の中 | 用語 | 用語のまま | 期-2:116 |
| race-162 race-163 race-164 … | H-052 | レース/直前 | `src/components/race/RaceBeforeInfoTab.jsx:67` | `termHints.meetOriHalfLap` | 今節の前走と平均の、展示航走の半周（1マークから2マーク）のタイムです。… | 54 | 「?」の中 | 用語 | 用語のまま | 期-2:115 |
| race-151 race-162 race-163 … | H-053 | レース/直前 | `src/components/race/RaceBeforeInfoTab.jsx:72` | `termHints.meetOriTurn` | 今節の前走と平均の、展示航走の旋回のタイムです。小さいほどターンが鋭く、… | 54 | 「?」の中 | 用語 | 用語のまま | 期-2:118 |
| race-162 race-163 race-164 … | H-054 | レース/直前 | `src/components/race/RaceBeforeInfoTab.jsx:77` | `termHints.meetOriStraight` | 今節の前走と平均の、展示航走の直線区間のタイムです。小さいほど直線が伸び… | 55 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 | 期-2:117 |
| race-516 | H-055 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:161` | `termHints.prevResult` | 同じ会場・同じ節で、このレースより前に最後に走ったレースの着順・進入コー… | 256 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 | 期:54 期-2:122 |
| race-523 race-536 | H-056 | レース/直前 | `src/components/race/raceIndicatorsRowDefsBefore.jsx:239` | `termHints.returnRate` | その艇番で実際に舟券を買っていた場合の過去の回収率。下の「◯走」は、この… | 73 | 「?」の中 | 用語+集計+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-178 | H-057 | レース/直前 | `src/components/race/RacePitReportSectionParts.jsx:17` | `termHints.pitConfidence` | 公式サイトに表示されている表記をそのまま掲載しています。★の定義は公式サ… | 48 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 |  |
| hint-017 | H-058 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:134` | `beforeInfo.bestLegend` | 金の枠は6艇の中で最も良い値（同じ値は全部。「今節〜」の行は前走の値で比… | 82 | 画面に直に | 読み方+統計の注意+その他 | 統計の「?」へ | 期-2:42 |
| hint-018 | H-059 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:125` | `beforeInfo.turnTimeVenueNote` | この場のまわり足は会場独自の計測で、他場と値の水準が違います（11〜12… | 56 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-019 | H-060 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:128` | `beforeInfo.detailTableNote` | 展示タイム1位勝率とこの枠からの進入コースは2025年12月以降（いずれ… | 73 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期-2:43 |
| hint-020 | H-061 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:119` | `beforeInfo.preExhibitionNote` | 体重・調整重量は展示前の値です。チルトは展示航走の後に公開されます | 33 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-021 | H-062 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:88` | `beforeInfo.originalExhibitionNote` | 取得した値をそのまま表示しています（要約・改変・再配布はしていません）。… | 59 | 画面に直に | 状態 | 変えない（状態の文） |  |
| race-327 | H-063 | レース/直前 | `src/components/race/EntryCourseDistributionCard.jsx:34` | `beforeInfo.entryDistNote` | 今回と同じ枠番で出走したとき、本番で何コースに入ったか（2025年12月… | 42 | 画面に直に | 集計 | 統計の「?」へ | 期-2:44 |
| hint-022 | H-064 | レース/直前 | `src/components/race/RaceBeforeInfoTabNotes.jsx:87` | `beforeInfo.rawValuesNote` | 出典の値をそのまま表示しています（要約・改変・再配布はしていません）。最… | 53 | 画面に直に | 状態 | 変えない（状態の文） |  |
| ~race-144 | H-065 | レース/直前 | `src/components/race/RaceBeforeInfoTabChart.jsx:196` | `beforeInfo.exhibitionChartNote` | 棒が長いほど速い（最も遅い艇との差）。数字は実際の展示タイム（秒） | 33 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| race-166 | H-066 | レース/直前 | `src/components/race/MeetFormTrendCard.jsx:151` | `beforeInfo.meetFormNote` | 点の数字は実際の着順（金は1着）。点を押すと、その走の値とレース詳細への… | 155 | 画面に直に | 用語+集計+読み方+その他 | 統計の「?」へ・意味は用語へ | 期:67 期-2:47 |
| hint-023 | H-067 | レース/直前 | `src/components/race/RacePitReportSectionParts.jsx:119` | `pitReport.cardNote` | 公式の内容を要約・改変せずに載せています。★は公式の表記のままで、定義は… | 84 | 画面に直に | 読み方+状態+その他 | 統計の「?」へ |  |
| race-046 | H-068 | レース/枠別 | `src/components/race/SixBoatCourseTable.jsx:117` | `termHints.sixBoatCourseDiffBar` | 棒は、全国の同じコースの1着率（中央の線）からの差です。緑は全国より高く… | 139 | 「?」の中 | 集計+読み方+統計の注意 | 統計のまま |  |
| race-327 | H-069 | レース/枠別 | `src/components/race/EntryCourseDistributionCard.jsx:32` | `termHints.entryCourseDistribution` | 今回と同じ枠番で出走したレースで、本番に何コースから進入したかの割合です… | 116 | 「?」の中 | 用語+集計+読み方 | 分ける: 意味→用語、残り→統計 | 期-2:107 |
| race-075 race-326 | H-070 | レース/枠別 | `src/components/race/NigeSimulationCard.jsx:37` | `termHints.nigeSimulation` | 1コースの艇が逃げて1着になったレースだけを集めて、2着に来たコースの割… | 71 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 |  |
| ~race-063 ~race-183 | H-071 | レース/枠別 | `src/components/race/RaceWakuInfoTabBody.jsx:32` | `wakuInfo.note` | 選手を選ぶと、その選手がこのレースで入る想定コースでの成績を期間・条件ご… | 155 | 画面に直に | 用語+集計+読み方+その他 | 統計の「?」へ・意味は用語へ | 期:68 期-2:153 |
| race-070 | H-072 | レース/枠別 | `（未特定）` | `wakuInfo.recentFinishesNote` | ＿コース（実際に進入したコース）から出走した直近10走 | 36 | 画面に直に | 集計 | 統計の「?」へ | 期-2:156 |
| race-073 race-076 | H-073 | レース/枠別 | `src/components/race/NigeSimulationCard.jsx:49` | `wakuInfo.venueStatsAsOfToday` | ※最新の集計です（期間 ＿〜＿）。このレースの日の時点の値ではありません | 50 | 画面に直に | 集計+その他 | 統計の「?」へ | 期-2:168 |
| ~race-076 | H-074 | レース/枠別 | `src/components/race/RaceWakuInfoTabCards.jsx:117` | `wakuInfo.kimariteCaveat` | ※この会場での全レース・全艇を合算した決まり手の発生割合です（選手個人の… | 46 | 画面に直に | 集計 | 統計の「?」へ |  |
| ~race-057 | H-075 | レース/枠別 | `src/components/race/RaceWakuInfoTabGrid.jsx:292` | `wakuInfo.gridCaveat` | コースは実際に進入したコース（枠番ではありません）。データが取れていない… | 50 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| race-058 | H-076 | レース/枠別 | `src/components/race/RaceWakuInfoTabGrid.jsx:291` | `wakuInfo.periodCaveat` | ※「全期間」は当社データで確認できる全ての走（2025年12月以降、最大… | 95 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期-2:154 |
| hint-024 | H-077 | レース/枠別 | `src/components/race/WakuRecentRunsSixBoats.jsx:146` | `wakuInfo.sixBoatRecent.hint` | 升を押すと、その走の会場・R・種別が出ます | 21 | 画面に直に | 読み方 | 画面に短く残す |  |
| race-071 race-072 race-322 | H-078 | レース/枠別 | `src/components/race/Course1LossCard.jsx:59?` | `wakuInfo.course1Loss.note1` | ※割合の分母は1コースで走った全ての走です（負けた走の中の割合ではありま… | 95 | 画面に直に | 集計 | 統計の「?」へ |  |
| ~race-071 ~race-072 ~race-322 | H-079 | レース/枠別 | `src/components/race/Course1LossCard.jsx:60?` | `wakuInfo.course1Loss.note2` | ※1着の多さは、上の「6艇の選手本人のコース別成績」の1着率にあります。… | 114 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期-2:142 |
| ~race-071 ~race-072 ~race-322 | H-080 | レース/枠別 | `src/components/race/Course1LossCard.jsx:60?` | `wakuInfo.course1Loss.note2Local` | ※1着の多さは、上の「6艇の選手本人のコース別成績」の1着率にあります。… | 127 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ |  |
| race-071 race-072 race-322 | H-081 | レース/枠別 | `src/components/race/Course1LossCard.jsx:59?` | `wakuInfo.nigashi.note1` | ※割合の分母は、進入2コースで走った全ての走です。今日の2号艇が2コース… | 75 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ |  |
| race-119 race-120 | H-082 | レース/今節 | `src/components/race/RaceMeetTabSparks.jsx:39` | `termHints.meetSparks` | ST・展示とも今節の走ごとの値で、上ほど速い。STの破線はこの選手の通常… | 177 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 | 期:60 期-2:119 |
| hint-025 | H-083 | レース/今節 | `src/components/race/RaceMeetTab.jsx:201` | `meetTab.note` | この節（開催）の6艇の勝負駆けと、選んだ1艇の走りを見ます | 29 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-026 | H-084 | レース/今節 | `src/components/race/RaceMeetTab.jsx:96` | `meetTab.notYetRunNote` | 「今節初戦」は、このレースが今節の最初の走で、まだ得点率がない選手です。 | 36 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-027 | H-085 | レース/今節 | `src/components/race/RaceMeetTab.jsx:95` | `meetTab.notYetRunCancelledNote` | 「未出走」は、今節まだ1走もしていない選手です。 | 24 | 画面に直に | 用語+集計 | 画面に短く残す |  |
| ~race-108 | H-086 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:180` | `meetTab.rowHint` | 行をタップすると、下の詳細がその選手に変わります。 | 25 | 画面に直に | 読み方 | 画面に短く残す |  |
| ~race-109 | H-087 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:133` | `meetTab.bestLegend` | 金の枠は6艇の中で最も良い値（同じ値は全部）。 | 23 | 画面に直に | 読み方 | 画面に短く残す |  |
| ~race-108 | H-088 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:184` | `meetTab.smallSampleLegend` | ⚠ は3走未満（得点率がまだ荒い）。 | 18 | 画面に直に | 集計 | 画面に短く残す | 期-2:96 |
| race-106 race-107 | H-089 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:56` | `meetTab.borderNote` | 青い点線より上が準優の目安内（番組は未定のため確定ではありません）。 | 34 | 画面に直に | 読み方 | 統計の「?」へ |  |
| ~race-106 | H-090 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:28` | `meetTab.seriesSplitNote` | この節はＷ優勝戦で、勝ち上がりが2つに分かれています（節全体は＿人）。節… | 85 | 画面に直に | 用語 | 用語の「?」へ |  |
| ~race-106 | H-091 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:32` | `meetTab.seriesMixedNote` | この節はＷ優勝戦で勝ち上がりが2つに分かれていますが、このレースは両方の… | 74 | 画面に直に | 用語 | 用語の「?」へ |  |
| ~race-109 | H-092 | レース/今節 | `src/components/race/RaceMeetTabCompareSide.jsx:152` | `meetTab.rankSourceNote` | 節内順位は当社計算です。順位から外すのは、予選が終わるまでに今節F（フラ… | 96 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ | 期-2:93 |
| ~race-113 | H-093 | レース/今節 | `src/components/race/RaceMeetTabTrend.jsx:188` | `meetTab.trendChartNote` | 6艇を同じ物差しで重ね、選んだ艇を太く描きます。点の中の数字はその走の着… | 123 | 画面に直に | 用語+読み方+その他 | 統計の「?」へ・意味は用語へ |  |
| hint-028 | H-094 | レース/今節 | `（未特定）` | `meetTab.compareTrendNote` | 同じ節・同じ水面を走った6艇を同じ物差し（6艇の最小〜最大）で並べていま… | 83 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| ~race-113 | H-095 | レース/今節 | `src/components/race/RaceMeetTabTrend.jsx:187` | `meetTab.compareTrendHint` | 行をタップすると、下の詳細がその選手に変わります | 24 | 画面に直に | 読み方 | 画面に短く残す |  |
| hint-029 | H-096 | レース/今節 | `（未特定）` | `meetTab.compareTrendFinishNote` | 点の下の数字はその走の着順です（F＝フライング、欠＝欠場、転・落・妨など… | 44 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| race-106 | H-097 | レース/今節 | `src/components/race/RaceMeetTabForecast.jsx:236` | `meetTab.forecastNote` | 色が付いたセルは、今日その着順を取れば、今日の終わりに準優の目安（＿位＝… | 195 | 画面に直に | 用語+集計+読み方+その他 | 統計の「?」へ・意味は用語へ | 期:62 期-2:92 |
| race-106 | H-098 | レース/今節 | `src/components/race/RaceMeetTabForecast.jsx:244` | `meetTab.forecastRateBlueNote` | 得点率の列の青い数字は、今の得点率で準優の目安以上の選手です。今日の着順… | 66 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-030 | H-099 | レース/今節 | `src/components/race/RaceMeetTab.jsx:91` | `meetTab.absentNote` | 「欠場」は、今節ここまでの走が全て欠場の選手です。走数が0のため、得点率… | 47 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| hint-031 | H-100 | レース/今節 | `src/components/race/RaceMeetTab.jsx:98` | `meetTab.finishAbsentNote` | 着順の「欠」は欠場した走で、得点率の走数に入れません。 | 27 | 画面に直に | 集計 | 画面に短く残す |  |
| hint-032 | H-101 | レース/今節 | `src/components/race/RaceMeetTab.jsx:90` | `meetTab.postPrelimFlyingNote` | 順位の下の「予選後F」は、予選が終わった後のレースでフライングを切った選… | 75 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| race-118 | H-102 | レース/今節 | `src/components/race/RaceMeetTabTrend.jsx:185` | `meetTab.trendStAvgNote` | 今節平均ST（フライングの走は除く）と6艇の中の速い順。3走未満は出しま… | 62 | 画面に直に | 集計+統計の注意+その他 | 統計の「?」へ | 期-2:101 |
| race-128 | H-103 | レース/今節 | `src/components/race/RaceMeetTabDetail.jsx:118` | `meetTab.prelimOverNote` | 予選は＿で終了。得点率はここで確定していて、今日の着順では動きません。 | 42 | 開閉の中 | 用語+その他 | 用語の「?」へ |  |
| race-079 race-184 | H-104 | レース/ST | `src/components/race/RaceStConsiderationCard.jsx:217` | `termHints.stStable` | そのレースで一番早くスタートを切った艇と比べて、0.05秒以内でスタート… | 108 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 |  |
| race-080 race-185 | H-105 | レース/ST | `src/components/race/RaceStConsiderationCard.jsx:292` | `termHints.stBreakout` | 自分より内側のコースの艇すべてより、0.07秒以上早くスタートを切った回… | 254 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期:55 期-2:126 |
| race-186 | H-106 | レース/ST | `src/components/race/RaceStConsiderationCard.jsx:351` | `termHints.stLate` | そのレースで一番早くスタートを切った艇より、0.1秒以上遅れた割合です。… | 126 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 |  |
| race-077 race-181 | H-107 | レース/ST | `src/components/race/RaceStConsiderationCard.jsx:123` | `termHints.flyingCount` | 級別は、このレースの出走表の値です。Fは今期のフライング本数（金1本・赤… | 175 | 「?」の中 | 用語+集計+読み方 | 分ける: 意味→用語、残り→統計 | 期:65 期-2:111 |
| hint-033 | H-108 | レース/ST | `src/components/race/basic-info/BasicInfoNotes.jsx:14` | `flyingBadge.legend` | F＝出走表の今期フライング本数（金は1本、赤は2本）。「今節」付きは、そ… | 136 | 画面に直に | 用語+集計+読み方+その他 | 統計の「?」へ・意味は用語へ | 期-2:67 |
| hint-034 | H-109 | レース/ST | `src/components/race/RaceStConsiderationCard.jsx:458` | `stConsideration.caveat` | 緑は同コース・同級別の平均より良い、赤は悪い（差が率は±1.0以内・抜出… | 244 | 画面に直に | 集計+読み方+統計の注意+その他 | 統計の「?」へ | 期:57 期-2:76 |
| race-188 | H-110 | レース/ST | `src/components/race/RaceStConsiderationCardFolds.jsx:148` | `stConsideration.histogramNote` | ＿コース・＿での＿走／薄い棒＝同コース・同級別の平均（＿走） | 63 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| race-188 | H-111 | レース/ST | `src/components/race/RaceStConsiderationCardFolds.jsx:156` | `stConsideration.histogramLegend` | 横軸はST（0.05刻み）。濃い棒がこの選手、薄い棒が同じコース・同じ級… | 79 | 画面に直に | 集計+読み方 | 統計の「?」へ |  |
| race-084 race-189 | H-112 | レース/ST | `src/components/race/RaceStConsiderationCardFolds.jsx:193` | `stConsideration.historyNote` | ＿コースから出走した全＿走（新しい順） | 32 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-035 | H-113 | レース/ST | `src/components/race/RaceStHistoryTrend.jsx:49` | `stConsideration.trendNote` | 想定コースで走った直近60走までの ST（上ほど速い、右が最新）。F＝フ… | 46 | 画面に直に | 用語+集計+読み方 | 統計の「?」へ・意味は用語へ | 期-2:77 |
| race-288 | H-114 | レース/AI | `src/components/race/RaceAiPredictionTab.jsx:373` | `termHints.turnPrediction` | どの艇がどの決まり手（逃げ・差し・まくり…）で1着になりそうかを、確率付… | 84 | 「?」の中 | 用語 | 用語のまま |  |
| race-292 | H-115 | レース/AI | `src/components/race/VolatilityDisplay.jsx:168` | `termHints.inKuzureIndex` | 1号艇（インコース）がどれだけ崩れやすいかを、過去90日・同会場のレース… | 77 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:113 |
| race-292 | H-116 | レース/AI | `src/components/race/VolatilityDisplay.jsx:189` | `volatility.collectingDataDesc` | この会場のイン崩れ傾向を判定するための実績データを蓄積中です。運用開始か… | 53 | 画面に直に | 集計+状態+その他 | 統計の「?」へ | 期:108 |
| hint-036 | H-117 | レース/AI | `（未特定）` | `aiPredictionTab.analogy.breakdownNote` | 意味の近い項目（勝率と2連率、レース内の順位など）はまとめています。個別… | 44 | 画面に直に | 統計の注意+その他 | 統計の「?」へ |  |
| hint-037 | H-118 | レース/AI | `（未特定）` | `aiPredictionTab.analogy.magnitudeNote` | 割合は、有利・不利のどちらに働いたかを問わない「効きの大きさ」です。 | 34 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-038 | H-119 | レース/AI | `（未特定）` | `aiPredictionTab.analogy.compareCaption` | 艇番ごとの効きの割合（%。列ごとに合計100%）。下の「全艇」は2〜5号… | 52 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-427 race-431 | H-120 | レース/AI | `src/components/race/analogy/ConditionFactsTab.jsx:275?` | `aiPredictionTab.analogy.facts.boatFoldNote` | （参考: 全国・6艇ともA1で見ると）ボート2連率が一番高いとき・低いと… | 90 | 画面に直に | 用語+統計の注意+その他 | 統計の「?」へ・意味は用語へ |  |
| race-329 | H-121 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.nat_win.desc` | 全国のレースでの勝率（出走表の値。選手の成績） | 23 | 画面に直に | その他 | 画面に短く残す |  |
| race-329 | H-122 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.loc_win.desc` | この会場（＿）での勝率（出走表の値。選手の成績） | 32 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-329 | H-123 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.recent_win30.desc` | その選手の直近30走で1着だった割合（選手の成績） | 25 | 画面に直に | 集計 | 画面に短く残す | 期:126 |
| race-329 | H-124 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.motor_2.desc` | モーター＝エンジン。節ごとに抽選で割り当てられる。そのモーターがこれまで… | 57 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| race-329 | H-125 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.boat_2.desc` | ボート＝船体（エンジンを載せる艇）。モーターとは別に抽選で割り当てられる… | 57 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-329 | H-126 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.st_mean30.desc` | その選手の直近30走のスタートタイミングの平均（小さいほど早い） | 32 | 画面に直に | 集計 | 統計の「?」へ | 期:132 |
| race-329 | H-127 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.exh_time.desc` | 展示航走のうち、直線を走ったタイム。小さいほど速い | 25 | 画面に直に | 読み方+その他 | 画面に短く残す |  |
| race-329 | H-128 | レース/AI | `src/components/race/TrifectaReferenceCard.jsx:34?` | `aiPredictionTab.analogy.facts.items.series_score.desc` | この節の前日までのレースの着順を、1着10点・2着8点・3着6点・4着4… | 93 | 画面に直に | 集計+その他 | 統計の「?」へ | 期:129 |
| race-465 | H-129 | レース/AI | `src/components/race/WakuRecentRunsSixBoats.jsx:146?` | `aiPredictionTab.analogy.facts.radar.hint` | 艇を押すと、その艇の線が太くなる。2艇まで太くして比べられる（3艇目を押… | 83 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| race-439 | H-130 | レース/AI | `src/components/race/analogy/FactRadar.jsx:328?` | `aiPredictionTab.analogy.facts.radar.axisHint` | 項目の名前（▼）を押すと、その項目の6艇の今日の順位と、その順位のときの… | 50 | 画面に直に | 読み方 | 統計の「?」へ |  | public-ok: ファイル名 FactRadar の綴りが CTR に当たる誤検出
| ~race-441 | H-131 | レース/AI | `src/components/race/analogy/FactRadar.jsx:202?` | `aiPredictionTab.analogy.facts.radar.tableNote` | 6艇それぞれ、今日の順位のときの＿と、その艇の全レースの＿ | 43 | 画面に直に | その他 | 消すか「?」へ（要判断） |  | public-ok: ファイル名 FactRadar の綴りが CTR に当たる誤検出
| ~race-443 | H-132 | レース/AI | `src/components/race/analogy/ConditionFactsTab.jsx:341?` | `aiPredictionTab.analogy.facts.firstDayNote` | 初日は前日までの着順点が無いので、今節の平均着順点は出していない | 32 | 画面に直に | 集計 | 統計の「?」へ | 期:122 |
| race-449 | H-133 | レース/AI | `src/components/race/analogy/AiOutlook.jsx:120?` | `aiPredictionTab.analogy.outlook.boat1Note` | 1号艇は、枠の有利さと選手の格がまざる分（約＿%）を枠に入れているので、… | 55 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-448 | H-134 | レース/AI | `src/components/race/analogy/AiOutlook.jsx:66?` | `aiPredictionTab.analogy.outlook.windNote` | （追い風・向かい風は区別していない） | 18 | 画面に直に | 用語 | 画面に短く残す |  |
| race-461 | H-135 | レース/AI | `src/components/race/analogy/SimilarRacesParts.jsx:85?` | `aiPredictionTab.analogy.similar.otherHint` | 上の棒かソナーの図の扇を押すと、その艇が勝ったとき、ほかの艇はどうだった… | 40 | 画面に直に | 読み方 | 統計の「?」へ |  |
| race-465 | H-136 | レース/AI | `src/components/race/analogy/FinishSankey.jsx:97?` | `aiPredictionTab.analogy.flow.firstNote` | ＿号艇が勝った＿件だけで、1着→2着→3着をつないで描いている | 39 | 画面に直に | 集計 | 統計の「?」へ |  |
| race-005 race-274 race-319 … | H-137 | レース/AI | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `aiPredictionTab.analogy.flow.note` | 2着→3着の帯は、1着の艇を問わずに出している。1着の四角を押すと、その… | 60 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| ~race-491 | H-138 | レース/AI | `src/components/race/analogy/AttackTable.jsx:328?` | `aiPredictionTab.analogy.scenario.attackGuide` | STEP2でスリットの形を選ぶと、その形のときに攻める艇が勝ちきったか、… | 47 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~race-490 | H-139 | レース/AI | `src/components/race/analogy/AttackTable.jsx:116?` | `aiPredictionTab.analogy.scenario.attackerNote` | この形のとき、外の艇で一番1着が多い艇（必ず攻めるという意味ではない） | 35 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-490 | H-140 | レース/AI | `src/components/race/analogy/AttackTable.jsx:200?` | `aiPredictionTab.analogy.scenario.b1ExhNote` | 1号艇は展示タイムが速く出やすい（同じ選手でも1号艇のときに約0.02秒… | 82 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-144 race-276 race-277 … | H-141 | レース/AI | `src/components/HomeAiIntro.jsx:53?` | `aiPredictionTab.analogy.scenario.atk.lead` | 内の艇より0.05秒以上前に出た | 16 | 画面に直に | その他 | 画面に短く残す |  |
| race-064 race-245 race-491 … | H-142 | レース/AI | `src/components/analysis/ExhibitionTimeTrendChart.jsx:164?` | `aiPredictionTab.analogy.scenario.atk.legend` | 小さい数字＝その区分の件数、┊＝＿の率。少＝50件未満（ぶれやすい） | 41 | 画面に直に | 用語+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| hint-039 | H-143 | レース/AI | `src/components/race/analogy/SlitHint.jsx:199?` | `aiPredictionTab.analogy.scenario.hintCondsNote` | 割合は、過去の枠なりのレースでスリットがその形になった割合。当てはまって… | 57 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| race-005 race-274 race-319 … | H-144 | レース/AI | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `aiPredictionTab.analogy.feedback.note` | 匿名で送られ、公開されません。読むのは運営だけです | 25 | 画面に直に | 状態+その他 | 変えない（状態の文） |  |
| race-005 race-274 race-319 … | H-145 | レース/AI | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `aiPredictionTab.pastRate.tenkai.note` | 結果に、そのとき2着に来た艇の内訳（スジ）も出ます。 | 26 | 画面に直に | その他 | 画面に短く残す |  |
| hint-040 | H-146 | レース/AI | `src/components/race/pastRate/SlitInput.jsx:137?` | `aiPredictionTab.pastRate.slit.kadoNote` | カド一撃は約1/4艇身（0.03秒）／約1/3艇身（0.05秒） | 32 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-041 | H-147 | レース/AI | `src/components/race/pastRate/SlitInput.jsx:179?` | `aiPredictionTab.pastRate.slit.boatLengthNote` | 1艇身は約0.13秒（公式の艇の全長289.5cm÷時速約80km）。ス… | 73 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-042 | H-148 | レース/AI | `src/components/race/pastRate/SlitInput.jsx:66?` | `aiPredictionTab.pastRate.slit.customNote` | コースのボタンをタップするたびに「指定なし→出る→凹む」。出る・凹むは6… | 49 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| race-005 race-274 race-319 … | H-149 | レース/AI | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `aiPredictionTab.pastRate.note` | 比べた相手: ＿（全国、＿） | 31 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~race-304 | H-150 | レース/AI | `src/components/race/OutcomePatternPreviewTable.jsx:65` | `outcomePreview.denominatorNote` | 出現率は、＿号艇が1着だった＿レース中の割合です。分析ツールの出目分布は… | 90 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| race-465 | H-151 | レース/AI | `src/components/race/WakuRecentRunsSixBoats.jsx:146?` | `modelDesc.hint` | 各モデルは1マーク展開予測の異なるパターンに対応しています。モデルを切り… | 66 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-288 | H-152 | レース/AI | `src/components/race/TurnPatternList.jsx:123` | `turnPatternList.caption` | 1着になりそうな艇の候補です（最大3艇・確率順） | 24 | 画面に直に | その他 | 画面に短く残す |  |
| hint-043 | H-153 | レース/AI | `src/utils/aiCopyText.js:151` | `aiCopy.turnPredictionCandidateNote` | 2着有力・3着有力は、その決まり手のときに2着・3着に入る確率が最も高い… | 61 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-044 | H-154 | レース/AI | `src/components/race/AiCopyButton.jsx:78` | `aiCopy.inlinePromptCaption` | 質問「＿」付きでコピーします（上のバナーで切り替え） | 34 | 画面に直に | 状態 | 変えない（状態の文） |  |
| race-457 race-459 race-460 | H-155 | レース/類似レース | `src/components/race/analogy/SimilarRacesTab.jsx:64` | `termHints.sonarRateBar` | 棒は集めた過去レースの中の割合、点線は比べる相手の割合です。件数が少ない… | 63 | 「?」の中 | 読み方+統計の注意 | 統計のまま |  |
| hint-045 | H-156 | レース/会場傾向 | `src/components/race/VenueTendencyPanel.jsx:60` | `termHints.venueTendency` | この会場での枠番（コース）ごとの決まり手・勝率などの過去の傾向をまとめた… | 40 | 「?」の中 | 用語 | 用語のまま |  |
| ~race-538 | H-157 | レース/会場傾向 | `src/components/race/VenueTendencyPanelTable.jsx:184` | `termHints.venueTendencyTechnique` | この枠番が過去に勝った際の決まり手（逃げ・差し・まくり等）の傾向です | 34 | 「?」の中 | 用語 | 用語のまま |  |
| race-538 | H-158 | レース/会場傾向 | `src/components/race/VenueTendencyPanelTable.jsx:195` | `termHints.venueTendencyTopStart` | この枠番から最も早くスタートを切った（トップスタート）割合です | 31 | 「?」の中 | 用語 | 用語のまま |  |
| race-539 | H-159 | レース/会場傾向 | `src/components/race/VenueTendencyPanelTable.jsx:205` | `termHints.venueTendencyLosing` | この枠番が負けた際、相手のどの決まり手にやられることが多いかの傾向です | 35 | 「?」の中 | 用語 | 用語のまま |  |
| race-540 | H-160 | レース/会場傾向 | `src/components/race/VenueTendencyPanelTable.jsx:215` | `termHints.venueTendencyExhibitionTop` | 展示タイムが最も速かった艇が、そのまま1着になった割合です | 29 | 「?」の中 | 用語 | 用語のまま |  |
| hint-046 | H-161 | レース/会場傾向 | `src/components/race/VenueTendencyPanel.jsx:65` | `venueTendency.note` | 選手個人の実績ではなく、この会場・この枠番の過去傾向です | 28 | 画面に直に | その他 | 画面に短く残す |  |
| race-329 | H-162 | レース/オッズ | `src/components/race/TrifectaReferenceCard.jsx:34` | `trifectaReference.desc` | 期待値がプラスの1点を参考として表示します。結果を保証するものではありま… | 38 | 画面に直に | 統計の注意 | 統計の「?」へ |  |
| hint-047 | H-163 | レース/オッズ | `src/components/race/RaceOddsListTab.jsx:115` | `oddsList.disclaimer` | 掲載しているオッズはスクレイピングによる取得値（参考値）です。実際の投票… | 76 | 画面に直に | 統計の注意+その他 | 統計の「?」へ |  |
| race-245 | H-164 | レース/オッズ | `src/components/race/odds-list/OddsBody.jsx:98` | `oddsList.legend` | 色が濃いほど人気（オッズが低い）です | 18 | 画面に直に | 読み方 | 画面に短く残す |  |
| ~race-251 | H-165 | レース/オッズ | `src/components/race/odds-list/LiveStatus.jsx:51` | `oddsList.snapshotLagNote` | 取得した時点の公式表示です。公式のオッズ更新は数分遅れることがあり、締切… | 60 | 画面に直に | 用語+統計の注意+その他 | 統計の「?」へ・意味は用語へ | 期-2:72 |
| race-251 | H-166 | レース/オッズ | `src/components/race/odds-list/LiveStatus.jsx:43` | `oddsList.finalPendingNote` | 締切時オッズ（公式）は＿頃までに表示されます（ページを開き直すと切り替わ… | 47 | 画面に直に | 状態 | 変えない（状態の文） |  |
| race-251 | H-167 | レース/オッズ | `src/components/race/odds-list/LiveStatus.jsx:44` | `oddsList.finalUnavailableNote` | このレースは締切時オッズ（公式）を取得できませんでした | 27 | 画面に直に | 状態 | 変えない（状態の文） |  |
| race-247 | H-168 | レース/オッズ | `src/components/race/odds-list/TrendPanel.jsx:120` | `oddsList.finalTrendNote` | ○分前の値は、その時点に取得した公式表示です（公式の更新は数分遅れます） | 36 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ | 期-2:71 |
| race-249 | H-169 | レース/オッズ | `src/components/race/odds-list/LiveStatus.jsx:120` | `oddsList.liveAfterDeadlineNote` | 締切前に取得した値です。「更新」で締切後の公式オッズを取得します | 32 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-249 | H-170 | レース/オッズ | `src/components/race/odds-list/LiveStatus.jsx:119` | `oddsList.liveAfterDeadlinePendingNote` | 締切後に取得しましたが、公式はまだ締切時オッズになっていません。少し待っ… | 49 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-247 | H-171 | レース/オッズ | `src/components/race/odds-list/TrendPanel.jsx:114` | `oddsList.rangeTrendNote` | 線は下限の推移です（値は下限-上限） | 18 | 画面に直に | 読み方 | 画面に短く残す |  |
| ~race-246 | H-172 | レース/オッズ | `src/components/race/odds-list/OddsBody.jsx:22` | `oddsList.refreshingNote` | 薄い表示は、最新を取得中のあいだの前回の値です | 23 | 画面に直に | 用語+状態 | 画面に短く残す |  |
| race-261 | H-173 | レース/結果 | `src/components/race/RaceResultPayoutSection.jsx:50` | `result.popularityFromFinalOddsNote` | ※ 単勝・複勝の人気は締切時オッズ（公式）から算出（複勝は上限の低い順、… | 59 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| ~race-254 | H-174 | レース/結果 | `src/components/race/RaceResult.jsx:233` | `result.courseNoData` | ※このレースの進入コースは、当サイトではまだ取得できていません | 31 | 画面に直に | 用語+状態 | 用語の「?」へ |  |
| ~race-254 | H-175 | レース/結果 | `src/components/race/RaceResult.jsx:237` | `result.missingRanksNote` | ※このレースは4着以下の着順データが未取得のため、一部の着順を表示してい… | 39 | 画面に直に | 状態 | 変えない（状態の文） |  |
| ~race-306 | H-176 | レース/結果 | `src/components/race/RaceAiPredictionTab.jsx:340` | `result.volatilityCaveat` | ※1回のレース結果だけでは予測の正誤は判断できません。 | 27 | 画面に直に | その他 | 画面に短く残す |  |
| race-261 | H-177 | レース/結果 | `src/components/race/RaceResultPayoutSection.jsx:56` | `result.payoutNoAmountNote` | 「—」は、公式の払戻に金額の記載がない組番です | 23 | 画面に直に | 用語 | 画面に短く残す |  |
| ~race-254 | H-178 | レース/結果 | `src/components/race/RaceResult.jsx:228` | `result.stLegend` | 右の数字はスタートタイミング（ST）。スタートの並びは上の絵で見る。F … | 42 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| race-265 race-288 race-307 | H-179 | レース/結果 | `src/components/analysis/WeatherInEscapeCards.jsx:89?` | `result.startFormation.caption` | スリット（スタートライン）を通ったときの並び。上が1コース、線に近いほど… | 42 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| hint-048 | H-180 | レース/攻防 | `src/components/race/AttackDefenseTableLogic.js:44` | `attackDefense.exampleDefenseDesc` | → 1号艇として＿回出走し、うち＿回は他の選手に「＿」で1着を取られた | 65 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-049 | H-181 | レース/攻防 | `src/components/race/AttackDefenseTableLogic.js:68` | `attackDefense.exampleAttackDesc` | → ＿号艇として＿回出走し、うち＿回は「＿」で1着を取った | 60 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-050 | H-182 | レース/攻防 | `src/components/race/AttackDefenseTable.jsx:233` | `attackDefense.legendWinsDesc` | : その枠番での1着回数 / 出走回数 | 19 | 画面に直に | その他 | 画面に短く残す |  |
| hint-051 | H-183 | レース/攻防 | `src/components/race/AttackDefenseTable.jsx:237` | `attackDefense.legendRedDesc` | : 1号艇が受けた攻撃（差され等）の回数 | 20 | 画面に直に | その他 | 画面に短く残す |  |
| hint-052 | H-184 | レース/攻防 | `src/components/race/AttackDefenseTable.jsx:241` | `attackDefense.legendBlueDesc` | : 2-6号艇が仕掛けた攻撃（差し等）の回数 | 22 | 画面に直に | その他 | 画面に短く残す |  |
| hint-053 | H-185 | レース/攻防 | `src/components/race/AttackDefenseTable.jsx:245` | `attackDefense.legendGreenDesc` | : 1号艇の逃げ成功回数 | 12 | 画面に直に | その他 | 画面に短く残す |  |
