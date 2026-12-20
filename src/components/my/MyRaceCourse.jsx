/**
 * /my のレースボードの部品 myRace.course.*（枠別・コース別。design.md §1・§8 の6）。
 * 元は /races の枠別情報の6艇表（src/components/race/SixBoatCourseTable.jsx）。指標を1つに絞って（only）出し、
 * 切り替え（metrics・onMetric）は呼び手が選びを持つ。行は選べない（選んだ艇を受ける先が /my に無い）。
 * 当地の成績は選手ごとの履歴が要るので、「当地」を押した時に初めて取る。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import SixBoatCourseTable from "../race/SixBoatCourseTable.jsx";
import { useScopedRacerFetch, periodAnchorOf } from "../race/RaceWakuInfoTabData.jsx";
import { useDatePredictions } from "../../hooks/useDatePredictions";
import { useSixBoatCourseStats } from "../../hooks/useSixBoatCourseStats";
import { recordsBeforeRace } from "../../pure/basicInfoStats.js";
import { parseRaceId } from "../../pure/raceId.js";

const beforeRace = (scopedByRacer, raceId) =>
  Object.fromEntries(
    Object.entries(scopedByRacer).map(([id, records]) => [id, recordsBeforeRace(records, raceId)]),
  );

function Loaded({ raceId, race, only, metrics, onMetric }) {
  const players = [...race.players].sort((a, b) => a.number - b.number);
  const [period, setPeriod] = useState("recent3");
  const [scopedByRacer, setScopedByRacer] = useState({});
  const stats = useSixBoatCourseStats({ raceDate: raceId.slice(0, 10), venueCode: race.venueCode, players });
  useScopedRacerFetch(period === "local" ? players.map((p) => p.racerId ?? "").join(",") : "", setScopedByRacer);
  return (
    <SixBoatCourseTable
      embedded
      stats={stats}
      players={players}
      venueCode={race.venueCode}
      scopedBefore={beforeRace(scopedByRacer, raceId)}
      periodAnchor={periodAnchorOf(raceId)}
      period={period}
      onPeriodChange={setPeriod}
      only={only}
      metrics={metrics}
      onMetric={onMetric}
    />
  );
}

/** only: 指標1つ（winRate・top2Rate・top3Rate・avgSt）。metrics を渡すと切り替えを出す（その時の only は呼び手の選び） */
export default function MyRaceCourse({ raceId, only, metrics = null, onMetric = null }) {
  const { t } = useTranslation();
  const parsed = parseRaceId(raceId);
  const { races, loading, error } = useDatePredictions(parsed?.date);
  const race = races.find((r) => r.raceId === raceId);
  if (!parsed) return null;
  if (error && !race) return <InlineFetchError onRetry={() => window.location.reload()} />;
  if (!race?.players?.length) {
    return <p className="rcpl-note">{t(loading ? "basicInfo.loading" : "myBoard.race.none")}</p>;
  }
  return <Loaded raceId={raceId} race={race} only={only} metrics={metrics} onMetric={onMetric} />;
}
