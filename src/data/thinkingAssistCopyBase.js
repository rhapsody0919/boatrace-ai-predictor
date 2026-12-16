/** 思考アシストの文言（1/3: 画面の枠・荒れる？・集め方・図・買い目・オッズ）。thinkingAssistCopy.js が束ねる */

// 着順の言葉（龍神ソナーの aiPredictionTab.analogy.targets と同じ）
export const TARGET_LABEL = Object.freeze({ 1: "1着", 2: "2着以内", 3: "3着以内" });

export const ASSIST_COPY_BASE = {
  title: "思考アシスト",
  // 検索結果の説明文（SEO 点検 F4）。会場は読み込み前は出さない
  metaDescription: ({ date, venue, raceNo }) => {
    const [y, m, d] = date.split("-").map(Number);
    const race = `${venue ?? ""}${raceNo}R`;
    return `${y}年${m}月${d}日 ${race}を、条件・軸・展開・機力の順に確かめる思考アシスト。公式のデータと過去レースの傾向を並べ、自分で予想を組み立てます。`;
  },
  disclaimer:
    "過去レースの傾向と公式のデータを並べています。結果を保証するものではありません。舟券の購入は20歳以上・自己責任で。",
  loading: "読み込み中…",
  fetchFailed: "表示できませんでした。時間をおいて開き直してください",
  // 一部の取得の失敗（FR-11、screens「取得の失敗」）。その部分に出し、ほかは描く
  partFailed: (part) =>
    `${part}は表示できませんでした。時間をおいて開き直してください`,
  partExhibition: "展示",
  partRates: "フライング（F）の数",
  partOdds: "オッズ",
  partSimilar: "類似レース",
  raceNotFound: "このレースは表示できるデータがありません",
  backToRaces: "レース一覧へ戻る",
  retry: "もう一度読み込む",

  // ヘッダー（screens S-1 A）
  deadline: (time) => `締切 ${time}`,
  gradeIppan: "一般",
  stageGroup: "時点",
  stagePre: "展示前",
  stagePost: "展示後",
  weatherAfterExhibition: "風・波・天候は展示の後に出る",
  observedAt: (time) => `${time}観測`,
  oddsAt: (time) => `オッズ ${time}時点`,
  // 画面のオッズは DB の取り込み（締切の60分前から）を読む。「発売後」と書くと発売中のレースで事実と違う（2026-10-08 ユーザー決定）。
  // 朝の会場（三国・鳴門・徳山・芦屋・唐津）の1〜3Rは、締切60分前にまだ発売していない日があり、遅いと締切30分前ごろに出る
  // （2026-10-03〜11-02 の scrape_slots。締切10時以降は 4,462/4,464 が60分前に取れた）。公式の発売開始の時刻・前日発売は
  // 公式の一次情報で確かめられなかったので書かない（BOA-1180、official-data-spec・wording-editor）
  oddsNone:
    "オッズは締切の約1時間前から出る（朝の早いレースは遅れることがある）",
  sonarLink: "もっと詳しく見る（龍神ソナー）",

  // 堅い？荒れる？（FW-22、D-21・D-37）
  roughTitle: "このレースは堅い？荒れる？",
  roughButton: "堅い？荒れる？の材料",
  roughB1: "1号艇の1着",
  roughManshu: "万舟",
  roughBase: (pct) => `全国${pct}%`,
  roughBaseTick: "全国",
  roughFew: "件数少なめ",
  // D-37: 少ないのは同じラウンドの件数。全ラウンドへ広げた後の件数とは分ける（BOA-893）
  roughRoundFallback: (round) =>
    `${round}だけでは30件未満のため、全ラウンドの値（矢印なし）`,
  // 優勝戦・準優勝戦に絞った値のときは、数えた範囲が分かるようラウンドを添える（D-37）
  roughCount: (n, round) =>
    `${round ? `${round} ` : ""}${n.toLocaleString("ja-JP")}件 ›`,
  // BOA-822（FR-4）: 1着と万舟で数えた範囲が違うので、行ごとに範囲の名前と件数を書く
  roughScopeInCaution: (n, round) =>
    `勝率差が同じくらい${round ? `の${round}` : ""} ${n.toLocaleString("ja-JP")}件`,
  roughManshuScope: "万舟の範囲",
  // 材料のシートと軸レンズ: 1着だけ集め方が違う（#1604 ファン評価1周目 P1・P2）
  roughInCautionScopeNote: (n, round) =>
    `1号艇の1着の1本目は、勝率差（1号艇と、他の艇で一番高い全国勝率の差）が同じくらいの全国の過去レース${round ? `（${round}だけ）` : ""} ${n.toLocaleString("ja-JP")}件。万舟と、下の「集めたレース」の表は、級の並び・類似レースで集めている`,
  // 準優・優勝戦の矢印は全レースの割合との比べ（AI予想タブの inCaution.noteJunyu と同じ趣旨。#1604 ファン評価2周目 P2）
  roughRoundBaseNote: (round) =>
    `${round}は、勝率差が違っても割合があまり変わらない。点線（全国）は全レースの割合なので、全国との差には${round}の1号艇がもともと強いことも含む`,
  whyToggleCount: "返還のあったレースの含め方",
  whyHeaderInCaution: (n, round) =>
    `上の枠の1号艇の1着は、勝率差が同じくらいの全国のレース${round ? `（${round}だけ）` : ""} ${n.toLocaleString("ja-JP")}件で集めた。ここは級の並びで集めた`,
  roughScopeClass: (n, round) =>
    `級の並びが同じ${round ?? ""} ${n.toLocaleString("ja-JP")}件`,
  roughFlip: (b1, p) =>
    `1号艇の1着 ${b1}% は、イン崩れ注意度 ${p}%（1着を逃した割合）の裏返し`,
  roughOpen: "材料を見る ›",
  roughSheetLead: "全国の全レースと比べる",
  baseLegend: "太い点線＝全国の全レース",
  baseInline: (p) => `（全国 ${p}%）`,
  baseLegendRef: (venue) =>
    `太い点線＝全国の全レース、細い点線＝${venue}の全レース（参考）`,
  venueAll: (venue, b1, manshu) =>
    `${venue}の全レース: 1号艇の1着 ${b1}%・万舟 ${manshu}%`,
  baseMore: (base, diff, k, n, lo, hi) =>
    `全国の全レース ${base}%より ${diff >= 0 ? "+" : ""}${diff}ポイント（${k}/${n}、ぶれ幅${lo}〜${hi}%）`,
  withoutRound: (pct, n) => `予選も含めると ${pct}%（${n}件）`,
  similarLabel: (n, all) =>
    all ? `類似レース${n}件（条件が合う全件）` : `今日に近い類似レース${n}件`,
  // 主語を付ける（何が出走表の時点か。PR4 の UI/UX デザイナーのレビュー P2-7）
  similarRacecardStage:
    "類似レースは出走表の時点の値で集めた（展示後の値はまだ無い）",
  roughNoPick: "どちらに見るかは自分で決める",

  // 集めたレースは2通り（D-26・D-32）。「数える」は使わない。レースを絞る話は「集める」、割合の作り方は「出す」
  // （龍神ソナーと同じ決め方、2026-10-08 ユーザー決定、spec D-41）
  scopeToggle: "集めたレースは2通り",
  scopeHead: ["そろえた条件", "全国・級の並びが同じ", "類似レース"],
  scopeRefund: ["返還のあったレース", "除く", "含む"],
  scopeCount: "件数",
  scopeGrade: "グレード（G1以上）",
  scopeNotes: [
    "ラウンドは優勝戦・準優勝戦の日だけそろえる。グレード（G1以上）は G1・SG の日に類似レースだけそろえる",
    "類似レースは条件が多いぶん少なく、ぶれ幅が広い",
  ],

  // 級の並びの絵（D-31）。「固定」は舟券の「1着固定」と読まれるので使わない（2026-10-08 ユーザー決定）
  // 札は2行で組む（[1行目, 2行目]。読み上げ・検索では間に空白か「・」が入る）
  classFixed: (boat) => [`${boat}号艇`, "枠も級も同じ"],
  classRest: ["級の艇数だけ同じ", "どの枠かは問わない"],
  classAria: (boat, cls, counts) =>
    `${boat}号艇は枠も級（${cls}）も同じ、ほかの5艇は${counts}で級の艇数だけ同じ、どの枠かは問わない`,
  // 呼び名の近くに今日の値で例と注記を出す（名前は変えない。2026-10-08 ユーザー決定）
  // label は集めた範囲の呼び名（深掘りで会場に絞った艇は「{会場}・級の並びが同じ」。ファン評価 PR4 1周目 指摘3）
  classNote: (boat, cls, counts, label = "全国・級の並びが同じ") =>
    `${label}: ${boat}号艇は ${cls}、ほかの5艇は ${counts}（どの枠にいたかは問わない）`,
  scopeRowRest: (counts) => `2〜6号艇の級（${counts}、どの枠かは問わない）`,

  // レンズ（FR-4）
  lensList: "見方",
  lenses: Object.freeze({
    axis: { label: "軸", q: "1号艇は逃げる？", sub: "誰が1着候補か" },
    flow: { label: "展開", q: "スタートでどこが出る？", sub: "誰が攻めるか" },
    power: { label: "機力", q: "足が良いのは？", sub: "モーターと展示" },
    // 流しの相手（2026-10-12 ユーザー承認 v4、spec D-46）。軸（1着）とは別の問いなので別のレンズ
    place: {
      label: "相手",
      q: "2着・3着に残るのは？",
      sub: "流しの相手を選ぶ",
    },
    bet: {
      label: "買い目",
      q: "オッズに見合う？",
      sub: "組んだ買い目を確かめる",
    },
  }),
  // 説明の種類の案内（screens「説明の種類」）
  hint: "艇・数字をタップ→詳しく ／ ? 用語 ／ 傾向 › 過去",
  hintClose: "この案内を閉じる",

  // レースの図（FR-3）
  figure: (lens) => `レースの図（${lens}）`,
  good: "良い",
  noRecord: "記録なし",
  bestHidden: "（6艇で一番）",
  compareAria: (label, value) => `${label} ${value}、6艇で比べる`,
  backToFigure: "図を戻す",
  backTo: (label) => `${label}に戻す`,
  // 展開レンズの展示後の点: 見えている値は平均ST、押すと展示ST の6艇比較（spec D-47 (1)）
  compareExhStAria: (value, exhLabel) =>
    `平均ST ${value}、${exhLabel}を6艇で比べる`,
  absent: "欠場",
  absentRemoved: (boats, k) =>
    `${boats.join("・")}号艇の欠場で${k}点を外しました`,
  cancelled: "このレースは中止です",
  // 連複（着順を問わない券種。BOA-990 ②）の段は「1艇目・2艇目・3艇目」（承認モック 画面2）
  candidateAria: (boat, pos, ordered = true) =>
    ordered
      ? `${boat}号艇を${pos}着の候補に`
      : `${boat}号艇を${pos}艇目の候補に`,
  candidateLabel: (pos, ordered = true) =>
    ordered ? `${pos}着` : `${pos}艇目`,
  // マークシートの使う段の見出しの2行目（連複だけ。承認モックの「（順不同）」。括弧を外して 375px のマスの 44px を保つ）
  unorderedMark: "順不同",
  // 図の右端の「+」。押すとその行に1着・2着・3着の候補のボタンを出す（BOA-801 7、spec D-43）
  markAria: (boat, positions) =>
    positions.length
      ? `${boat}号艇: ${positions.join("・")}着の候補。候補を選ぶ`
      : `${boat}号艇: 候補に入っていない。候補を選ぶ`,

  // 買い目（FR-7・FR-8）
  betRegion: "買い目",
  betEmpty: "1着・2着・3着の候補を入れると出る",
  // 券種（BOA-990、承認モック docs/design/assist-bet-types/mock/）。用語は「券種」、連単の組は「-」
  betTypeGroup: "券種",
  betTypeLabels: Object.freeze({
    trifecta: "3連単",
    trio: "3連複",
    exacta: "2連単",
    quinella: "2連複",
    wide: "拡連複",
  }),
  betEmptyFor: (legs, ordered = true) =>
    ordered
      ? legs === 2
        ? "1着・2着の候補を入れると出る"
        : "1着・2着・3着の候補を入れると出る"
      : legs === 2
        ? "1艇目・2艇目の候補を入れると出る"
        : "1艇目・2艇目・3艇目の候補を入れると出る",
  compareHeading: "券種で比べる（同じ候補）",
  colBetType: "券種",
  colBetPoints: "点数",
  colComposite: "合成オッズ",
  pointsCell: (n) => `${n}点`,
  // 拡連複は合成オッズを出さない（承認モック 画面1の注記。BOA-990 ③）
  compareNote:
    "行を押すとその券種に切り替わる。拡連複は複数の組が同時に当たることがあるので、合成オッズを出さない（組ごとのオッズの表で見る）",
  legUnused: (type, ordered = true) =>
    ordered
      ? `${type}は1着・2着の組。3着の段は使わない（入れた候補は残る）`
      : `${type}は2艇の組。3段目は使わない（入れた候補は残る。3連の券種に戻すと使う）`,
  boxButton: "選んだ艇でボックス",
  boxUndo: "元に戻す",
  boxNote:
    "「選んだ艇でボックス」は、どこかの段に入れた艇を使う段すべてにそろえる。押した直後に「元に戻す」が出る",
  popularityNote: (type, n) => `人気は${type}のオッズの順（${n}通りの中で）`,
  // 拡連複（BOA-990 ③、承認モック 画面2）。オッズは幅、払戻・トリガミ・人気は下限
  popularityNoteWide: (n) => `人気は拡連複のオッズの下限の順（${n}通りの中で）`,
  oddsRange: (lo, hi) => `${lo}〜${hi}`,
  colPayoutLow: "払戻（下限）",
  wideCalcNote:
    "拡連複のオッズは公式の下限〜上限。払戻とトリガミは下限で、その組だけ当たったときの値で計算",
  wideMultiNote:
    "拡連複は3着以内の2艇の組なので、同じレースで最大3組が当たることがある（そのときの払戻は組ごとの和）",
  wideSimulLine: (min, max) =>
    `2組以上が同時に当たると下限で ${
      min === max
        ? `${min.toLocaleString("ja-JP")}円`
        : `${min.toLocaleString("ja-JP")}〜${max.toLocaleString("ja-JP")}円`
    }（組の和）`,
  // 固定フッターの2行目（拡連複は合成オッズの代わりに）
  wideFoot: "合成オッズは出さない（組ごとに見る）",
  composite: (v) => `合成 ${v}`,
  compositeNote: "合成オッズは丸める前の理論値",
  openSheet: "マークシートを開く",
  sheetTitle: "マークシート",
  close: "閉じる",
  budget: "予算",
  allocation: "配分",
  modeEqualPayout: "均等払戻",
  modeEqual: "均等",
  minimum: (points, yen) =>
    `${points}点には最低${yen.toLocaleString("ja-JP")}円`,
  colTicket: "組",
  colOdds: "オッズ",
  colPopularity: "人気",
  colStake: "金額",
  colPayout: "払戻",
  popularity: (n) => `${n}番`,
  oddsTimes: (v) => `${v}倍`,
  // 類似レースでよく出た3連単の表の上の1行（BOA-808 P3）。オッズの時刻が無ければ「今日の値」とだけ書く。
  // 終わったレースは「今日」と書かない（配分の注記 oddsCautionFinished と同じく確定オッズではないと書く）
  // 締切時オッズ（公式）を使っているときは時刻を書かない（BOA-990）
  simTopNote: (n, time, finished = false, final = false) =>
    `件数は類似レース${n.toLocaleString("ja-JP")}件のうち。${
      final
        ? "オッズ・人気はこのレースの公式の締切時オッズ"
        : finished
          ? `オッズ・人気はこのレースの${time ? `${time}時点` : "取り込んだ最後の値"}で、確定オッズではない`
          : `オッズ・人気は今日${time ? `の${time}時点` : "の値"}`
    }`,
  trigami: "トリガミ",
  trigamiLine: "合成オッズが1.0未満。どれが当たっても予算を下回る",
  // 拡連複は表のオッズの「〜」（下限〜上限）と読み違えないよう、組ごとの幅を「から」と「当たる組による」で書く
  // （BOA-990 ③ ファン評価1周目 P2-1）。倍率は下限の払戻から
  totalLine: (total, remainder, lo, hi, wide = false) =>
    `合計 ${total.toLocaleString("ja-JP")}円・残り${remainder.toLocaleString("ja-JP")}円・${
      wide
        ? lo === hi
          ? // 1点だけ・どの組も同じ倍率のときは1つの値（ファン評価2周目 P2-1）
            `1組だけ当たったときの倍率 ${lo}倍`
          : `1組だけ当たったときの倍率 ${lo}倍から${hi}倍（当たる組による）`
        : `当たったときの倍率 ${lo}〜${hi}倍`
    }`,
  // オッズの無い組は組番も出す（BOA-990 ファン評価2周目 P2-1）
  missingOdds: (n, tickets = [], wide = false) =>
    `オッズの無い${n}点${tickets.length ? `（${tickets.join("・")}）` : ""}は${wide ? "配分" : "配分と合成"}に入れていない`,
  // 点数のうちオッズのある点数（オッズの無い組があるときだけ）
  pointsPriced: (points, priced) =>
    priced < points ? `${points}点（オッズあり${priced}点）` : `${points}点`,
  // 図の「1着人気」の見出し。締切前は3連単の合成（BOA-990、2026-10-28 オーナー決定 案 c）。
  // 公式の単勝人気とは別の値だと分かるように書く
  boardBetTitle: "1着になる組のオッズ（3連単の合成。公式の単勝人気とは別）",
  // 締切後は公式の単勝の締切時オッズ（2026-10-28 オーナー決定）
  boardBetTitleWin: "1着のオッズ（公式の単勝の締切時オッズ）",
  // 図の1着人気で、オッズの無い組を除いて合成した艇
  boardMissingFirst: (boats) =>
    `${boats.join("・")}号艇の1着人気は、オッズの無い組を除いた合成`,
  // 均等払戻で切り捨てた余りを足したとき（spec FR-8・D-43）
  toppedNote: "余りは払戻の少ない組に足した",
  // 承認モック（BOA-990 画面1・2）の「オッズは 15:42 の値。締切まで変わる」
  oddsCaution: (time) => `オッズは${time}の値。締切まで変わる`,
  // 終わったレース（振り返り）。取り込んだ最後のオッズで、確定オッズではない（ファン評価 1周目 指摘13）
  oddsCautionFinished: (time) =>
    `このレースは終わっています。オッズは${time}時点で、確定オッズではない`,
  // 締切の後に公式の締切時オッズ（race_odds_final）が取れた券種（BOA-990）
  oddsFinal: "オッズは公式の締切時オッズ。返還があると配当は変わる",
  oddsFinalFailed:
    "締切時オッズを取れなかったので、取り込んだ最後の値で出している",
  // ほかの券種のオッズはあるのに、選んだ券種だけ無いとき（取得の欠け・古いレース）
  oddsTypeMissing: (type) => `${type}のオッズは取れていない`,
  oddsAtFinal: "オッズ 公式の締切時オッズ",

};
