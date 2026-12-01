import { Link } from "react-router-dom";
import BoatBadge from "../race/BoatBadge";
import RateBars from "./RateBars";
import { formatReturnRate } from "./RacerBoatReturnRateChartLogic";

// 100円ずつ買い続けて、払戻の合計が買った額と同じになる回収率
const BREAK_EVEN_PCT = 100;

// RateBars の行。金枠・緑は付けない（G4 T-23。サンプル17走の 106% にも付いていた。plan.md §14: 値・母数・比べる相手を出し、
// 偶然の幅を見ない判定の色を付けない）。率が null（サンプル0）の行も艇の並びのまま残し、棒を描かずに noData を出す
const barRows = (breakdown, rateKey) =>
  breakdown.map((row) => ({ key: row.boat_number, row, pct: row[rateKey], den: row.sample_count }));

// 単勝・複勝の回収率を6艇の横の棒で並べる（G4 T-23）。比べる相手は 100%（買った額と同じ）の点線。
// 目盛りは 0〜200% に固定し、超えた棒は右端で切る（少ない走数の1回の大穴で目盛りが伸び、ほかの艇の棒がつぶれないように。
// 単勝と複勝の2つの図も同じ目盛りになる）
export default function RacerBoatReturnRateChartTable({ breakdown, t }) {
  const label = ({ row }) => (
    <>
      <BoatBadge n={row.boat_number} size="sm" />
      <Link to={`/racer/${row.racer_id}`} translate="no">
        {row.player_name?.replace(/\s+/g, "")}
      </Link>
    </>
  );
  const common = {
    refPct: BREAK_EVEN_PCT,
    // 100% は目盛りの文字と同じ位置なので、点線の下の文字を重ねない
    refTick: "",
    refLabel: t("analysis.returnRate.breakEvenLine"),
    countLabel: (r) => t("analysis.returnRate.sampleOf", { den: r.den }),
    scaleMax: 200,
    step: 100,
    format: (v) => formatReturnRate(v, t("analysis.noData")),
    labelWidth: "7rem",
    named: true,
    fixedScale: true,
  };
  const rowsOf = (key) =>
    barRows(breakdown, key).map((r) => ({ ...r, label: label(r) }));
  return (
    <div className="rb-pair">
      <RateBars
        title={t("analysis.returnRate.winReturnHeader")}
        rows={rowsOf("win_return_rate")}
        {...common}
      />
      <RateBars
        title={t("analysis.returnRate.placeReturnHeader")}
        rows={rowsOf("place_return_rate")}
        {...common}
      />
    </div>
  );
}
