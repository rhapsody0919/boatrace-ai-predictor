/**
 * RaceBeforeInfoTab の展示タイム棒グラフのカード。
 * RaceBeforeInfoTab.jsx から移しただけ（出力は変えない）。
 */
import { useTranslation } from "react-i18next";
import LazyChart from "../LazyChart";
import { useMinWidth } from "../../hooks/useMinWidth";
import { toNumber } from "./raceIndicators";
import { bestOf } from "../../utils/bestOf";

const loadExhibitionBarChart = () => import("./ExhibitionBarChart");

// 展示タイム棒グラフ用データ（艇番順、未取得艇はnullのままバーを描かない）
function buildExhibitionChartData(sortedPlayers, exhibitionTime, t) {
  const exhibitionByBoat = new Map(
    (exhibitionTime ?? []).map((r) => [r.boat_number, r]),
  );
  return sortedPlayers.map((p) => {
    const row = exhibitionByBoat.get(p.number);
    return {
      boat: p.number,
      name: t("analysis.boatN", { n: p.number }),
      time: row?.exhibition_time != null ? toNumber(row.exhibition_time) : null,
    };
  });
}

function buildExhibitionLeadData(exhibitionChartData) {
  // 展示タイムは**小さいほど速い**のに、素の値で棒を立てると
  // 「棒が高い＝いい」と読まれる（一番高い棒が実は一番遅い艇）。
  // 2026-09-27のファン視点レビューで実害として挙がったので、
  // 棒の長さを「最も遅い艇との差」にして**長いほど速い**に直した。
  // 数字は各棒の上に実タイムを出すので、読み取れる情報は減らない。
  const exhibitionTimes = exhibitionChartData
    .map((d) => d.time)
    .filter((v) => v !== null);
  const slowestExhibition =
    exhibitionTimes.length > 0 ? Math.max(...exhibitionTimes) : null;
  // 最速の艇（同値は全部、表示の2桁で比べる。全艇同値なら無し）に「最速」の印と
  // 金枠を付ける。棒は艇色のまま、良し悪しは値のラベルで示す（race-detail-ui-unify R4・FR-5）
  const fastestBoats = bestOf(
    exhibitionChartData.map((d) => ({ boat: d.boat, value: d.time })),
    "min",
    { digits: 2 },
  );
  const exhibitionLeadData = exhibitionChartData.map((d) => ({
    ...d,
    // 最も遅い艇は差が0で棒が消えるため、最小の下駄（0.01秒相当）を履かせる。
    // ラベルは実タイムなので数字は歪まない
    lead: d.time === null ? null : slowestExhibition - d.time + 0.01,
    timeLabel: d.time === null ? "" : d.time.toFixed(2),
  }));
  return { exhibitionLeadData, fastestBoats };
}

// 棒の上の値ラベル。最速の艇だけ金の薄い塗り＋枠（.ind-best と同じトークン）と太字、
// その上に「最速」の文字を重ねる。SVG なので CSS のクラスでなく属性で描く。
// 小さい字（「最速」・軸の艇名）は PC（1200px 以上）で 13px（オーナー承認 2026-12-09 の字の段）、スマホは 11px のまま。
// PC は字が大きい分、「最速」を 2px 上げ、図の上の余白も広げる（値の枠と詰まらず、図の上端で切れない。visual-designer 12/13）
const makeExhibitionLabelRenderer =
  (exhibitionLeadData, fastestBoats, t, pc) =>
  ({ x, y, width, index }) => {
    const d = exhibitionLeadData[index];
    if (!d || !d.timeLabel) return null;
    const cx = x + width / 2;
    const fastest = fastestBoats.has(d.boat);
    return (
      <g className={fastest ? "rbi-exhibition-fastest" : undefined}>
        {fastest && (
          <rect
            x={cx - 23}
            y={y - 22}
            width={46}
            height={19}
            rx={3}
            fill="var(--ind-best-bg)"
            stroke="var(--ind-best-ring)"
          />
        )}
        {/* recharts の既定のラベルと同じクラスを付ける（e2e の BOA-613 がこれで探す） */}
        <text
          className="recharts-label"
          x={cx}
          y={y - 8}
          textAnchor="middle"
          fontSize={13}
          fontWeight={fastest ? 700 : 400}
          fill="var(--text-primary)"
        >
          {d.timeLabel}
        </text>
        {fastest && (
          <text
            x={cx}
            y={y - (pc ? 28 : 26)}
            textAnchor="middle"
            fontSize={pc ? 13 : 11}
            fontWeight={700}
            fill="var(--brand-accent-primary)"
          >
            {t("beforeInfo.exhibitionFastestMark")}
          </text>
        )}
      </g>
    );
  };

export default function RaceBeforeInfoTabChart({ sortedPlayers, analysis }) {
  const { t } = useTranslation();
  const pc = useMinWidth(1200);
  const exhibitionChartData = buildExhibitionChartData(
    sortedPlayers,
    analysis.exhibitionTime,
    t,
  );
  const hasExhibitionChartData = exhibitionChartData.some(
    (d) => d.time !== null,
  );
  const { exhibitionLeadData, fastestBoats } =
    buildExhibitionLeadData(exhibitionChartData);
  const renderExhibitionLabel = makeExhibitionLabelRenderer(
    exhibitionLeadData,
    fastestBoats,
    t,
    pc,
  );
  return (
    <section className="rbi-card rbi-chart-card">
      <h3 className="rbi-heading">
        {t("beforeInfo.exhibitionChartTitle")}
        {analysis.loading && (
          <span className="drt-loading-chip">{t("dataTable.loading")}</span>
        )}
      </h3>
      {hasExhibitionChartData ? (
        <>
          <LazyChart
            load={loadExhibitionBarChart}
            height={220}
            message={t("beforeInfo.exhibitionChartError")}
            t={t}
            exhibitionLeadData={exhibitionLeadData}
            renderExhibitionLabel={renderExhibitionLabel}
            pc={pc}
          />
          <p className="rbi-chart-note">
            {t("beforeInfo.exhibitionChartNote")}
          </p>
        </>
      ) : (
        <p className="rbi-empty">{t("beforeInfo.exhibitionChartEmpty")}</p>
      )}
    </section>
  );
}
