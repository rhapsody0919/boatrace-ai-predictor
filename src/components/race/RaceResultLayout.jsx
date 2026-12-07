/**
 * 結果タブの段の並べ方（pc-zero、オーナー承認 2026-12-05）と、払戻・水面傾向のセル。
 * 着順・隊形のセルは RaceResult.jsx（読み込み中の骨組み・注記と一緒に置く）
 */
import VenueDaySummaryCard from "./VenueDaySummaryCard";
import { RaceResultPayoutSection } from "./RaceResultPayoutSection";
import PastRateLayerGate from "./pastRate/PastRateLayerGate";
import PastRateReview from "./pastRate/PastRateReview";
import { getDeadlineDate } from "../../utils/raceDeadlineStatus";
import { PayoutRowsTable } from "./RaceResultPayoutRows";

// 2段の囲み。1199px 以下は囲みが無いのと同じ（display: contents）で、中身は main → side の順に縦に並ぶ。
// fit は pc-zero の型（主＝中身の幅、対＝残り・下限 320px。RaceTabs.css の .race-split--fit）
function Split({ main, side, fit = false }) {
  return (
    <div className={fit ? "race-split race-split--fit" : "race-split"}>
      <div className="race-split__main">{main}</div>
      <div className="race-split__side">{side}</div>
    </div>
  );
}

export function PayoutCell({
  payoutInfo,
  raceId,
  raceStartTime,
  isNoRace,
  decision,
  t,
}) {
  const { payoutRowsToShow, partialVoid, hasFinalOddsPopularity } = payoutInfo;
  return (
    <>
      {payoutRowsToShow && (
        <RaceResultPayoutSection
          payoutRows={payoutRowsToShow}
          partialVoid={partialVoid}
          hasFinalOddsPopularity={hasFinalOddsPopularity}
          t={t}
        >
          <PayoutRowsTable rows={payoutRowsToShow} t={t} />
        </RaceResultPayoutSection>
      )}
      {/* 過去に発生した割合を見る の振り返り（BOA-635 spec FR-4）。不成立のレースでは出さない */}
      {raceId && !isNoRace && (
        <PastRateLayerGate raceId={raceId}>
          {(layer) => (
            <PastRateReview
              layer={layer}
              raceId={raceId}
              deadline={getDeadlineDate(raceId, raceStartTime)}
              decision={decision}
            />
          )}
        </PastRateLayerGate>
      )}
    </>
  );
}

// この日の水面傾向（phase a FR-5 / BOA-222）。払戻が無い過去データでも出すため、払戻の条件の外に置く
export function WaterCell({ parsedRaceId, raceId }) {
  if (!parsedRaceId) return null;
  return (
    <VenueDaySummaryCard
      venueCode={parsedRaceId.venueCode}
      date={parsedRaceId.date}
      raceId={raceId}
    />
  );
}

// 1200px 以上は pc-zero の割り付け（オーナー承認 2026-12-05）: 左の列に 着順 → 隊形、右の列に 払戻 → 水面傾向。
// 2段の格子にすると行の高さがそろい、短い方の下に空きが市松に出る（visual-designer 2026-12-06）ので、
// 左右の列を独立に積む。1199px 以下は今の縦の順（隊形 → 着順 → 払戻 → 水面傾向）のまま DOM も変えない
export function ResultBody({ pc, rank, formation, payout, water }) {
  if (pc) {
    return (
      <Split
        fit
        main={
          <>
            {rank}
            {formation}
          </>
        }
        side={
          <>
            {payout}
            {water}
          </>
        }
      />
    );
  }
  return (
    <>
      <Split main={formation} side={rank} />
      <Split main={payout} side={water} />
    </>
  );
}
