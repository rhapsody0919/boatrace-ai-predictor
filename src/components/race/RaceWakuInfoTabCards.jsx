import TermHintButton from "./TermHintButton.jsx";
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

function TechniqueBars({ t, distribution }) {
  return (
    <div className="rwit-bars">
      {distribution.map(({ technique, percentage }) => (
        <div key={technique} className="rwit-tech-row">
          <span className="rwit-tech-label">
            {translateTechnique(t, technique)}
          </span>
          <span className="rwit-bar-track">
            <span
              className="rwit-bar-fill rwit-bar-fill-neutral"
              style={{
                width: `${Math.max(2, Math.min(100, percentage))}%`,
              }}
            />
          </span>
          <span className="rwit-value">{percentage.toFixed(1)}%</span>
        </div>
      ))}
    </div>
  );
}

export function TechniqueCard({ t, techniqueStats, distribution, asOf }) {
  return (
    <div className="rwit-card">
      <h3 className="rwit-card-title">{t("wakuInfo.kimariteTitle")}</h3>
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
        </p>
      )}
      {distribution.length === 0 ? (
        <p className="rwit-empty">
          {techniqueStats === undefined
            ? t("wakuInfo.loading")
            : t("wakuInfo.noData")}
        </p>
      ) : (
        <TechniqueBars t={t} distribution={distribution} />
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
