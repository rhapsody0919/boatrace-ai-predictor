import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import NigeSimulationCard from "../race/NigeSimulationCard";
import { getNigeSimulation } from "../../services/venueQueries3.js";
import { useMyRaceEntry } from "../../hooks/useMyRaceEntry.js";
import { isRaceBeforeTodayJST } from "../../utils/dateUtils";
import "./MyRaceRaceCards.css";

/** 会場ごとの取得の箱。venueCode とセットで持ち、別の会場の結果を混ぜない（undefined＝取得中、null＝失敗） */
function useNigeRows(venueCode, attempt) {
  const [state, setState] = useState({ venueCode: null, rows: undefined });
  useEffect(() => {
    let alive = true;
    if (!venueCode) return undefined;
    getNigeSimulation(venueCode).then(
      (rows) => alive && setState({ venueCode, rows }),
      (error) => {
        console.error("逃げシミュレーション取得エラー:", error?.message ?? String(error));
        if (alive) setState({ venueCode, rows: null });
      },
    );
    return () => {
      alive = false;
    };
  }, [venueCode, attempt]);
  return state.venueCode === venueCode ? state.rows : undefined;
}

/**
 * /my のレースボード「逃げシミュレーション」（myRace.nigeSimulation。候補 C2）。元は枠別情報タブの NigeSimulationCard。
 * 主語はレースで、そのレースの会場の集計（nige_second_by_course）を引く。会場の集計が無い・権限なしは元のカードと同じく何も出さない
 */
export default function MyRaceNigeSim({ raceId }) {
  const { venueCode, loading, failed } = useMyRaceEntry(raceId);
  const [attempt, setAttempt] = useState(0);
  const rows = useNigeRows(venueCode, attempt);
  if (failed || rows === null) return <InlineFetchError onRetry={failed ? () => window.location.reload() : () => setAttempt((n) => n + 1)} />;
  // レースが見つからない（会場が分からない）ときは待たせず空にする
  if (rows === undefined) return loading || venueCode ? <div className="my-race-card my-part-loading" aria-busy="true" /> : null;
  return (
    <div className="my-race-card" data-testid="my-race-nige-sim">
      <NigeSimulationCard rows={rows} asOfToday={isRaceBeforeTodayJST(raceId)} />
    </div>
  );
}
