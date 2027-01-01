/**
 * exhibitionStory.js の { key, params } を日本語の字にする。画面を4言語にするときは訳（common.json）へ移す。
 * 追い風の率は docs/knowledge/stat-findings.md、展示タイム1位の率は data/analysis/exhibition-rank-first-place.json
 * （どちらも素の値で、会場はそろえていない）。
 */
const MARKS = ["", "①", "②", "③", "④", "⑤", "⑥"];
export const mark = (boats) => [boats].flat().map((b) => MARKS[b]).join("");

/** 展示タイム順位の1マス。走が無い・順位が出ない所は「－」 */
export const rankText = (r) => (r?.rank == null ? "－" : `${r.rank}位${r.tied ? "タイ" : ""}`);

const count = (n) => n.toLocaleString("ja-JP");
const tie = (tied) => (tied ? "タイ" : "");
const PERIOD = "2024年1月〜2025年12月2日の過去レース・6艇の展示タイムあり・新人の艇は除く";

export const TEXT = Object.freeze({
  title: () => "展示後の予想",
  time: () => "展示タイム",
  meetHead: () => "展示タイム順位",
  runBefore: () => "前々走",
  runLast: () => "前走",
  runNow: () => "今回",
  mawariHead: () => "まわり足",
  absent: () => "欠場",
  noTime: () => "展示タイム記録なし",
  noTimes: () => "計測なし",
  entry: () => "展示進入",
  asDrawn: () => "枠なり",
  order: (p) => p.order.join("-"),
  stFlying: () => "スタート展示F",
  stLate: () => "スタート展示L",
  boats: (p) => mark(p.boats),
  racer: (p) => `${mark(p.boat)}${p.name}`,
  racers: (p) => p.list.map((r) => `${mark(r.boat)}${r.name}`).join(" "),
  tailTitle: () => "追い風時の2コース差し",
  tailCaption: () => "2コースが差しで1着の割合（全国）",
  tailStrong: () => "追い風4m以上",
  tailStrongRate: () => "11.1%",
  tailStrongCount: () => "50,442レース",
  tailMid: () => "追い風2〜3m",
  tailMidRate: () => "10.5%",
  tailMidCount: () => "67,942レース",
  tailCalm: () => "風速1m以下・横風",
  tailCalmRate: () => "8.4%",
  tailCalmCount: () => "181,494レース",
  tailSource: () => "2019年4月〜2026年12月",
  todayHead: () => "今日",
  thisWind: () => "このレースの風",
  windAt: (p) => `${p.race}Rの風`,
  windTag: (p) => `追い風${p.speed}m`,
  water: (p) => `追い風${p.speed}m${p.wave == null ? "" : `・波${p.wave}cm`}`,
  timeAndTurn: (p) =>
    `展示タイム${p.rank}位${tie(p.tied)}` + (p.mawariRank == null ? "" : `・まわり足${p.mawariRank}位${tie(p.mawariTied)}`),
  fastTitle: () => "展示タイム1位の1着率",
  fastCaption: () => "2〜6コース（全国）",
  fastFirst: () => "展示タイム1位",
  fastFirstRate: () => "14.0%",
  fastFirstCount: () => "287,268走",
  fastRest: () => "展示タイム2〜6位",
  fastRestRate: () => "7.8%",
  fastRestCount: () => "1,416,722走",
  fastSource: () => "2019年4月〜2025年12月2日",
  turnAndLap: (p) => `展示タイム1位・まわり足${p.mawariRank}位${tie(p.mawariTied)}` + (p.lapRank == null ? "" : `・${p.lapLabel}${p.lapRank}位${tie(p.lapTied)}`),
  win: () => "1着の見込み（AI）",
  morningForecast: () => "朝の予想",
  alert: (p) => `${p.boat}号艇アラート`,
  morning: () => "朝",
  after: () => "展示後",
  on: () => "あり",
  off: () => "なし",
  pastCount: (p) => `${count(p.n)}件中${count(p.hit)}件`,
  rate: (p) => `${Math.round((p.hit / p.n) * 100)}%`,
  pastLive: () => "過去の展示後アラートの3着以内",
  allBoat: (p) => `全部の${p.boat}号艇の3着以内`,
  raceAlert: () => "このレースのアラート",
  raceAlertSub: () => "3着以内の見込みで付くアラート",
  noAlert: () => "5・6号艇アラート",
  liveSource: () => PERIOD,
  adult: () => "舟券の投票は、日本国内に住む20歳以上の方だけができます。",
  liveOnlyHead: (p) => `展示後に付いたアラート ${p.n}件`,
  helpRank: () => "順位: 6艇の中",
  helpMeasured: (p) => `まわり足・${p.lapLabel}: 各場の独自計測`,
  helpMorning: () => "朝の予想：出走表から計算",
  helpWind: (p) => `展示後の予想の風は${p.race}Rの時の値`,
  helpAlert: () => `アラート: 3着以内の見込みが基準以上の艇。買い目ではありません。過去の展示後アラートは${PERIOD}`,
  notYet: () => "発表前",
  noRecord: () => "記録なし",
  calcHead: () => "展示後の予想",
  calcWaiting: () => "計算前",
  calcNone: () => "計算なし",
  calcAbsent: () => "計算なし（欠場）",
  morningWithAbsent: () => "朝の予想（欠場艇を含む）",
  morningValue: () => "朝の予想",
  hitRate: () => "1着の見込みの的中率",
  hitRateNone: () => "集計前",
  disclaimerShort: () => "結果を保証するものではありません。",
});

export const say = ({ key, params }) => TEXT[key](params ?? {});
