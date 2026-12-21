/**
 * /my のレースボードの部品 myRace.period.winRate・top2Rate・avgSt（期別の勝率・2連率・平均ST、race-board.md §3 R2）。
 * 6艇の公式の期ごとの全国勝率の線は、ミニ出走表と同じ src/components/race/RaceCardPeriodLines.jsx（線・凡例・押した期の値は
 * src/components/common/TrendLegend.jsx）。指標は props の only で1つに固定する（既定は勝率）。期はそのレースの日より前に終わった直近5期だけ
 * （periodColumns が periodsEndedBefore で絞る。過去のレースに後の期を混ぜない）。
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import RaceCardPeriodLines from "../race/RaceCardPeriodLines.jsx";
import { parseRaceId } from "../../pure/raceId.js";
import { getRaceEntryRacers } from "../../services/raceQueries4.js";
import "../race/RaceCardDataTable.css";

// 取得の結果は問い合わせの鍵と一緒に持つ。鍵が今と違えば読み込み中
function useEntryRacers(raceId) {
  const [attempt, setAttempt] = useState(0);
  const key = `${raceId}|${attempt}`;
  const [state, setState] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    getRaceEntryRacers(raceId).then(
      (players) => alive && setState({ key, players }),
      (error) => {
        console.error("レースボードの出走表の取得に失敗:", error);
        if (alive) setState({ key, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [raceId, key]);
  return {
    ...(state.key === key ? state : {}),
    retry: () => setAttempt((a) => a + 1),
  };
}

// only: 期別の指標（winRate・top2Rate・avgSt）。指標1つが1部品（race-board.md §3）。
// only が null なら切り替えを出し、選びは metric・onMetric で呼び手が持つ（期別の推移、design.md §1）
export default function MyRacePeriodWinRate({ raceId, only = "winRate", metric = null, onMetric = null, metrics }) {
  const { t } = useTranslation();
  const { players, failed, retry } = useEntryRacers(raceId);
  const parsed = parseRaceId(raceId);
  if (!parsed) return null;
  if (failed) return <InlineFetchError onRetry={retry} />;
  if (!players) return <p className="rcpl-note">{t("basicInfo.loading")}</p>;
  if (players.length === 0)
    return (
      <p className="rcpl-note">{t("myBoard.race.none")}</p>
    );
  return (
    <RaceCardPeriodLines
      players={players}
      raceDate={parsed.date}
      only={only}
      metric={metric}
      onMetric={onMetric}
      metrics={metrics}
    />
  );
}
