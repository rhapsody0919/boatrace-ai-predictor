import { useEffect, useState } from "react";
import TermHintButton from "./TermHintButton.jsx";
import InlineFetchError from "../InlineFetchError";
import { getAllVenuesTechniqueBoard } from "../../services/venueQueries3.js";
import { OFFICIAL_TECHNIQUE_ORDER } from "../../utils/techniqueColors";
import BoatBadge from "./BoatBadge";
import { isRaceBeforeTodayJST } from "../../utils/dateUtils";
import { translateTechnique } from "./raceIndicators";
import Course1LossCard from "./Course1LossCard";
import NigashiCard from "./NigashiCard";
import NigeSimulationCard from "./NigeSimulationCard";
import {
  aggregateTechniqueDistribution,
  computeTechniqueAsOf,
} from "./RaceWakuInfoTabData";

// 艇番は表・一覧の正の丸（BoatBadge、M 規則4）。選んだ札は共通の印 .ind-selected-chip（本文色の外側の線、M 規則3）。
// 前は選んだ札だけ札全体を艇の色で塗り、艇番の丸を反対の白黒にしていた（BOA-693・BOA-703）
function BoatChip({ player, active, onFocusBoat }) {
  const p = player;
  return (
    <button
      type="button"
      className={`rwit-boat-chip${active ? " is-active ind-selected-chip" : ""}`}
      onClick={() => onFocusBoat(p.number)}
      aria-pressed={active}
    >
      <BoatBadge n={p.number} size="sm" className="rwit-boat-chip-num" />
      <span className="rwit-boat-chip-name" translate="no">
        {p.name?.replace(/\s+/g, "")}
      </span>
    </button>
  );
}

export function BoatChipRow({ t, players, selectedNumber, onFocusBoat }) {
  return (
    <div
      className="rwit-chip-row"
      role="group"
      aria-label={t("wakuInfo.boatLabel")}
    >
      {players.map((p) => (
        <BoatChip
          key={p.number}
          player={p}
          active={selectedNumber === p.number}
          onFocusBoat={onFocusBoat}
        />
      ))}
    </div>
  );
}

// 比べる相手: 全国24会場の同じ直近90日の1着の決まり手の割合（venue_technique_period_stats の90日、母数は1着の数で会場の棒と同じ単位。
// verify-waku-technique-national.js）。undefined＝取得中、null＝取得の失敗、値＝全国の表（M2、オーナー承認 2026-12-11）
function useNationalTechnique90() {
  const [board, setBoard] = useState(undefined);
  useEffect(() => {
    let cancelled = false;
    getAllVenuesTechniqueBoard(OFFICIAL_TECHNIQUE_ORDER, 90)
      .then((data) => {
        if (!cancelled) setBoard(data);
      })
      .catch((err) => {
        console.error("決まり手傾向の全国の取得に失敗:", err?.message ?? String(err));
        if (!cancelled) setBoard(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return board;
}

// 全国の集計の期間（最後の日から遡って90日、両端を含む）。会場の行の最後の日のうち最も新しい日を使う
function nationalPeriod(board) {
  const to = board?.venues
    .map((v) => v.periodTo)
    .filter(Boolean)
    .sort()
    .at(-1);
  if (!to) return null;
  const from = new Date(`${to}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 89);
  const slash = (d) => d.replaceAll("-", "/");
  return {
    start: slash(from.toISOString().slice(0, 10)),
    end: slash(to),
    n: board.national.n.toLocaleString("ja-JP"),
  };
}

function TechniqueBars({ t, distribution, nationalRates }) {
  return (
    <div className="rwit-bars">
      {distribution.map(({ technique, percentage }) => {
        const national = nationalRates?.[technique];
        return (
          <div key={technique} className="rwit-tech-row">
            <span className="rwit-tech-label">
              {translateTechnique(t, technique)}
            </span>
            <span className="rwit-bar-track rwit-bar-track--marked">
              {/* 最小の幅は px（%で下限を付けると、小さい値で全国の線を覆い上下が逆に見える） */}
              <span
                className="rwit-bar-fill rwit-bar-fill-neutral rwit-bar-fill--min-px"
                style={{ width: `${Math.min(100, percentage)}%` }}
              />
              {/* 全国の割合の目印（行は増やさない）。位置にも塗りと同じ px の下限 */}
              {national != null && (
                <span
                  className="rwit-bar-national"
                  data-testid="kimarite-national-line"
                  style={{ left: `max(3px, ${Math.min(100, national)}%)` }}
                />
              )}
            </span>
            <span className="rwit-value">
              {percentage.toFixed(1)}%
              {national != null && (
                <small className="rwit-national-value">
                  {t("wakuInfo.kimariteNational", { pct: national.toFixed(1) })}
                </small>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function TechniqueCard({ t, techniqueStats, distribution, asOf }) {
  const national = useNationalTechnique90();
  const period = nationalPeriod(national);
  return (
    <div className="rwit-card">
      <h3 className="rwit-card-title">
        {t("wakuInfo.kimariteTitle")}
        {period && (
          <TermHintButton
            termKey="kimariteNational"
            period={t("wakuInfo.kimariteNationalPeriod", period)}
          />
        )}
      </h3>
      {/* 全国の線が取れないときは、線だけ黙って消さずに失敗を出す */}
      {national === null && (
        <InlineFetchError message={t("wakuInfo.kimariteNationalError")} />
      )}
      {asOf && (
        <p className="rwit-as-of">
          {t("wakuInfo.venueStatsLatestNote")}
          <TermHintButton
            termKey="wakuVenueStats"
            period={t("wakuInfo.venueStatsPeriod", asOf)}
          />
        </p>
      )}
      {/* 割合の母数（1着の決まり手が付いたレースの数）を出す（plan.md §14、G1 束3） */}
      {distribution.length > 0 && (
        <p className="rwit-as-of">
          {t("wakuInfo.kimariteTotal", {
            n: distribution
              .reduce((sum, d) => sum + d.count, 0)
              .toLocaleString("ja-JP"),
          })}
          {national?.national && (
            <span className="rwit-national-legend">
              <span className="rwit-national-legend-mark" aria-hidden="true" />
              {t("wakuInfo.kimariteNationalLegend")}
            </span>
          )}
        </p>
      )}
      {distribution.length === 0 ? (
        <p className="rwit-empty">
          {techniqueStats === undefined
            ? t("wakuInfo.loading")
            : t("wakuInfo.noData")}
        </p>
      ) : (
        <TechniqueBars
          t={t}
          distribution={distribution}
          nationalRates={national?.national.rates}
        />
      )}
      <p className="rwit-caveat">{t("wakuInfo.kimariteCaveat")}</p>
    </div>
  );
}

// PC（1200px 以上）は逃げの棒と決まり手の棒を横に並べる（BOA-881）
export function LowerCards({
  t,
  raceId,
  players,
  scopedBefore,
  periodAnchor,
  sixBoatPeriod,
  nigeRows,
  techniqueStats,
}) {
  // 1号艇の選手（欠場・出走表が無く登番が取れないときはカードを出さない、BOA-1331）
  const course1Player =
    players.find((p) => Number(p.number) === 1 && p.racerId != null) ?? null;
  const course2Player =
    players.find((p) => Number(p.number) === 2 && p.racerId != null) ?? null;
  const raceIsPast = isRaceBeforeTodayJST(raceId);
  return (
    <div className="race-split">
      <div className="race-split__main">
        {/* 1号艇の選手本人の1コースでの まくられ・差され（BOA-1331、spec §1.8）。選んだ艇・6艇の表の期間とは独立 */}
        <Course1LossCard
          player={course1Player}
          records={course1Player ? scopedBefore[course1Player.racerId] : null}
          now={periodAnchor}
          sixBoatPeriod={sixBoatPeriod}
          raceDate={raceId?.slice(0, 10)}
        />
        {/* 逃げシミュレーション（FR-6）。会場のコース単位の指標で、選手の選択とは独立 */}
        <NigeSimulationCard rows={nigeRows} asOfToday={raceIsPast} />
      </div>
      <div className="race-split__side">
        {/* 2号艇の選手本人の、進入2コースで1コースの艇に逃げられた走（逃し率、オーナー 2026-11-25）。右の列の上に置く: PC の下の段は3列（e2e の layout が3枚を固定）、スマホでは逃げのカードの直後に来る */}
        <NigashiCard
          player={course2Player}
          records={course2Player ? scopedBefore[course2Player.racerId] : null}
          now={periodAnchor}
          raceDate={raceId?.slice(0, 10)}
        />
        <TechniqueCard
          t={t}
          techniqueStats={techniqueStats}
          distribution={aggregateTechniqueDistribution(techniqueStats?.data)}
          asOf={computeTechniqueAsOf(raceIsPast, techniqueStats)}
        />
      </div>
    </div>
  );
}
