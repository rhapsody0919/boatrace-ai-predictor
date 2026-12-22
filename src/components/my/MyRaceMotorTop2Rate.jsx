import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import MotorGenerationTrend from "../analysis/MotorGenerationTrend.jsx";
import TermHintButton from "../race/TermHintButton";
import { useMotorGenerationRuns, generationMotorsOf } from "../../hooks/useMotorGenerationRuns.js";
import { getRaceEntriesDetail } from "../../services/raceQueries3.js";
import { MOTOR_RATE_MIN_RUNS } from "../../pure/motorGenerationTrend.js";
import { parseRaceId } from "../../pure/raceId.js";
import "../race/RaceCardDataTable.css";
import "./MyRaceMotorTop2Rate.css";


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
// metric: top2Rate（既定）・top3Rate。指標1つが1部品。metrics と onMetric を渡すと切り替えを出し、選び（metric）は呼び手が持つ
export default function MyRaceMotorTop2Rate({ raceId, metric = "top2Rate", metrics = null, onMetric = null }) {
  const METRIC = metric;
  const { t } = useTranslation();
  const parsed = parseRaceId(raceId);
  const entries = useRaceMotors(raceId);
  const motors = generationMotorsOf(entries.rows);
  // 号機が0基の間は取らない（鍵が「号機0番」の取得になる）
  const gen = useMotorGenerationRuns(parsed?.venueCode ?? null, motors, raceId, entries.status === "ok" && motors.length > 0);
  // 号機のそろわない艇番（race-board.md §3「欠けた艇番を札に書く」）
  const have = new Set(entries.rows.filter((r) => Number.isInteger(r.motor_number)).map((r) => r.boat_number));
  const missing = [1, 2, 3, 4, 5, 6].filter((b) => !have.has(b));
  if (!parsed) return null;
  if (entries.status === "error") return <InlineFetchError onRetry={entries.retry} />;
  if (entries.status === "ok" && motors.length === 0) {
    return <p className="my-dashboard__placeholder">{t("myBoard.raceBody.motor.noMotor")}</p>;
  }
  const loading = entries.status === "loading" ? { status: "loading", data: null } : gen;
  return (
    <div className="my-race-motor-top2" data-testid={METRIC === "top3Rate" ? "my-race-motor-top3" : "my-race-motor-top2"}>
      {metrics && (
        <div className="rcpl-switch">
          {metrics.map((k) => (
            <button key={k} type="button" className="rcpl-chip" aria-pressed={METRIC === k} onClick={() => onMetric(k)}>
              {t(`analysis.motor.genTrend.metric.${k}`)}
            </button>
          ))}
        </div>
      )}
      <div className="trc-head mtc-head">
        {/* 切り替えのときは、どちらの率かを札にも書く（保存で前の選びが残るので、チップの色だけに頼らせない。ファン評価 P2） */}
        <span className="mtc-tag">{metrics ? `${t(`analysis.motor.genTrend.metric.${METRIC}`)} ` : ""}{t(`analysis.motor.genTrend.tag.${METRIC}`)}</span>
        <TermHintButton
          termKey={METRIC === "top3Rate" ? "motorGenTrendRate3" : "motorGenTrendRate2"}
          values={{ n: MOTOR_RATE_MIN_RUNS, metric: t(`analysis.motor.genTrend.metric.${METRIC}`) }}
          period={t("analysis.motor.genTrend.periodRate", { metric: t(`analysis.motor.genTrend.metric.${METRIC}`) })}
        />
      </div>
      {entries.status === "ok" && missing.length > 0 && (
        <p className="trc-note" data-testid="my-race-motor-missing">{t("myBoard.raceBody.motor.missing", { boats: missing.join("・") })}</p>
      )}
      <MotorGenerationTrend gen={loading} venueCode={parsed.venueCode} raceId={raceId} rows={entries.rows} metric={METRIC} onShowNow={null} fit />
    </div>
  );
}
