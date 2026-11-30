import { courseWins } from "../../../utils/assistSummary";
import { periodColumns } from "../../../pure/racerWinRateSteps.js";
import InlineFetchError from "../../InlineFetchError";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { Dt, Val } from "./BoatDeepDiveParts";
import SeriesRow from "./BoatDeepDiveSeries";
import {
  CourseRow,
  StRow,
  PretestRow,
  TechniqueRow,
  ExhRow,
  FlyingRow,
} from "./BoatDeepDiveRows";

// 文言はここに置く（thinkingAssistCopy.js は大きさの上限に当たっている）。見出しと値を2行に分ける（375px で括弧が割れた）
const periodsLabel = (n) => `直近${n}期（左が古い）`;
const PERIODS_FAILED = "直近の期の勝率を読み込めなかった";

/** 全国勝率の下に添える公式の期別成績の勝率（R-202、左が古い）。基本情報の直近5期の表（R-10）と同じ並び。
 * 値だけを並べ、上がった・下がったの色・▲▼は付けない（plan §14）。取り込み前の期は periodColumns が外す */
function NatWinPeriods({ periods, racerId, raceId }) {
  if (periods?.status === "error")
    return (
      <InlineFetchError
        message={PERIODS_FAILED}
        onRetry={periods.retry}
      />
    );
  if (periods?.status !== "ready") return null;
  const cols = periodColumns(
    periods.data,
    Number(racerId),
    (raceId ?? "").slice(0, 10),
  );
  if (!cols || !cols.some((c) => c.starts !== null)) return null;
  return (
    <div className="ta-note ta-num">
      <div>{periodsLabel(cols.length)}</div>
      <div>
        {cols
          .map((c) => (c.winRate === null ? "—" : c.winRate.toFixed(2)))
          .join("・")}
      </div>
    </div>
  );
}

/** 数字の一覧（dl）。艇の成績・コース・ST・今節の点・モーター・展示・F */
export default function DeepKv({
  boat,
  racer,
  venue,
  raceId,
  today,
  post,
  finalRound,
  round,
  runs,
  meet,
  technique,
  pretest,
  course,
  courseAssumed,
  periods,
  onMetric,
  runsOpen,
  setRunsOpen,
}) {
  const i = boat - 1;
  const recent = today?.items?.recent_win30?.values?.[i];
  const seriesPos = today?.items?.series_score?.positions?.[i]?.[0] ?? null;
  const cw = meet ? courseWins(runs.data, raceId, course) : null;
  return (
    <dl className="ta-kv">
      <Dt term={C.factNames.nat_win} />
      <dd>
        <Val metric="nat_win" racer={racer} onMetric={onMetric} />
        <NatWinPeriods
          periods={periods}
          racerId={racer.racerId}
          raceId={raceId}
        />
      </dd>
      <Dt term={C.factNames.loc_win} />
      <dd>
        <Val metric="loc_win" racer={racer} onMetric={onMetric} />
      </dd>
      {recent != null && (
        <>
          <Dt term={C.factNames.recent_win30} />
          <dd className="ta-num">{(recent * 100).toFixed(1)}%</dd>
        </>
      )}
      <CourseRow
        course={course}
        courseAssumed={courseAssumed}
        cw={cw}
        runs={runs}
      />
      <StRow
        racer={racer}
        today={today}
        cst={today?.course_st}
        i={i}
        venue={venue}
        onMetric={onMetric}
      />
      <SeriesRow
        boat={boat}
        racer={racer}
        venue={venue}
        raceId={raceId}
        round={round}
        finalRound={finalRound}
        seriesPos={seriesPos}
        meet={meet}
        runs={runs}
        runsOpen={runsOpen}
        setRunsOpen={setRunsOpen}
        onMetric={onMetric}
      />
      <Dt term={C.factNames.motor_2} />
      <dd>
        <Val metric="motor_2" racer={racer} onMetric={onMetric} />
      </dd>
      <PretestRow pretest={pretest} />
      <TechniqueRow technique={technique} />
      <ExhRow post={post} racer={racer} onMetric={onMetric} />
      <FlyingRow racer={racer} boat={boat} />
    </dl>
  );
}
