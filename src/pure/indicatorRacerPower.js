/**
 * 指標の定義: 大分類「選手の力」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は catalog.md）。
 * 1つの指標＝1つの定義。画面・AI 用コピーは行の計算・最良の判定・書き方を自前で持たず、この定義を通す。
 *
 * 今の定義は、データ出走表の3行（全国勝率・当地勝率・全国2連率）を見た目を変えずに移した物（段1の最初）。
 * 値はどれも公式の出走表の列（players、src/services の取得そのまま）。
 */
import { toNumber } from "./raceIndicatorText.js";

// 勝率の 0.00 は「走っていない」とみなし、値も棒も出さない（分析ツールの出走表と同じ扱い。部品化 T-29、オーナー 2026-12-07）。
// 出走表に当地・期の出走数が無いので、F・L・失格だけで 0 点の選手も「—」になる（6着でも点が付くので、それ以外で走れば 0 にならない）
const rateOrNone = (raw) => {
  const n = toNumber(raw);
  return n === 0 ? null : n;
};

/** players（6艇）から艇番ごとの { value, n, hidden } を作る。出走表の値なので母数は持たない */
const perBoatFromPlayers = (players, pick) =>
  new Map(
    (players ?? []).map((p) => [
      p.number,
      { value: toNumber(pick(p)), n: null, hidden: false },
    ]),
  );

export const RACER_POWER_INDICATORS = [
  {
    id: "racer.winRate.official",
    family: "F-001",
    category: "racerPower",
    kind: "official",
    subject: "racer",
    scenes: ["race", "racer"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowWinRate",
      short: "review.cols.winRate",
      hint: "winRate",
    },
    sources: ["players"],
    window: "公式の出走表（節の初日の月を含む6か月、今節を含まない。公式の期ではない）",
    format: "formatWinRate",
    compare: { direction: "max", digits: 2, minN: null, gold: "verified" },
    select: ({ players }) =>
      perBoatFromPlayers(players, (p) => rateOrNone(p.winRate)),
    detailTab: null,
    adornment: "gradeBadge",
  },
  {
    id: "racer.localWinRate.official",
    family: "F-002",
    category: "racerPower",
    kind: "official",
    subject: "racer",
    scenes: ["race"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowLocalWinRate",
      short: "review.cols.localWinRate",
      hint: "localWinRate",
    },
    sources: ["players"],
    window: "公式の出走表（当地）",
    format: "formatWinRate",
    compare: { direction: "max", digits: 2, minN: null, gold: "verified" },
    select: ({ players }) =>
      perBoatFromPlayers(players, (p) => rateOrNone(p.localWinRate)),
    detailTab: "racecard",
    adornment: null,
  },
  {
    id: "racer.twoRate.official",
    family: "F-003",
    category: "racerPower",
    kind: "official",
    subject: "racer",
    scenes: ["race", "racer"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowTwoRate",
      short: "review.cols.twoRate",
      hint: "twoRate",
    },
    sources: ["players"],
    window: "公式の出走表（節の初日の月を含む6か月、今節を含まない。公式の期ではない）",
    format: "rateParts",
    compare: { direction: "max", digits: 1, minN: null, gold: "verified" },
    select: ({ players }) => perBoatFromPlayers(players, (p) => p.global2Rate),
    detailTab: "racecard",
    adornment: null,
  },
  {
    id: "racer.form.winRateDelta90d",
    family: "F-010",
    category: "racerPower",
    kind: "aggregate",
    subject: "racer",
    scenes: ["race"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowForm",
      short: "review.cols.form",
      hint: "form",
    },
    sources: ["race.racerForm"],
    window: "全国勝率の約90日前との差",
    format: "fixed",
    compare: { direction: "max", digits: 2, minN: null, gold: "rejected" },
    // 上がった艇（Δ > 0）の中の最良だけを強調する。全員が下がっているときに「下がり方が最も小さい艇」へ
    // 金枠を付けると、赤（悪い）の値に金（最良）が重なる（R1・R2）。上がっていない艇は hidden
    select: ({ analysis }) =>
      new Map(
        (analysis?.racerForm ?? []).map((r) => [
          r.boat_number,
          { value: toNumber(r.delta), n: null, hidden: !(r.delta > 0) },
        ]),
      ),
    detailTab: "racer",
    adornment: "trendArrow",
  },
  {
    id: "racer.winReturnRate.waku180d",
    family: "F-013",
    category: "racerPower",
    kind: "aggregate",
    subject: "racer",
    scenes: ["race"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowReturnRate",
      short: "review.cols.returnRate",
      hint: "returnRate",
    },
    sources: ["race.returnRate"],
    window: "過去180日・同じ艇番で出走したレースの単勝回収率",
    format: "rateParts",
    compare: { direction: "max", digits: 0, minN: null, gold: "rejected" },
    // 走数0の艇は値を持たない（比べない）
    select: ({ analysis }) =>
      new Map(
        (analysis?.returnRate ?? []).map((r) => [
          r.boat_number,
          {
            value: r.sample_count > 0 ? toNumber(r.win_return_rate) : null,
            n: r.sample_count ?? null,
            hidden: false,
          },
        ]),
      ),
    detailTab: "returnrate",
    adornment: null,
  },
];
