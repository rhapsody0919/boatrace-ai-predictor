import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import VenueGrid from "../race/VenueGrid";
import { useNowHHMM } from "../../hooks/useNowHHMM";
import { getRaces } from "../../services/scheduleQueries";
import { findNextRace } from "../../utils/raceListDisplay";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { parseRaceId } from "../../pure/raceId.js";
import { getTodayJST } from "../../utils/dateUtils";

/** 今日の開催（トップの24会場の一覧と同じ取り。getRaces は同じ鍵をまとめる）。失敗を「今日の開催は無い」にしない */
function useTodayVenues() {
  const [state, setState] = useState({ status: "loading", data: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getRaces().then(
      (result) => {
        if (!alive) return;
        if (!result?.success || !result.data) throw new Error("今日のレースを取得できなかった");
        setState({ status: "ready", data: result.data });
      },
      (error) => {
        console.error("レースボードの会場の選びの取得に失敗:", error);
        if (alive) setState({ status: "failed", data: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  return { ...state, retry: () => { setState({ status: "loading", data: [] }); setAttempt((n) => n + 1); } };
}

const pad2 = (n) => String(n).padStart(2, "0");
const raceIdOf = (date, venueCode, raceNo) => `${date}-${pad2(venueCode)}-${pad2(raceNo)}`;

/** 会場を押したら、その場の「次に締切る R」（全部済んでいれば最後の R）を開く */
function venueLinkOf(venues, date, nowHHMM) {
  const byCode = new Map(venues.map((v) => [Number(v.placeCd), v]));
  return (code) => {
    const races = [...(byCode.get(Number(code))?.races ?? [])].sort((a, b) => a.raceNo - b.raceNo);
    const pick = findNextRace(races, nowHHMM) ?? races.at(-1);
    return pick ? `/my?race=${raceIdOf(date, code, pick.raceNo)}` : null;
  };
}

/**
 * 見るレースを選ぶ所（オーナー 2026-12-16「ドロップダウンではなく、トップページと同じようにマップで選べたほうが良い」）。
 * 会場はトップの24会場の一覧（VenueGrid、開催の無い場は押せない）、R は選んだ場の R を並べた札（締切の時刻つき、締切済・中止に印）。
 * 会場の札を押すとその場の次の R が開く。開いた後は会場の一覧を畳み、R の札は出したままにする
 */
export default function MyRacePicker({ raceId }) {
  const { t } = useTranslation();
  const today = getTodayJST();
  const nowHHMM = useNowHHMM(true);
  const { status, data, retry } = useTodayVenues();
  const open = raceId ? parseRaceId(raceId) : null;
  if (status === "failed") return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-part-loading" aria-hidden="true" />;
  if (data.length === 0) return <p className="my-race-head__none" data-testid="my-race-pick">{t("myBoard.race.pickNone")}</p>;
  const venue = open?.date === today ? data.find((v) => Number(v.placeCd) === open.venueCode) : null;
  const races = [...(venue?.races ?? [])].sort((a, b) => a.raceNo - b.raceNo);
  const grid = (
    <VenueGrid venuesData={data} getVenueLink={venueLinkOf(data, today, nowHHMM)} nowHHMM={nowHHMM} linkClosed={false} />
  );
  return (
    <div className="my-race-pick" data-testid="my-race-pick">
      {races.length > 0 && (
        <ul className="my-race-pick__races" aria-label={t("myBoard.race.pickRace")}>
          {races.map((r) => {
            const id = raceIdOf(today, venue.placeCd, r.raceNo);
            const time = String(r.startTime ?? "").slice(0, 5);
            const mark = isRaceCancelled(r) ? t("myBoard.race.pickCancelled") : time && time <= nowHHMM ? t("myBoard.race.pickClosed") : "";
            return (
              <li key={id}>
                <Link className={`my-race-pick__race${mark ? " my-race-pick__race--past" : ""}`} to={`/my?race=${id}`} state={{ myEntry: "my_page" }}
                  aria-current={id === raceId ? "page" : undefined}>
                  <b>{r.raceNo}R</b>
                  <span>{`${time}${mark}`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {open ? (
        <details className="my-race-pick__venues">
          <summary>{t("myBoard.race.pickVenue")}</summary>
          {grid}
        </details>
      ) : grid}
    </div>
  );
}
