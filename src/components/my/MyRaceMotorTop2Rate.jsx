import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import MotorGenerationTrend from "../analysis/MotorGenerationTrend.jsx";
import TermHintButton from "../race/TermHintButton";
import { useMotorGenerationRuns, generationMotorsOf } from "../../hooks/useMotorGenerationRuns.js";
import { getRaceEntriesDetail } from "../../services/raceQueries3.js";
import { MOTOR_RATE_MIN_RUNS } from "../../pure/motorGenerationTrend.js";
import { parseRaceId } from "../../pure/raceId.js";
import "./MyRaceMotorTop2Rate.css";

const METRIC = "top2Rate";

/** 6艇の号機（boat_number・motor_number）を取る。失敗は state に持ち、「号機なし」にしない */
function useRaceMotors(raceId) {
  const [state, setState] = useState({ raceId: null, status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getRaceEntriesDetail(raceId).then(
      (rows) => alive && setState({ raceId, status: "ok", rows: rows ?? [] }),
      (error) => {
        console.error("モーター2連率の部品の出走表の取得に失敗:", error);
        if (alive) setState({ raceId, status: "error", rows: [] });
      },
    );
    return () => {
      alive = false;
    };
  }, [raceId, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  return state.raceId === raceId ? { ...state, retry } : { status: "loading", rows: [], retry };
}

/**
 * /my レースボードの「モーター2連率の推移（公式の累積）」の中身（race-board.md §3）。
 * 取りと図はモーター情報タブの推移と同じ（useMotorGenerationRuns・MotorGenerationTrend＝MotorTrendChart）。
 * 今の世代（そのレースの日以前の最新の入れ替えの後）の中の、節ごとの公式の累積。20走（MOTOR_RATE_MIN_RUNS）から描く
 */
export default function MyRaceMotorTop2Rate({ raceId }) {
  const { t } = useTranslation();
  const parsed = parseRaceId(raceId);
  const entries = useRaceMotors(raceId);
  const gen = useMotorGenerationRuns(parsed?.venueCode ?? null, generationMotorsOf(entries.rows), raceId, entries.status === "ok");
  if (!parsed) return null;
  if (entries.status === "error") return <InlineFetchError onRetry={entries.retry} />;
  if (entries.status === "ok" && generationMotorsOf(entries.rows).length === 0) {
    return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.motor.noMotor")}</p>;
  }
  const loading = entries.status === "loading" ? { status: "loading", data: null } : gen;
  return (
    <div className="my-race-motor-top2" data-testid="my-race-motor-top2">
      <div className="trc-head mtc-head">
        <span className="mtc-tag">{t(`analysis.motor.genTrend.tag.${METRIC}`)}</span>
        <TermHintButton
          termKey="motorGenTrendRate2"
          values={{ n: MOTOR_RATE_MIN_RUNS, metric: t(`analysis.motor.genTrend.metric.${METRIC}`) }}
          period={t("analysis.motor.genTrend.periodRate", { metric: t(`analysis.motor.genTrend.metric.${METRIC}`) })}
        />
      </div>
      <MotorGenerationTrend gen={loading} venueCode={parsed.venueCode} raceId={raceId} rows={entries.rows} metric={METRIC} onShowNow={null} />
    </div>
  );
}
