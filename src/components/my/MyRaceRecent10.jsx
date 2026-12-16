import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import BoatBadge from "../race/BoatBadge";
import { RecentRunsDetail, RecentRunsRankCell } from "../race/RecentRunsBarParts";
import { recentRunsBefore } from "../../pure/myRaceRecent10.js";
import { parseRaceId } from "../../pure/raceId.js";
import { getPredictions } from "../../services/predictionQueries2.js";
import { getRacerScopedRaceStats } from "../../services/racerQueries2.js";
import "../race/RecentRunsBar.css";
import "../race/WakuRecentRunsSixBoats.css";
import "./MyRaceRecent10.css";

const COUNT = 10;
const monthDay = (raceId) => `${Number(raceId.slice(5, 7))}/${Number(raceId.slice(8, 10))}`;

/** そのレースの6艇（艇番・名前・選手番号）。その日の予測（light、レースの札と同じ鍵のキャッシュ）から取る */
function useRacePlayers(raceId, attempt) {
  const [state, setState] = useState({ raceId: null, status: "loading", players: [] });
  useEffect(() => {
    let alive = true;
    const date = parseRaceId(raceId)?.date;
    getPredictions(date, { light: true }).then(
      (data) => {
        if (!alive) return;
        if (data?.fetchFailed) return setState({ raceId, status: "failed", players: [] });
        const race = (data?.races ?? []).find((r) => r.raceId === raceId);
        setState({ raceId, status: "ready", players: [...(race?.players ?? [])].sort((a, b) => a.number - b.number) });
      },
      (error) => {
        console.error("直近10走の選手の取得に失敗:", error);
        if (alive) setState({ raceId, status: "failed", players: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [raceId, attempt]);
  return state.raceId === raceId ? state : { status: "loading", players: [] };
}

/** 6人の出走履歴（選手番号 → 行の配列。undefined＝取得中、null＝失敗）。ほかのタブと同じ withCache を共有する */
function useRacerRuns(racerIdsKey, attempt) {
  const [byRacer, setByRacer] = useState({});
  useEffect(() => {
    let alive = true;
    racerIdsKey.split(",").filter(Boolean).forEach((id) => {
      getRacerScopedRaceStats(Number(id)).then(
        (rows) => alive && setByRacer((prev) => ({ ...prev, [id]: rows })),
        (error) => {
          console.error("直近10走の出走履歴の取得に失敗:", error?.message ?? String(error));
          if (alive) setByRacer((prev) => ({ ...prev, [id]: null }));
        },
      );
    });
    return () => {
      alive = false;
    };
  }, [racerIdsKey, attempt]);
  return byRacer;
}

/**
 * /my のレースボード「直近10走の着順」（race-board.md §3 `myRace.recent10`）: 6人の直近10走の着順を升で並べる。
 * このレースより前の走だけ（左が古い）。10走に満たなければある分だけ。升を押すと、その走の日・場・R・進入・着順・ST を下に1行で出す
 */
export default function MyRaceRecent10({ raceId }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(null);
  const { status, players } = useRacePlayers(raceId, attempt);
  const racerIdsKey = players.map((p) => p.racerId).filter(Boolean).join(",");
  const byRacer = useRacerRuns(racerIdsKey, attempt);
  const retry = () => setAttempt((n) => n + 1);
  if (status === "failed" || Object.values(byRacer).some((v) => v === null)) return <InlineFetchError onRetry={retry} />;
  if (status === "loading") return <div className="my-recent10 my-recent10--loading my-part-loading" aria-hidden="true" />;
  if (players.length === 0) return <p className="my-recent10__note" data-testid="my-race-recent10">{t("myBoard.raceBody.recent10.empty")}</p>;
  const rows = players.map((p) => {
    const records = p.racerId ? byRacer[p.racerId] : [];
    return { player: p, runs: Array.isArray(records) ? recentRunsBefore(records, raceId, COUNT) : undefined };
  });
  const selectedRun = selected ? rows.find((r) => r.player.number === selected.boat)?.runs?.find((r) => r.raceId === selected.raceId) : null;
  return (
    <div className="my-recent10 wrrs" data-testid="my-race-recent10">
      <p className="my-recent10__note">{t("myBoard.raceBody.recent10.scope")}</p>
      <div className="wrrs-axis" aria-hidden="true">
        <span />
        <span className="wrrs-axis-line">
          <span>{t("recentRuns.older")}</span>
          <span>{t("recentRuns.newer")}</span>
        </span>
        <span />
      </div>
      <div className="wrrs-grid">
        {rows.map(({ player, runs }) => (
          <div className="wrrs-row" key={player.number} data-boat={player.number}>
            <span className="wrrs-who">
              <BoatBadge n={player.number} size="sm" />
              <span className="wrrs-name" translate="no">{player.name?.replace(/\s+/g, "")}</span>
            </span>
            <span className="wrrs-cells">
              {runs === undefined ? (
                <span className="wrrs-loading">{t("wakuInfo.loading")}</span>
              ) : (
                <>
                  {Array.from({ length: Math.max(0, COUNT - runs.length) }, (_, i) => <span key={`pad-${i}`} className="wrrs-cell is-empty" aria-hidden="true" />)}
                  {runs.map((run) => {
                    const on = selected?.boat === player.number && selected?.raceId === run.raceId;
                    return (
                      <RecentRunsRankCell key={run.raceId} r={run} className={`wrrs-cell${on ? " is-selected ind-selected" : ""}`}
                        aria-pressed={on} data-race-id={run.raceId} onClick={() => setSelected(on ? null : { boat: player.number, raceId: run.raceId })} />
                    );
                  })}
                </>
              )}
            </span>
            <span className="wrrs-n">{runs?.length > 0 && t("wakuInfo.sixBoatRecent.since", { date: monthDay(runs[0].raceId) })}</span>
          </div>
        ))}
      </div>
      {selectedRun ? (
        <div className="wrrs-detail">
          <BoatBadge n={selected.boat} size="sm" />
          <RecentRunsDetail selected={selectedRun} />
        </div>
      ) : (
        <p className="wrrs-hint">{t("wakuInfo.sixBoatRecent.hint")}</p>
      )}
    </div>
  );
}
