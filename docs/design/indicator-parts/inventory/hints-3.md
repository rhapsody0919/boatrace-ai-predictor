<!-- inventory: what=「?」と画面の注釈の説明文; key=指標の棚卸しの行ID（無ければ hint-）; as-of=2026-11-30 -->
# 説明の文の棚卸し（表の後半 H-186〜H-355）

前の棚卸し・拾い方・列の意味・要約・抜けている用語は `hints-1.md`、前半は `hints-2.md`。時点 origin/master feb2b3e18。**件数・種類・案・行ID は機械で当てた想定で、行ごとに人が確かめていない（未検証）**。「~」は近い行で当てた行ID。

| 行ID | 連番 | 画面 | 部品:行 | 訳のキー | 今の文（短く） | 字数 | 置き場 | 種類 | 案 | 期間表の行 |
|---|---|---|---|---|---|---|---|---|---|---|
| hint-054 | H-186 | レース/逃げ | `src/components/analysis/WeatherInEscapeCards.jsx:130` | `weatherInEscape.toneNote` | 差の赤・緑は、97.5%の幅が0をまたがない区分だけに付けています（＿）… | 44 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| hint-055 | H-187 | レース/逃げ | `src/components/analysis/WeatherInEscapeChart.jsx:291` | `weatherInEscape.lead` | 風の向きと強さで、1コースの1着率（イン逃げ率）がどう変わるか。同じ会場… | 47 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-056 | H-188 | レース/逃げ | `src/components/analysis/WeatherInEscapeCards.jsx:89` | `weatherInEscape.diagram.caption` | 追い風＝2マークから1マークへ吹く風。向かい風はその逆。スタンドから見て… | 42 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| ~tool-29 | H-189 | レース/逃げ | `src/components/analysis/WeatherInEscapeCards.jsx:141` | `weatherInEscape.pooledNote` | 縦線は全体の平均（＿%）。各区分の値は、全体の平均に会場内の差（同じ会場… | 148 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| tool-29 | H-190 | レース/逃げ | `src/components/analysis/WeatherInEscapeCards.jsx:194` | `weatherInEscape.techniqueLead` | 向かい風が強いとまくり、追い風が強いと差しが増えます | 26 | 画面に直に | 用語 | 用語の「?」へ |  |
| tool-29 | H-191 | レース/逃げ | `src/components/analysis/WeatherInEscapeCards.jsx:213` | `weatherInEscape.techniqueNote` | 決まり手の構成は記録のための集計で、イン逃げ率のような判定（区間・会場ご… | 52 | 画面に直に | 集計 | 統計の「?」へ |  |
| tool-28 | H-192 | レース/逃げ | `src/components/analysis/WeatherInEscapeChart.jsx:135` | `weatherInEscape.rankingLead` | 下がり方の大きい順。1,000件以上の会場だけ | 23 | 画面に直に | 集計+その他 | 画面に短く残す |  |
| race-536 | H-193 | レース | `src/components/race/raceIndicators.jsx:252` | `termHints.courseRate` | その枠番（艇番）での直近1年の勝率（1着率）です | 24 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:106 |
| race-148 race-534 race-535 | H-194 | レース | `src/components/race/raceIndicators.jsx:186` | `termHints.exhibitionCourse` | スタート展示で実際に入ったコースです（公式の直前情報の値そのまま）。枠番… | 92 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 |  |
| race-520 | H-195 | レース | `src/components/race/raceIndicators.jsx:285` | `termHints.expectedCourseWinRate` | その選手が想定コース（枠なり）に直近3期で進入したときの1着率です。枠別… | 116 | 「?」の中 | 用語+集計+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 | 期-2:110 |
| hint-057 | H-196 | レース | `src/components/race/PredictionPanelShare.jsx:58` | `panel.venueGuideDesc` | 会場の特徴と狙い目を詳しく解説 | 15 | 画面に直に | その他 | 画面に短く残す |  |
| hint-058 | H-197 | レース | `src/components/race/assist/AssistViewSwitch.jsx:77` | `raceDetailPage.assistSwitch.note` | 迷わず読める順に、データとセオリーを並べました | 23 | 開閉の中 | その他 | 画面に短く残す |  |
| hint-059 | H-198 | 選手 | `src/components/racer/RacerOfficialStats.jsx:313` | `termHints.racerPeriodSection` | ボートレース公式の期別成績です。期別成績は半年ごとの期が終わってから公開… | 151 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 |  |
| racer-41 | H-199 | 選手 | `src/components/racer/RacerMotorStatusCard.jsx:39` | `termHints.motorPowerIndex` | 機力指数は「このモーターに乗った過去のレースで実際に2着以内だったか」−… | 155 | 「?」の中 | 用語+集計+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| racer-41 | H-200 | 選手 | `src/components/racer/RacerMotorStatusCard.jsx:52` | `termHints.racerMotorMeetChart` | 縦はそのレースの6艇の展示タイムの平均との差（上ほど速い）。「部品」「ペ… | 68 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 |  |
| racer-66 | H-201 | 選手 | `src/components/racer/RacerPerformanceTrends.jsx:74` | `termHints.racerExhibitionTrend` | 1走ごとの展示タイムです。上ほど速い。会場によって出方が違うので、会場を… | 81 | 「?」の中 | 集計+読み方+統計の注意 | 統計のまま | 期-2:123 |
| racer-67 | H-202 | 選手 | `src/components/racer/RacerPerformanceTrends.jsx:147` | `termHints.racerStTrend` | 1走ごとの本番ST（0がスタートライン）です。上ほど速い。フライングの走… | 83 | 「?」の中 | 集計+読み方 | 統計のまま | 期-2:125 |
| racer-03 | H-203 | 選手 | `src/components/racer/RacerFrontTaking.jsx:29` | `racerFrontTaking.lead` | 進入コースが記録された2〜6号艇の＿走のうち、枠番より内のコースに入った… | 74 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-060 | H-204 | 選手 | `src/components/racer/RacerBoatReturns.jsx:103` | （直書き） | 線の上下の大半は偶然によるもので、調子や次の結果を示すものではありません… | 118 | 画面に直に | 読み方+統計の注意+その他 | 統計の「?」へ |  |
| hint-061 | H-205 | 選手 | `src/components/racer/RacerConditionStats.jsx:110` | （直書き） | 走。天候・風速・波高はレース直前の発表値。矢印は全体との差（pt）です。… | 133 | 画面に直に | 集計+統計の注意+その他 | 統計の「?」へ |  |
| hint-062 | H-206 | 選手 | `src/components/racer/RacerMeetStanding.jsx:118` | （直書き） | 人の得点率を高い順に並べた棒。 | 15 | 画面に直に | 読み方 | 画面に短く残す |  |
| hint-063 | H-207 | 選手 | `src/components/racer/RacerMeetStanding.jsx:218` | （直書き） | 得点率は予選の得点（1着10点・2着8点・3着6点・4着4点・5着2点・… | 96 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| racer-41 | H-208 | 選手 | `src/components/racer/RacerMotorStatusCard.jsx:61` | （直書き） | 前節はこのモーターでの出走数が少なく、推移は表示できません。 | 30 | 画面に直に | 用語+集計 | 画面に短く残す |  |
| racer-41 | H-209 | 選手 | `src/components/racer/RacerMotorStatusCard.jsx:62` | （直書き） | 今節はまだこのモーターでの出走数が少なく、推移は表示できません。 | 32 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| racer-40 | H-210 | 選手 | `src/components/racer/RacerMotorStatusCard.jsx:87` | （直書き） | この出走のあと会場のモーターが入れ替わったため、このモーターは現在の同じ… | 68 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-064 | H-211 | 選手 | `src/components/racer/RacerNigashiCourses.jsx:33` | （直書き） | で1コースの艇が逃げています。 | 15 | 画面に直に | その他 | 画面に短く残す |  |
| hint-065 | H-212 | 選手 | `src/components/racer/RacerNigashiCourses.jsx:46` | （直書き） | コースに入った走のうち、1コースの艇に逃げで1着を取られた走の割合。 | 34 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-066 | H-213 | 選手 | `src/components/racer/RacerNigashiCourses.jsx:61` | （直書き） | ※この走数では、率は偶然で大きく動きます。コースごとの違いを選手の特徴と… | 43 | 画面に直に | 用語+集計+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| ~racer-25 | H-214 | 選手 | `src/components/racer/RacerOfficialStats.jsx:213` | （直書き） | 実際に何コースに入ったかで分けた公式の成績です（何号艇で出たかで分けた成… | 50 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~racer-25 | H-215 | 選手 | `src/components/racer/RacerOfficialStats.jsx:214` | （直書き） | 進入が10走未満のコースは率を出さず、10〜29走は「参考」と付けていま… | 38 | 画面に直に | 集計+統計の注意 | 統計の「?」へ |  |
| ~racer-25 | H-216 | 選手 | `src/components/racer/RacerOfficialStats.jsx:218` | （直書き） | 進入が少ないコースは、その選手が主に入るコースが別にあるためです。 | 33 | 画面に直に | 用語+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| ~racer-25 | H-217 | 選手 | `src/components/racer/RacerOfficialStats.jsx:222` | （直書き） | 公式サイトの選手のコース別成績のページとは集計の期間が違うため、値が合わ… | 71 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| ~racer-25 | H-218 | 選手 | `src/components/racer/RacerOfficialStats.jsx:262` | （直書き） | 全選手の同じコースの1着率（直近3期）と比べています。▲緑・▼赤は、走数… | 64 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| ~racer-25 | H-219 | 選手 | `src/components/racer/RacerOfficialStats.jsx:269` | （直書き） | 期の着の回数を足して出しています（率は小数1桁で切り捨て。切り捨ての向き… | 44 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~racer-25 | H-220 | 選手 | `src/components/racer/RacerOfficialStats.jsx:270` | （直書き） | 欠場を除いた走の数で重み付けした近似です。 | 21 | 画面に直に | 集計 | 画面に短く残す |  |
| hint-067 | H-221 | 選手 | `src/components/racer/RacerOfficialStats.jsx:321` | （直書き） | より後の走は、その期が終わって公式の期別成績が公開されると載ります。 | 34 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| hint-068 | H-222 | 選手 | `src/components/racer/RacerOfficialStatsChart.jsx:180` | （直書き） | 期ごとの勝率（公式）。右端の値は最新の期で、上の「選手調子（全国勝率）」… | 87 | 画面に直に | 集計+読み方+その他 | 統計の「?」へ |  |
| racer-52 | H-223 | 選手 | `src/components/racer/RacerPerformanceBreakdown.jsx:78` | （直書き） | ※何号艇で出たかで分けた成績です。実際に入ったコースで分けた成績は、公式… | 69 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| hint-069 | H-224 | 選手 | `src/components/racer/RacerPerformanceFilters.jsx:139` | （直書き） | 進入が分かった走だけ）。前付けがあると枠番と違います。 | 27 | 画面に直に | その他 | 画面に短く残す |  |
| hint-070 | H-225 | 選手 | `src/components/racer/RacerPerformanceStats.jsx:214` | （直書き） | 全会場の会場別・枠番別の表はグレード・レース種別では絞れないため、選んで… | 46 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~racer-18 | H-226 | 選手 | `src/components/racer/RacerProfileCard.jsx:37` | （直書き） | のプロフィール情報がありません。番号の打ち間違い、引退した選手、またはま… | 61 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| ~venue-05 | H-227 | 会場 | `src/components/venue/VenueCourseTable.jsx:70` | `termHints.venueCourseBar` | 灰の棒はこの会場の1着率、｜は全国の同じコースです。緑は全国より高い、赤… | 114 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 |  |
| venue-03 | H-228 | 会場 | `src/components/venue/VenueCharacteristicsCard.jsx:130` | `venueCharacteristics.note` | 1着の割合を、実際に入った進入コース別（枠番ではない）に出しています。決… | 53 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| venue-06 venue-08 | H-229 | 会場 | `src/components/venue/VenueCharacteristicsCard.jsx:71` | `venueCharacteristics.megumareNote` | 恵まれは＿レース中＿回（全国は＿レース中＿回）。回数が少ないので割合で会… | 92 | 画面に直に | 集計+統計の注意 | 統計の「?」へ |  |
| race-274 venue-15 | H-230 | 会場 | `src/components/race/VenueDaySummaryCardParts.jsx:208` | `venueDaySummary.note` | ＿に＿で確定した＿レースの集計です | 36 | 画面に直に | 集計 | 統計の「?」へ |  |
| hint-071 | H-231 | 会場 | `src/components/venue/VenueCharacteristicsDetails.jsx:49` | `venueCharacteristics.details.windowNote` | 上の表は直近1年を実際に入った進入コース別に、ここは過去90日を艇番別に… | 82 | 開閉の中 | 集計 | 統計の「?」へ | 期-2:131 |
| ~venue-11 | H-232 | 会場 | `src/components/venue/VenueCharacteristicsDetailsPlaceRates.j…` | `venueCharacteristics.details.placeRatesNote` | 2連率は2着以内、3連率は3着以内に入った割合（＿レース） | 37 | 開閉の中 | その他 | 消すか「?」へ（要判断） |  |
| venue-13 | H-233 | 会場 | `src/components/venue/VenueCharacteristicsDetailsTechniques.j…` | `venueCharacteristics.details.techniqueNote` | 艇番ごとの、1着になったレースの決まり手の内訳。（）は回数 | 29 | 開閉の中 | その他 | 画面に短く残す |  |
| venue-13 | H-234 | 会場 | `src/components/venue/VenueCharacteristicsDetailsTechniques.j…` | `venueCharacteristics.details.smallSampleNote` | 1着の回数が少ない艇番は、割合がぶれやすい点に注意してください。 | 32 | 開閉の中 | 用語+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| ~venue-26 | H-235 | 節 | `src/components/meet/MeetRankingTable.jsx:143` | `meetPage.shobugakeNote` | 勝負駆け: ボーダーの前後で、今日の着順しだいで準優の当落が入れ替わる選… | 37 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-072 | H-236 | 節 | `src/pages/MeetPage.jsx:423` | `meetPage.jointNote` | この節は SG と G2 の2つの開催を同時に行っています。公式の得点率… | 58 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| tool-09 | H-237 | 分析 | `src/components/analysis/LosingTechniqueChart.jsx:210` | `termHints.losingReading` | 「1号艇は負ける時、差される割合が高い」等の傾向が読み取れます。 | 32 | 「?」の中 | （分けられず） | 統計のまま |  |
| ~tool-91 | H-238 | 分析 | `src/components/analysis/ExhibitionTimeTopChart.jsx:250` | `termHints.exTopReading` | 最速率が高くても1着率が低い枠番は、「展示は速いが本番で勝ちきれない」傾… | 49 | 「?」の中 | （分けられず） | 統計のまま |  |
| ~tool-87 | H-239 | 分析 | `src/components/analysis/TopStartChart.jsx:203` | `termHints.topStartReading` | トップスタート率が高くても1着率が低い枠番は、「先に出るだけで勝ちきれな… | 52 | 「?」の中 | （分けられず） | 統計のまま |  |
| tool-119 acc-09 | H-240 | 分析 | `src/components/analysis/InCautionAccuracyChart.jsx:145` | `termHints.inCautionMargin` | 各段の割合のぶれ幅（偶然でこのくらいは動く幅）: ＿。ぶれ幅は1レースず… | 93 | 「?」の中 | 用語+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-001 race-004 race-008 … | H-241 | 分析 | `src/components/analysis/VenueGradeMatrix.jsx:56` | `termHints.winRate` | 選手の全国での勝率を示す級別成績です。数値が高いほど実力上位とされます | 35 | 「?」の中 | 用語 | 用語のまま |  |
| race-509 list-52 | H-242 | 分析 | `src/components/analysis/analysisTabGroups.js:5` | `termHints.motor` | そのモーターを使った際に1着または2着になった割合。数値が高いほど「調子… | 49 | 「?」の中 | 用語 | 用語のまま |  |
| tool-34 tool-35 | H-243 | 分析 | `src/components/analysis/MotorConditionListRow.jsx:50` | `termHints.motorOfficialRate2Gap` | 棒の下の数字は、他の艇の公式2連率の平均との差（ポイント）と、比べた艇の… | 137 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| hint-073 | H-244 | 分析 | `src/components/analysis/MotorGenerationTrend.jsx:44` | `termHints.motorGenTrendRate` | ＿走たまる前は偶然の幅が大きいので描きません。乗った選手の実力は差し引い… | 73 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 | 期-2:121 |
| hint-074 | H-245 | 分析 | `src/components/analysis/MotorGenerationTrend.jsx:44` | `termHints.motorGenTrendExhibitionDiff` | そのレースの6艇の平均との展示タイムの差の平均です。上ほど速く、−0.0… | 123 | 「?」の中 | 用語+読み方 | 分ける: 意味→用語、残り→統計 | 期:61 期-2:120 |
| race-113 race-114 race-115 … | H-246 | 分析 | `src/components/analysis/analysisTabGroups.js:7` | `termHints.st` | スタートのタイミングのばらつきの小ささ。数値が小さいほど毎回安定したスタ… | 45 | 「?」の中 | 用語 | 用語のまま |  |
| race-147 race-166 race-167 … | H-247 | 分析 | `src/components/analysis/MotorTrendChart.jsx:20` | `termHints.exhibition` | 直前の展示航走のタイムです。数値が小さいほど機力が良いとされます。金の枠… | 94 | 「?」の中 | 用語+読み方+統計の注意 | 分ける: 意味→用語、残り→統計 |  |
| race-521 race-555 tool-80 | H-248 | 分析 | `src/components/analysis/RacerTechniqueProfileChart.jsx:290` | `termHints.technique` | その選手が得意な勝ちパターン（逃げ・差し・まくり等）。展開予測を読む手が… | 43 | 「?」の中 | 用語 | 用語のまま |  |
| hint-075 | H-249 | 分析 | `src/components/analysis/WinningTechniqueChart.jsx:326` | `analysis.wt.note` | 💡 出現割合はその枠番の1着レース内での構成比です。 | 26 | 画面に直に | その他 | 画面に短く残す |  |
| ~tool-05 | H-250 | 分析 | `src/components/analysis/WinningTechniqueChart.jsx:195` | `analysis.wt.rateNote` | 2〜6号艇は1着の件数が少なく、会場の順位は期間によって変わりうる | 33 | 画面に直に | 集計+統計の注意 | 統計の「?」へ | 期:176 |
| hint-076 | H-251 | 分析 | `src/components/analysis/WinningTechniqueChart.jsx:321` | `analysis.wt.smallNote` | 1着が30回未満の枠は、割合でなく回数を棒に書いています | 28 | 画面に直に | 用語+読み方 | 画面に短く残す |  |
| hint-077 | H-252 | 分析 | `src/components/analysis/OutcomeDistributionTable.jsx:129` | `analysis.outcome.noteDenominator` | 💡 出現率は、この会場の全＿レース中、その組み合わせが出た割合です。配当… | 65 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ |  |
| race-005 race-274 race-319 … | H-253 | 分析 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `analysis.outcome.note` | 💡 出現率は、この会場の全レース（上の件数）の中で、その組み合わせが出た… | 64 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-078 | H-254 | 分析 | `src/components/analysis/NigeOutcomeChart.jsx:129` | `analysis.nige.note` | 💡 出現率は、この会場の逃げ成功の全レース（上の件数）の中で、その組み合… | 71 | 画面に直に | 用語+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| ~tool-91 | H-255 | 分析 | `src/components/analysis/ExhibitionTimeTopChart.jsx:248` | `analysis.exTop.noteDef` | 💡 展示タイム最速は、そのレースで最も速い展示タイム（周回展示の2周目の… | 64 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| ~tool-87 | H-256 | 分析 | `src/components/analysis/TopStartChart.jsx:201` | `analysis.topStart.noteDef` | 💡 トップスタートは、そのレースで最速のスタートタイミング（フライング除… | 51 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-205 | H-257 | 分析 | `src/components/analysis/MotorConditionList.jsx:70` | `analysis.motor.venueRankSourceNote` | 会場内順位は、＿ 公式サイトのモーター成績（取得日 ＿）の2連率で数えた… | 104 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ | 期:216 |
| race-205 | H-258 | 分析 | `src/components/analysis/MotorConditionList.jsx:86` | `analysis.motor.motorRiderMixNote` | モーターの2連率には、乗った選手の実力も混ざります。 | 26 | 画面に直に | 用語 | 用語の「?」へ |  |
| ~race-205 | H-259 | 分析 | `src/components/analysis/MotorConditionList.jsx:104` | `analysis.motor.officialSourceNote` | ※ 「前検」と「公式2連率（節時点）」は BOAT RACE オフィシャ… | 123 | 画面に直に | 用語+状態 | 用語の「?」へ | 期:202 |
| ~race-205 | H-260 | 分析 | `src/components/analysis/MotorConditionList.jsx:102` | `analysis.motor.officialModeSourceNote` | ※ 過去のレースでは、「2連率」「3連率」「前検」は出走表時点の BOA… | 112 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ | 期:199 |
| ~race-219 | H-261 | 分析 | `src/components/analysis/MotorConditionList.jsx:124` | `analysis.motor.venueColsPastNote` | ＿は、そのレース日以前で最新の各会場公式サイトの値です。 | 40 | 画面に直に | 用語 | 用語の「?」へ |  |
| ~race-219 | H-262 | 分析 | `src/components/analysis/MotorConditionList.jsx:125` | `analysis.motor.venueColsTodayNote` | ＿は各会場公式サイトの値で、節の終わりにしか更新されません（「2連率」「… | 65 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期:215 |
| race-233 tool-50 | H-263 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:37` | `analysis.motor.championshipHistoryNote` | 💡 現行モーターの使用開始日以降に「優勝戦」と判定されたレースで、このモ… | 118 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期:186 |
| ~race-219 | H-264 | 分析 | `src/components/analysis/MotorConditionList.jsx:118` | `analysis.motor.powerIndexSmallSampleNote` | オレンジ色の「機力指数」は＿走未満のため参考値です。 | 30 | 画面に直に | 読み方+統計の注意 | 統計の「?」へ |  |
| ~race-218 | H-265 | 分析 | `src/components/analysis/MotorConditionControls.jsx:51` | `analysis.motor.periodOfficialNote` | 💡 過去のレースのため、モーター成績は出走表時点の公式値で表示しています… | 47 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期:208 |
| ~race-218 | H-266 | 分析 | `src/components/analysis/MotorConditionControls.jsx:53` | `analysis.motor.racePreGenerationNote` | このレースのモーターは入れ替え前のもので、現在の同じ番号のモーターとは別… | 57 | 画面に直に | 用語 | 用語の「?」へ | 期:211 |
| ~race-218 | H-267 | 分析 | `src/components/analysis/MotorConditionControls.jsx:41` | `analysis.motor.periodClippedNote` | 💡 ＿のモーター入れ替えより前は別のモーターのため、期間は＿以降に限って… | 54 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ | 期:207 |
| hint-079 | H-268 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:320` | `analysis.motor.powerIndexNote` | 💡 機力指数は「このモーターに乗った過去のレースで実際に2着以内だったか… | 111 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-220 | H-269 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:170` | `analysis.motor.officialSnapshotNote` | 💡 「モーター鮮度」「会場内順位」「1着率」「優出数」「優勝数」は会場公… | 112 | 画面に直に | 用語+集計 | 統計の「?」へ・意味は用語へ |  |
| race-220 | H-270 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:175` | `analysis.motor.venueRankRoundingNote` | 会場内順位に添えた2連率は会場公式サイトの値で、小数2桁目を切り捨てるた… | 58 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-229 tool-46 | H-271 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:81` | `analysis.motor.trendStartNote` | 💡 公式の累計は入れ替え後の最初の節が終わってから付くため、このグラフは… | 74 | 画面に直に | その他 | 消すか「?」へ（要判断） | 期:213 |
| race-230 tool-47 | H-272 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:121` | `analysis.motor.exhibitionTrendNote` | 💡 同じモーターでも、整備や選手の使いこなしによって展示タイムが変化する… | 80 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| hint-080 | H-273 | 分析 | `（未特定）` | `analysis.motor.usageHistoryHeadingSinceChange` | 📜 使用履歴（入れ替え後） | 13 | 画面に直に | その他 | 画面に短く残す |  |
| race-231 race-234 tool-48 … | H-274 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:207` | `analysis.motor.usageHistoryNote` | 💡 直近90日（現行モーターの使用開始以降に限る）にこのモーターを使用し… | 168 | 画面に直に | 用語+集計+その他 | 統計の「?」へ・意味は用語へ | 期:66 期:214 |
| race-234 tool-49 | H-275 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:210` | `analysis.motor.usageHistoryChartNote` | グラフは左が古く右が新しい順です。 | 17 | 画面に直に | 読み方 | 画面に短く残す |  |
| race-234 tool-49 | H-276 | 分析 | `src/components/analysis/MotorConditionDrillSections.jsx:221` | `analysis.motor.partsHistoryHeading` | 🔧 部品交換・プロペラ交換履歴 | 15 | 画面に直に | その他 | 画面に短く残す |  |
| race-005 race-274 race-319 … | H-277 | 分析 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `analysis.motor.note` | 💡 表の行をクリックするとそのモーターの節ごとの推移が見られます。金枠の… | 62 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-081 | H-278 | 分析 | `（未特定）` | `analysis.motor.highlightNote` | 💡 金枠の値は、このレースで公式2連率が最も高いモーターです。 | 31 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-082 | H-279 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:310` | `analysis.motor.rowClickNote` | 💡 表の行をクリックするとそのモーターの節ごとの推移が見られます。 | 33 | 画面に直に | 用語 | 用語の「?」へ |  |
| hint-083 | H-280 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:313` | `analysis.motor.bestCellNote` | ベージュの地は、その列で一番の値です。 | 19 | 画面に直に | 用語 | 画面に短く残す |  |
| hint-084 | H-281 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:317` | `analysis.motor.focusedRowNote` | 線で囲んだ行は、他のタブで選んでいる艇です。 | 22 | 画面に直に | 用語+読み方 | 画面に短く残す |  |
| hint-085 | H-282 | 分析 | `src/components/analysis/MotorWakuStatsGrid.jsx:223` | `analysis.motor.wakuStatsWindowNote` | 💡 集計期間: ＿のモーター入れ替え以降（入れ替え前の同じ番号の別モータ… | 77 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ | 期:219 |
| hint-086 | H-283 | 分析 | `src/components/analysis/MotorWakuStatsGrid.jsx:243` | `analysis.motor.wakuStatsNote` | 💡 「コース」はこのモーターが実際に進入した番号です（進入コースデータが… | 148 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| race-228 | H-284 | 分析 | `src/components/analysis/MotorRacerWakuDrillDown.jsx:84` | `analysis.motor.racerWakuNote` | 💡 現行モーターの使用開始以降に、このモーターがこのコースで使われたレー… | 73 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ | 期:212 |
| race-202 race-229 race-233 … | H-285 | 分析 | `src/components/analysis/MotorConditionDrill.jsx:223` | `analysis.motor.drillAsOfRaceNote` | 💡 このレースの直前までの状況です（このレースと、それより後のレースは含… | 42 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| race-205 | H-286 | 分析 | `src/components/analysis/MotorConditionList.jsx:85` | `analysis.motor.barScaleNote` | 棒は6基の最大を全長にしています。 | 17 | 画面に直に | 読み方 | 画面に短く残す |  |
| hint-087 | H-287 | 分析 | `（未特定）` | `analysis.motor.tierNote` | ▲緑＝6艇でモーター2連率が高い2位まで、▼赤＝低い2位まで（同じ値は同… | 99 | 画面に直に | 用語+読み方+統計の注意+その他 | 統計の「?」へ・意味は用語へ |  |
| race-201 race-202 tool-32 … | H-288 | 分析 | `src/components/analysis/MotorConditionList.jsx:39` | `analysis.motor.freshOwnExplain` | 公式の2連率がまだ出ていないモーターです。このレースより前の、この場での… | 56 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| race-202 | H-289 | 分析 | `src/components/analysis/MotorConditionList.jsx:43` | `analysis.motor.freshOwnHint` | 「※」を押すと、その数字の出どころが出ます。 | 22 | 画面に直に | 読み方 | 画面に短く残す |  |
| ~race-205 | H-290 | 分析 | `src/components/analysis/MotorConditionList.jsx:101` | `analysis.motor.officialModeSourceNoteFresh` | ※ 過去のレースでは、「2連率」「3連率」「前検」は出走表時点の BOA… | 128 | 画面に直に | 用語 | 用語の「?」へ | 期:200 |
| race-216 | H-291 | 分析 | `src/components/analysis/MotorConditionList.jsx:21` | `analysis.motor.partsCountNote` | 交換N＝この節の初日からこのレースの展示までに記録された部品交換（プロペ… | 85 | 画面に直に | 用語+集計+読み方+統計の注意 | 統計の「?」へ・意味は用語へ | 期:204 |
| hint-088 | H-292 | 分析 | `（未特定）` | `analysis.motor.usageGradeNote` | 節のグレードと、その節で優勝戦に乗った（優出）・勝った（優勝）印です。 | 35 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-089 | H-293 | 分析 | `src/components/analysis/MotorTrendChart.jsx:127` | `analysis.motor.genTrend.axisNote` | 横は入れ替えからの日付（6基とも同じ） | 19 | 画面に直に | その他 | 画面に短く残す | 期:190 |
| hint-090 | H-294 | 分析 | `（未特定）` | `analysis.motor.genTrend.noteRate` | 💡 各点はその節の初日の公式＿（入れ替えからの累計）で、右の端は今日の値… | 131 | 画面に直に | 読み方+統計の注意+その他 | 統計の「?」へ | 期:194 |
| hint-091 | H-295 | 分析 | `（未特定）` | `analysis.motor.genTrend.noteExhibition` | 💡 各点はその時点の直近30走の展示タイムの平均で、24走たまってから描… | 93 | 画面に直に | 集計+読み方+その他 | 統計の「?」へ | 期:192 |
| hint-092 | H-296 | 分析 | `（未特定）` | `analysis.motor.genTrend.noteExhibitionDiff` | 💡 各点は、その節の初日より前の直近30走で、そのレースの6艇の平均との… | 203 | 画面に直に | 用語+集計+読み方+その他 | 統計の「?」へ・意味は用語へ | 期:59 期:193 |
| hint-093 | H-297 | 分析 | `src/components/analysis/VenueMotorRanking.jsx:85` | `analysis.motorRanking.sortNote` | 機番・2連率・優勝・前検の見出しを押すと並べ替えます（前検は速い順）。同… | 45 | 画面に直に | 読み方+その他 | 統計の「?」へ |  |
| hint-094 | H-298 | 分析 | `src/components/analysis/VenueMotorRanking.jsx:88` | `analysis.motorRanking.linkNote` | 機番を押すと、そのモーターが直近の節で最後に走ったレースの直前までの推移… | 79 | 画面に直に | 用語+集計+読み方 | 統計の「?」へ・意味は用語へ | 期:221 |
| hint-095 | H-299 | 分析 | `src/components/analysis/RacerFormChart.jsx:347` | `analysis.racerForm.note` | 💡 表の行をクリックするとその選手の節ごとの全国勝率・当地勝率の推移が見… | 100 | 画面に直に | 状態+その他 | 変えない（状態の文） |  |
| hint-096 | H-300 | 分析 | `src/components/analysis/StPredictabilityChart.jsx:346` | `analysis.st.note` | 💡 表の行をクリックするとその選手の過去レースごとのズレ推移が見られます… | 99 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-097 | H-301 | 分析 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346` | `analysis.exTrend.note` | 💡 表の行をクリックするとその選手の展示タイムの推移が見られます。ハイラ… | 107 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-098 | H-302 | 分析 | `src/components/analysis/RacerTechniqueProfileChart.jsx:191` | `analysis.techProfile.note` | 💡 決まり手の構成比は、その選手が過去90日間で勝ったレースの中での割合… | 71 | 画面に直に | 用語+集計+統計の注意 | 統計の「?」へ・意味は用語へ | 期:184 |
| hint-099 | H-303 | 分析 | `src/components/analysis/RacerBoatReturnRateChart.jsx:87` | `analysis.returnRate.note` | 💡 回収率は過去180日間・同じ艇番から出走した全レースを対象に、単勝/… | 95 | 画面に直に | 集計+統計の注意 | 統計の「?」へ | 期:182 |
| hint-100 | H-304 | 分析 | `src/components/analysis/RaceCardDataTable.jsx:380` | `analysis.raceCard.note` | 💡 枠番勝率はその枠番（艇番）での1着数/出走数（racerStats集… | 71 | 画面に直に | 集計+状態 | 統計の「?」へ |  |
| race-288 race-560 tool-93 … | H-305 | 分析 | `src/components/analysis/VenueRankingChart.jsx:58?` | `analysis.venueRanking.todayTitle.nige` | 🚤 1号艇の逃げ率（本日） | 13 | 画面に直に | その他 | 画面に短く残す |  |
| race-018 race-024 race-456 … | H-306 | 分析 | `src/components/analysis/NigeOutcomeChart.jsx:252?` | `analysis.venueRanking.todayTitle.payout` | 💴 3連単の平均配当（本日） | 14 | 画面に直に | その他 | 画面に短く残す |  |
| tool-18 | H-307 | 分析 | `src/components/analysis/VenueRankingChart.jsx:101` | `analysis.venueRanking.noteToday` | 💡 本日の値は、結果が確定したレースが3レース以上の会場だけを出していま… | 107 | 画面に直に | 用語+集計+統計の注意 | 統計の「?」へ・意味は用語へ |  |
| hint-101 | H-308 | 分析 | `src/components/analysis/VenueGradeWinShare.jsx:108` | `analysis.venueGrade.winShareNote` | 棒の下の数字は各艇の1着率（%）。集計: ＿からのこの会場の全レース（毎… | 53 | 画面に直に | 集計+読み方 | 統計の「?」へ |  |
| ~tool-20 | H-309 | 分析 | `src/components/analysis/VenueGradeMatrix.jsx:187` | `analysis.venueGrade.note` | ※サンプル数が＿レース未満のセルは「-」で表示しています。SG/G2は開… | 77 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-102 | H-310 | 分析 | `src/pages/WinningTechniqueAnalysis.jsx:76` | `analysisPage.itemListDescription` | 会場・レースごとの傾向を確認できる15の分析機能 | 24 | 画面に直に | その他 | 画面に短く残す |  |
| hint-103 | H-311 | 分析 | `src/components/analysis/analysisTabGroups.js:6?` | `analysisPage.tabs.formranking` | 🔥 好調・不調選手ランキング | 14 | 画面に直に | その他 | 画面に短く残す |  |
| race-276 race-277 | H-312 | イン崩れ | `src/components/race/InCautionCardMain.jsx:52` | `inCaution.lead` | 1号艇が1着を逃したのは | 12 | 画面に直に | その他 | 画面に短く残す |  |
| list-13 | H-313 | イン崩れ | `src/components/race/TodaysVolatilityHighlights.jsx:276` | `inCaution.listNote` | 割合は、1号艇と、他の艇で一番高い全国勝率の差（勝率差）が同じくらいの全… | 109 | 画面に直に | 用語 | 用語の「?」へ | 期:107 |
| hint-104 | H-314 | 成績 | `src/components/analysis/VolatilityAccuracyChart.jsx:56` | `volatilityAccuracy.chartNote` | ※ 新AI予想モデルは2026年8月11日に運用開始したばかりのため、現… | 89 | 画面に直に | 集計+統計の注意 | 統計の「?」へ |  |
| tool-113 acc-07 | H-315 | 成績 | `src/components/accuracy/VolatilityAccuracySection.jsx:103` | `volatilityAccuracy.gradeRefNote` | ※ サンプル数が30件未満のため参考値 | 19 | 画面に直に | 統計の注意 | 統計の「?」へ |  |
| acc-06 | H-316 | 成績 | `src/components/accuracy/VolatilityAccuracySection.jsx:200` | `volatilityAccuracy.venueRefNote` | ※ サンプル数が5件未満のため参考値 | 18 | 画面に直に | 統計の注意 | 統計の「?」へ |  |
| hint-105 | H-317 | 成績 | `src/components/analysis/InCautionAccuracyChart.jsx:239` | `accuracy.inCaution.lead` | 注意度の段ごとに、実際に1号艇が1着を逃したレースの割合。段が上がるほど… | 53 | 画面に直に | 統計の注意+その他 | 統計の「?」へ |  |
| acc-09 | H-318 | 成績 | `src/components/analysis/InCautionAccuracyChart.jsx:164` | `accuracy.inCaution.legend` | 棒の下の薄い帯＝その段の注意度の範囲。棒の先がこの帯の中にあれば、注意度… | 51 | 画面に直に | 用語+読み方 | 統計の「?」へ・意味は用語へ |  |
| ~acc-09 | H-319 | 成績 | `src/components/analysis/InCautionAccuracyChart.jsx:175` | `accuracy.inCaution.fewNote` | 公開から＿日。30レースに届いた段から割合を出します。 | 34 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| acc-09 | H-320 | 成績 | `src/components/analysis/InCautionAccuracyChart.jsx:168` | `accuracy.inCaution.sparseNote` | 勝率差の帯の過去レースが少なく、注意度を出さなかった＿レースは、全レース… | 57 | 画面に直に | 読み方 | 統計の「?」へ |  |
| hint-106 | H-321 | 成績 | `src/components/AccuracyDashboard.jsx:20` | （直書き） | 📅 旧モデルの月別成績アーカイブを見る | 19 | 画面に直に | その他 | 画面に短く残す |  |
| hint-107 | H-322 | 成績 | `src/components/HitRaces.jsx:55` | （直書き） | レース結果が確定すると、ここに的中レースが表示されます。 | 28 | 画面に直に | 状態 | 変えない（状態の文） |  |
| hint-108 | H-323 | 成績 | `src/pages/AccuracyHistory.jsx:290` | （直書き） | 以下はスタンダード・本命狙い・穴狙いの3モデル（2026年8月運用終了）… | 47 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-109 | H-324 | 成績 | `src/pages/AccuracyHistory.jsx:291` | （直書き） | 現在提供中の新AI予想モデルの実績は「成績」ページをご確認ください。 | 34 | 画面に直に | 状態 | 変えない（状態の文） |  |
| hint-110 | H-325 | 成績 | `src/pages/AccuracyHistory.jsx:297` | （直書き） | 月が終わるとここに成績が記録されます。 | 19 | 画面に直に | その他 | 画面に短く残す |  |
| acc-02 | H-326 | 成績 | `src/components/AccuracyDashboardVenueDetails.jsx:34` | （直書き） | ※ サンプル数が20件未満のため参考値 | 19 | 開閉の中 | 統計の注意 | 統計の「?」へ |  |
| ~acc-01 | H-327 | トップ | `src/components/HomeAiIntro.jsx:53` | `home.aiIntro.lead` | 龍神レーダーは、全国24場で開催されるボートレースの全レースを、AIが毎… | 69 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-111 | H-328 | トップ | `src/components/HomeAiIntro.jsx:73` | `home.aiIntro.hitRacesNote` | （全レースで数えています） | 13 | 画面に直に | その他 | 画面に短く残す |  |
| list-10 | H-329 | トップ | `src/components/race/TodaysVolatilityHighlights.jsx:211` | `home.volatilityHighlightsScaleNote` | 数字は同じ会場のレースと比べた崩れやすさ（0〜100、100が最も崩れや… | 42 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| list-10 list-13 | H-330 | トップ | `src/components/race/TodaysVolatilityHighlights.jsx:216` | `home.volatilityHighlightsClosedNote` | 本日のレースはすべて締切済みです。振り返りとして表示しています。 | 32 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-112 | H-331 | トップ | `src/pages/VenueGridSections.jsx:142` | `home.blogDesc` | 予想のコツ、会場別攻略、データ分析手法など、勝率アップに役立つ情報をお届… | 40 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-113 | H-332 | トップ | `src/AppParts.jsx:40` | `home.disclaimer` | ※本サイトはAIによる予測情報を提供するものであり、結果を保証するもので… | 42 | 画面に直に | 統計の注意 | 統計の「?」へ |  |
| hint-114 | H-333 | 特集 | `src/pages/GrandPrixPage.jsx:23` | （直書き） | のコース別の1着率、過去の優勝戦、6日間の日程をまとめた特集です。 | 33 | 画面に直に | 集計 | 統計の「?」へ |  |
| hint-115 | H-334 | 特集 | `src/pages/GrandPrixPage.jsx:81` | （直書き） | 現在の値です（万円未満は四捨五入）。 | 18 | 画面に直に | その他 | 画面に短く残す |  |
| hint-116 | H-335 | 特集 | `src/pages/GrandPrixPage.jsx:86` | （直書き） | 出場の18人は、チャレンジカップ（11月29日まで）の後に公式から発表さ… | 59 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-117 | H-336 | 特集 | `src/pages/GrandPrixPage.jsx:117` | （直書き） | 年間の獲得賞金の上位18人が出場する、1年の総決算の大会です。 | 31 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-118 | H-337 | 特集 | `src/pages/GrandPrixPage.jsx:137` | （直書き） | 決まり手は全レースのうちの割合で、1コースの1着率とは別の数字です。 は… | 61 | 画面に直に | 用語+その他 | 用語の「?」へ |  |
| hint-119 | H-338 | 特集 | `src/pages/GrandPrixPage.jsx:143` | （直書き） | 年はグランプリの特設サイト、2024・2025年は公式のレース結果で確か… | 81 | 画面に直に | 統計の注意+その他 | 統計の「?」へ |  |
| hint-120 | H-339 | 特集 | `src/pages/GrandPrixPage.jsx:178` | （直書き） | 年11月27日に確認）によります。順延・中止で変わることがあるため、当日… | 125 | 画面に直に | 用語+統計の注意+その他 | 統計の「?」へ・意味は用語へ |  |
| hint-121 | H-340 | お気に入り | `src/components/favorites/FavoriteRunsSection.jsx:185` | `favorites.section.lead` | お気に入りの選手＿人のうち＿人が今日出走・＿レース（締切の順）。成績は2… | 80 | 画面に直に | 集計+その他 | 統計の「?」へ |  |
| ~list-15 | H-341 | お気に入り | `src/components/favorites/FavoriteRunsSection.jsx:225` | `favorites.section.note` | 成績は選手ページの「枠番別成績（当サイト集計・2025年12月以降・全会… | 104 | 画面に直に | 集計+読み方+その他 | 統計の「?」へ |  |
| race-018 | H-342 | 過去のレース | `src/components/race/RecentRunsTable.jsx:68` | `raceHistoryTable.stRankLegend` | STの( )は、そのレースの6艇の中の順位（Fは除く） | 27 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-144 race-276 race-277 … | H-343 | 共通 | `src/components/HomeAiIntro.jsx:53?` | `siteFeedback.lead` | 欲しい機能や使いにくいところなどを書いてください。登録もログインも要りま… | 39 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
| hint-122 | H-344 | 共通 | `src/components/siteFeedback/SiteFeedbackFields.jsx:132?` | `siteFeedback.dataHint` | どのレースの、どの数字かも書いてください（例: 桐生 11/23 3R、… | 48 | 画面に直に | 用語 | 用語の「?」へ |  |
| race-005 race-274 race-319 … | H-345 | 共通 | `src/components/analysis/ExhibitionTimeTrendChart.jsx:346?` | `siteFeedback.note` | 名前は送られません。書いた内容・選んだ項目・どの種類の画面から送ったか・… | 91 | 画面に直に | 状態+その他 | 変えない（状態の文） |  |
| hint-123 | H-346 | 共通 | `src/components/UpdateStatus.jsx:61` | `updateStatus.autoUpdateNote` | 💡 発走が近いレースから順次更新されます | 20 | 画面に直に | その他 | 画面に短く残す |  |
| hint-124 | H-347 | その他 | `（呼び出し無し）` | `termHints.motorUsageHistory` | このモーターを使った選手を、節（連続開催日）ごとに新しい順に並べています… | 148 | 「?」の中 | 用語+集計+読み方 | 分ける: 意味→用語、残り→統計 |  |
| hint-125 | H-348 | その他 | `（呼び出し無し）` | `termHints.motorCondition` | このレース場のモーターごとの、最近の調子（勝率の推移）を示すグラフです | 35 | 「?」の中 | 用語 | 用語のまま |  |
| hint-126 | H-349 | その他 | `（呼び出し無し）` | `termHints.stDeviation` | 選手のスタートタイミングのばらつき・安定性を分析したデータです | 31 | 「?」の中 | 用語 | 用語のまま |  |
| hint-127 | H-350 | その他 | `（呼び出し無し）` | `termHints.exhibitionTimeTrend` | 直近の展示航走タイムの推移を示すグラフです。数値が小さいほど機力が良いと… | 40 | 「?」の中 | 用語+集計 | 分ける: 意味→用語、残り→統計 | 期-2:108 |
| hint-128 | H-351 | その他 | `（呼び出し無し）` | `termHints.racerTechniqueProfile` | 各選手が過去にどの決まり手（逃げ・差し・まくり等）で勝っているかの傾向で… | 37 | 「?」の中 | 用語 | 用語のまま |  |
| hint-129 | H-352 | その他 | `（呼び出し無し）` | `termHints.returnRateAnalysis` | 過去の実績に基づく回収率のデータです。参考値であり結果を保証するものでは… | 41 | 「?」の中 | 統計の注意 | 統計のまま |  |
| hint-130 | H-353 | その他 | `（呼び出し無し）` | `termHints.attackDefense` | 過去のレース展開（コース別の攻防パターン）を詳細に分析したデータです | 34 | 「?」の中 | 用語 | 用語のまま |  |
| acc-08 | H-354 | その他 | `src/components/accuracy/ReliabilityWarning.jsx:15` | （直書き） | 統計的に信頼性のある結果を得るには、最低100レース以上のデータが推奨さ… | 40 | 画面に直に | 統計の注意 | 統計の「?」へ |  |
| list-23 | H-355 | その他 | `src/components/digest/RateWithBaseline.jsx:116` | （直書き） | この選手が実際に走った会場・レースグレードの構成で、全選手を平均した割合… | 37 | 画面に直に | その他 | 消すか「?」へ（要判断） |  |
