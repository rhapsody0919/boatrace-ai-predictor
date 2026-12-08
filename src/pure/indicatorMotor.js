/**
 * 指標の定義: 大分類「機力（モーター・ボート）」（ADR-0108、設計 docs/design/indicator-parts/plan.md §3、族は catalog.md）。
 * 今の定義は、データ出走表のモーターの行を見た目を変えずに移した物（段1）。
 * 未使用の新モーター・交換直後の「—」と注記は、今は見せ方の層（raceIndicatorsRowDefs.jsx）に残す
 * （判定 src/utils/motorUsage.js を src/pure から読めないため）。
 */
import { toNumber } from "./raceIndicatorText.js";

/**
 * 艇の2連率の出所。自社の再計算は当日以降の行（rate_source "recalc"）で、窓の中の走が1以上のときだけ。
 * ほか（過去のレース・窓の走0・取れない）は出走表の公式の値（節の時点）。定義の統一 §1.3（値と名前を同じ所から）
 * @returns {"own"|"official"}
 */
export function motorRateSource(row) {
  return row?.rate_source === "recalc" && row.sample_count > 0 ? "own" : "official";
}

// 6艇の2連率と出所。自社の値が無い艇は公式の値（select は2つの定義で同じ）
function selectMotorRates({ players, analysis }) {
  const byBoat = new Map((analysis?.motor ?? []).map((r) => [r.boat_number, r]));
  return new Map(
    (players ?? []).map((p) => {
      const row = byBoat.get(p.number);
      // 値は今までどおり（行の値は自社の値か、取れないとき公式の値に差し替え済み。raceMotorBreakdown.js）
      const value = toNumber(row?.motor_2rate ?? p.motor2Rate);
      return [p.number, { value, n: null, hidden: false, source: motorRateSource(row) }];
    }),
  );
}

/** 値のある艇が全部公式の値か（行の名前を「公式・節の時点」にする）。値が1つも無ければ false */
export function allMotorOfficial(values) {
  const shown = [...values.values()].filter((v) => v.value !== null);
  return shown.length > 0 && shown.every((v) => v.source === "official");
}

/** 値のある艇に、公式の値と自社の値の両方があるか（当日のレースで窓の走が無い艇だけ公式、など） */
export function mixedMotorSources(values) {
  const shown = [...values.values()].filter((v) => v.value !== null);
  return shown.some((v) => v.source === "official") && shown.some((v) => v.source !== "official");
}

export const MOTOR_INDICATORS = [
  {
    id: "motor.twoRate.last90d",
    family: "F-042",
    category: "motor",
    kind: "aggregate",
    subject: "motor",
    scenes: ["race"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowMotor",
      short: "review.cols.motor",
      hint: "motor",
    },
    // 自社の過去90日の再計算（getRaceMotorBreakdown）。窓の走が0の艇は公式の値で、source で分かる
    // （行の全艇が公式なら motor.twoRate.official の名前。定義の統一 §1.3）
    sources: ["race.motor", "players"],
    window: "過去90日（自社の再計算。窓の走が0の艇は公式の値）",
    format: "rateParts",
    compare: { direction: "max", digits: 1, minN: null, gold: "verified" },
    select: selectMotorRates,
    detailTab: "motor",
    adornment: "motorPowerLink",
  },
  {
    // 公式の出走表のモーター2連率（入れ替えから節の初日までの累計）。過去のレースと、自社の値が取れない行（F-041）
    id: "motor.twoRate.official",
    family: "F-041",
    category: "motor",
    kind: "official",
    subject: "motor",
    scenes: ["race"],
    shape: "perBoat",
    text: {
      label: "dataTable.rowMotorOfficial",
      short: "review.cols.motor",
      hint: "motorOfficial",
    },
    sources: ["race.motor", "players"],
    window: "公式（入れ替えから節の初日まで）",
    format: "rateParts",
    compare: { direction: "max", digits: 1, minN: null, gold: "rejected" },
    select: selectMotorRates,
    detailTab: "motor",
    adornment: "motorPowerLink",
  },
];
