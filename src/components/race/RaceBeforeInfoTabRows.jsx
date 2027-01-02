/**
 * RaceBeforeInfoTab の「展示情報」表に足す行（今節のオリジナル展示・展示1位勝率・今節の展示）。
 * RaceBeforeInfoTab.jsx から移しただけ（出力は変えない）。
 */
import {
  computeExhibitionTopRates,
  recordsBeforeRace,
  SMALL_SAMPLE_THRESHOLD,
} from "../../pure/basicInfoStats.js";
import { bestOf } from "../../utils/bestOf";
import { buildMotorRow, buildRowContext } from "./raceIndicatorsRowDefs";

const smallSampleClass = (n) =>
  n !== null && n > 0 && n < SMALL_SAMPLE_THRESHOLD ? "drt-n-small-sample" : "";

// 表のセルで折ってよい所。WebKit は keep-all で「→」の前後を折らず、keep-all の無い語は「走中」の外でも折るので、塊に分けて渡す。
// lookbehind は使わない（iOS 16.3 以前は束の読み込みごと落ちる）
const BREAKS = /走中|場中|番が|展示T(?=上位|下位|前段|後段)|[今本]節(?=まわり|一周|直線|展示|迴)|(?=→)/g;
export const chunks = (text) =>
  text
    .replace(BREAKS, "$&\n")
    .split("\n")
    .map((part, i) => (
      <span key={i} className="rbi-chunk">
        {part}
      </span>
    ));

/** 「前走 6.69」の名前と値の組。480px 以下は全艇とも名前の段・値の段に分ける（CSS。列に入る艇と入らない艇で段がずれないように） */
export const valuePair = (label, value) => (
  <span className="rbi-pair">
    <span className="rbi-part">{label}</span>{" "}
    <span className="rbi-part">{value}</span>
  </span>
);

// 取得中は従来の凡例を保ち、全艇の今節に比較値が無いときだけ説明を省く。
/** 今節の平均と母数（今節で値のある走の数。plan.md §14「母数は畳まない」、書き方は number-wording.md:9 の「N走」） */
export function avgWithRuns(t, avg, n) {
  return (
    <>
      {valuePair(t("beforeInfo.avgAbbrev"), avg.toFixed(2))}
      {/* 値と母数の間で折れてよい（768px の英語で「6.82 (2 races)」が1塊になり表がはみ出した） */}
      <wbr />
      <span className="rbi-avg-runs">{t("beforeInfo.avgRuns", { n })}</span>
    </>
  );
}

export function hasNoMeetComparison(
  sortedPlayers,
  meetTrendByRacer,
  meetOriginalRows,
) {
  const meetTargets = sortedPlayers.filter((p) => p.racerId && p.motorNumber);
  return (
    meetTargets.length > 0 &&
    meetTargets.every((p) => {
      const trend = meetTrendByRacer[p.racerId];
      // 取得失敗（null）は「比べる走が無い」に数えない
      return (
        Array.isArray(trend) &&
        !trend.some((e) => e.exhibitionTime !== null)
      );
    }) &&
    meetOriginalRows.length === 0
  );
}

function renderExhibitionTopRateCell({
  p,
  t,
  raceId,
  scopedStatsByRacer,
  bestExhibitionTopRate,
}) {
  if (!p.racerId) return "—";
  const state = scopedStatsByRacer[p.racerId];
  if (state === undefined)
    return <span className="drt-skeleton" aria-hidden="true" />;
  // null＝取得失敗。「展示1位なし」に化けさせず「—」にする
  // （失敗はカード側の InlineFetchError が知らせる）
  if (state === null) return "—";
  // 表示中のレースより前の走だけ（BOA-605）。過去のレースで、そのレース自身や
  // 後日の走の「展示1位で勝った」が入っていた
  const rates = computeExhibitionTopRates(recordsBeforeRace(state, raceId));
  if (rates.n === 0)
    return (
      <span className="drt-sub">{t("beforeInfo.noFastestExhibition")}</span>
    );
  return (
    <span className="drt-value">
      <span
        className={`drt-sub${bestExhibitionTopRate.has(p.number) ? " ind-best" : ""}`}
      >
        {valuePair(t("beforeInfo.winRateAbbrev"), `${rates.winRate.toFixed(0)}%`)}
      </span>
      <span className="drt-sub">
        {valuePair(t("beforeInfo.top2RateAbbrev"), `${rates.top2Rate.toFixed(0)}%`)}
      </span>
      <span className="drt-sub">
        {valuePair(t("beforeInfo.top3RateAbbrev"), `${rates.top3Rate.toFixed(0)}%`)}
      </span>
      <span className={`drt-sub ${smallSampleClass(rates.n)}`}>
        {/* 件数が少ない参考値に⚠（注記の説明と対応させる。PR #1193 ファン評価1周目） */}
        {rates.n < SMALL_SAMPLE_THRESHOLD && "⚠"}
        {t("beforeInfo.sampleCount", { n: rates.n })}
      </span>
    </span>
  );
}

function renderMeetExhibitionCell({
  p,
  t,
  meetTrendByRacer,
  bestMeetExhibition,
}) {
  if (!p.racerId || !p.motorNumber) return "—";
  const state = meetTrendByRacer[p.racerId];
  if (state === undefined)
    return <span className="drt-skeleton" aria-hidden="true" />;
  if (state === null) return "—";
  const trend = state.filter((e) => e.exhibitionTime !== null);
  if (trend.length === 0)
    return (
      <span className="drt-sub drt-nowrap">{t("dataTable.meetFirstRace")}</span>
    );
  const prev = trend[trend.length - 1].exhibitionTime;
  const avg =
    trend.reduce((sum, e) => sum + e.exhibitionTime, 0) / trend.length;
  return (
    <span className="drt-value">
      <span
        className={`drt-sub${bestMeetExhibition.has(p.number) ? " ind-best" : ""}`}
      >
        {valuePair(t("beforeInfo.prevAbbrev"), prev.toFixed(2))}
      </span>
      <span className="drt-sub">
        {avgWithRuns(t, avg, trend.length)}
      </span>
    </span>
  );
}

// 「展示タイム1位勝率」の6艇の最良（race-detail-ui-unify FR-5、R1）。
// 展示1位勝率はセルの先頭に出す1着率（高いほど良い、0桁）で比べ、件数が少ない艇（⚠）は
// 比べるが最良でも光らせない（繰り下げない）
function bestExhibitionTopRateOf(sortedPlayers, scopedStatsByRacer, raceId) {
  const exhibitionTopRateOf = (p) => {
    const state = p.racerId ? scopedStatsByRacer[p.racerId] : null;
    if (!Array.isArray(state)) return null;
    const rates = computeExhibitionTopRates(recordsBeforeRace(state, raceId));
    return rates.n === 0 ? null : rates;
  };
  return bestOf(
    sortedPlayers.map((p) => {
      const rates = exhibitionTopRateOf(p);
      return {
        boat: p.number,
        value: rates?.winRate ?? null,
        hidden: rates !== null && rates.n < SMALL_SAMPLE_THRESHOLD,
      };
    }),
    "max",
    { digits: 0 },
  );
}

// 今節の展示はセルの先頭に出す前走の展示タイム（低いほど良い、2桁）で比べる
function bestMeetExhibitionOf(sortedPlayers, meetTrendByRacer) {
  const meetExhibitionPrevOf = (p) => {
    if (!p.racerId || !p.motorNumber) return null;
    const trend = (meetTrendByRacer[p.racerId] ?? []).filter(
      (e) => e.exhibitionTime !== null,
    );
    return trend.length === 0 ? null : trend[trend.length - 1].exhibitionTime;
  };
  return bestOf(
    sortedPlayers.map((p) => ({
      boat: p.number,
      value: meetExhibitionPrevOf(p),
    })),
    "min",
    { digits: 2 },
  );
}

export function buildExtraRows({
  t,
  raceId,
  sortedPlayers,
  scopedStatsByRacer,
  meetTrendByRacer,
  meetOriginalRows,
}) {
  const bestExhibitionTopRate = bestExhibitionTopRateOf(
    sortedPlayers,
    scopedStatsByRacer,
    raceId,
  );
  const bestMeetExhibition = bestMeetExhibitionOf(
    sortedPlayers,
    meetTrendByRacer,
  );
  return [
    {
      key: "exhibitionTopRate",
      label: t("beforeInfo.rowExhibitionTopRate"),
      shortLabel: t("beforeInfo.rowExhibitionTopRateShort"),
      tab: null,
      // 金枠はセル全体ではなく1着率の値だけに付ける（2連対・3連対は比べていない）
      best: null,
      render: (p) =>
        renderExhibitionTopRateCell({
          p,
          t,
          raceId,
          scopedStatsByRacer,
          bestExhibitionTopRate,
        }),
    },
    {
      key: "meetExhibitionTrend",
      label: t("beforeInfo.rowMeetExhibition"),
      shortLabel: t("beforeInfo.rowMeetExhibitionShort"),
      tab: null,
      // 金枠はセル全体ではなく前走の値だけに付ける。セルごとだと平均まで太字の
      // 金枠に入り、平均でも最良と読まれた（PR #1193 ファン評価1周目）
      best: null,
      render: (p) =>
        renderMeetExhibitionCell({
          p,
          t,
          meetTrendByRacer,
          bestMeetExhibition,
        }),
    },
    // 今節のオリジナル展示（BOA-473）。展示タイムの前走・平均と同じ形で、
    // 一周・半周ラップ・まわり足・直線も出す。**そのレースの展示が発表される前でも
    // 読める**のがこの行の役割（「展示情報」表のオリジナル展示は発走30〜10分前まで出ない）。
    // 取れた種別のぶんだけ行を作り、096未適用・未取得のときは行ごと出さない
    ...meetOriginalRows,
  ];
}

/**
 * 展示タイムの行のすぐ下に、モーターとボートの号機・2連率の行を差し込む（オーナー 2026-12-25）。
 * 行はデータ出走表と同じ定義（値・号機・名前・札が同じ）。2つの効き目を一度に見るためで、食い違いの印は付けない（stat-findings.md）
 */
export function withEquipmentRows({ rows, t, players, analysis }) {
  const equipment = buildMotorRow(
    buildRowContext({ t, players, analysis, pending: analysis.pending }),
  ).map((row) => ({
    ...row,
    // 名の下の期間・出所の札。データ出走表と同じく、モーターの広い画面の名には「（過去90日）」があるので札は狭い幅だけ
    periodNote:
      row.note ?? (row.key === "motor" ? t("dataTable.periodPast90") : null),
    periodNoteNarrowOnly: row.note ? row.noteNarrowOnly : true,
    // 「モーター2連率（公式・節の時点）」は1行だと 768px で表が 68px はみ出すので、行名を折れるようにする
    wrapLabel: true,
  }));
  const at = rows.findIndex((row) => row.key === "exhibition") + 1;
  return at === 0
    ? [...rows, ...equipment]
    : [...rows.slice(0, at), ...equipment, ...rows.slice(at)];
}
