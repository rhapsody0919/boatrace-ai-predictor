import { useTranslation } from "react-i18next";
import SixBoatCourseTableRow from "./SixBoatCourseTableRow";
import TermHintButton from "./TermHintButton";
import { buildSixBoatLocalRows } from "../../pure/sixBoatCourseStats.js";
import { useMinWidth } from "../../hooks/useMinWidth";
import "./SixBoatCourseTable.css";

// 注を箱の外へ出す幅。RaceWakuInfoTabPc.css の2列の切り替えと同じ
const PC_MIN = 1200;

const slash = (date) => date.replaceAll("-", "/");
const SIX_BOAT_PERIODS = ["recent3", "local"];

const periodRange = (isLocal, baseline) => {
  if (isLocal) {
    const { from, to } = baseline?.venue ?? {};
    return from && to ? { from: slash(from), to: slash(to) } : null;
  }
  const terms = baseline?.terms ?? [];
  return terms.length > 0
    ? { from: slash(terms[0].calc_from), to: slash(terms.at(-1).calc_to) }
    : null;
};

// 棒の読み方の「?」。頭に集計期間（切り替えの横の範囲と同じ、M2・12/3 の決定）。当地は色を付けないので出さない
const diffHintOf = (isLocal, range, text) =>
  !isLocal && (
    <TermHintButton
      termKey="sixBoatCourseDiffBar"
      period={range ? text("periodRange", range) : undefined}
    />
  );

// /my の部品: 指標の名前（列の見出し・切り替えのボタン）。平均ST は期別の推移と同じ訳
const METRIC_COL = { winRate: "colWin", top2Rate: "colTop2", top3Rate: "colTop3" };

const TAP = { minHeight: 44 };

function MetricSwitch({ metrics, metric, onMetric, text }) {
  const { t } = useTranslation();
  return (
    <div className="six-boat-course-period">
      {metrics.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={metric === key}
          className={`rwit-chip${metric === key ? " is-active" : ""}`}
          style={TAP}
          onClick={() => onMetric(key)}
        >
          {key === "avgSt" ? t("raceCard.periodLines.avgSt") : text(METRIC_COL[key])}
        </button>
      ))}
    </div>
  );
}

function PeriodSwitch({ period, onPeriodChange, range, text, hideLocal = false, tall = false }) {
  return (
    <div
      className="six-boat-course-period"
      role="group"
      aria-label={text("periodLabel")}
    >
      {SIX_BOAT_PERIODS.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={period === key}
          // 平均ST は当地の行を持たないので、チップは残して押せなくする（並びが跳ばない）
          disabled={hideLocal && key === "local"}
          className={`rwit-chip${period === key ? " is-active" : ""}`}
          style={tall ? TAP : undefined}
          onClick={() => onPeriodChange(key)}
        >
          {text(key === "local" ? "periodLocal" : "periodRecent3")}
        </button>
      ))}
      {range && (
        <span className="six-boat-course-range">
          {text("periodRange", range)}
        </span>
      )}
    </div>
  );
}

// 描く行と状態。当地の行は選手ごとの当社データ（scopedBefore）から作り、直近3期の取得を待たない（取得中・失敗は行ごとに出す）。
// 直近3期の取得（会場の平均を含む）が済んでいなければ、平均と差は「—」のまま
function useCourseRows({ stats, players, venueCode, scopedBefore, periodAnchor, isLocal }) {
  const { status, rows, baseline } = stats;
  const localRows = () =>
    buildSixBoatLocalRows({ players, scopedByRacer: scopedBefore, venueCode, now: periodAnchor, baseline });
  return {
    status: isLocal ? "ready" : status,
    rows: isLocal ? localRows() : rows,
    range: periodRange(isLocal, baseline),
  };
}

// 表の見出し。only があれば指標1つの列（/my の部品）
function CourseHead({ only, isLocal, range, diffTitle, text }) {
  const { t } = useTranslation();
  const metricKey = only === "avgSt" ? "colAvgSt" : METRIC_COL[only];
  const keys = only
    ? ["colBoat", metricKey, "colEntries"]
    : ["colBoat", "colWin", "colTop2", "colTop3", "colEntries"];
  return (
    <thead>
      <tr>
        {keys.map((key) => (
          <th
            key={key}
            scope="col"
            // 1着率の列は基準と比べる棒を入れるので広く取る（意味づけ 2026-11-26）
            style={key === "colWin" ? { width: only ? "48%" : "34%" } : undefined}
          >
            {key === "colAvgSt" ? t("raceCard.periodLines.avgSt") : text(key)}
            {key === "colWin" && (
              <small className="six-boat-course-diff-head">
                {diffTitle}
                {/* 棒の読み方は「?」の中（plan.md §14、オーナー 2026-11-28）。当地は色を付けないので noteLocal のまま */}
                {diffHintOf(isLocal, range, text)}
              </small>
            )}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/**
 * stats: useSixBoatCourseStats の戻り値（直近3期の行と平均。親の RaceWakuInfoTab が1艇ずつの表と共有する）。
 * period は親（PredictionPanel）の state。タブを移っても選んだ期間を保つ（BOA-1294）。
 * 当地の行は scopedBefore（レースより前の当社データ、選手ごと。undefined＝取得中・null＝失敗）から作る。
 * only・metrics・onMetric・embedded は /my の部品用（指標1つ・切り替え・題と副題なしで行は選べない）
 */
// /my の部品の注。当地は少ない進入も率を出すので、「10走未満は率も出しません」の無い文を使う
const embeddedNoteKeys = (embedded, isLocal) => {
  if (!embedded) return undefined;
  return [isLocal ? "noteSampleLocal" : "noteSample"];
};

// 表と注（取得中・失敗・できた）
function CourseBody({ status, rows, range, diffTitle, text, isLocal, players, focusedBoat, onFocusBoat, only, notes }) {
  const { t } = useTranslation();
  if (status === "loading") return <p className="rwit-loading">{t("wakuInfo.loading")}</p>;
  if (status === "error") return <p role="alert">{text("fetchError")}</p>;
  return (
    <>
      <table>
        <CourseHead only={only} isLocal={isLocal} range={range} diffTitle={diffTitle} text={text} />
        <tbody>
          {rows.map((row) => (
            <SixBoatCourseTableRow
              key={row.boat}
              row={row}
              player={players.find((p) => Number(p.number) === row.boat)}
              text={text}
              diffTitle={diffTitle}
              isLocal={isLocal}
              focusedBoat={focusedBoat}
              onFocusBoat={onFocusBoat}
              only={only}
            />
          ))}
        </tbody>
      </table>
      {notes}
    </>
  );
}

// 題・副題と切り替え。embedded（/my の部品）は題を出さない（部品の枠が題）
function CourseControls({ embedded, metrics, only, onMetric, period, onPeriodChange, range, text }) {
  return (
    <>
      {!embedded && <h3>{text("title")}</h3>}
      {!embedded && <p>{text("sub")}</p>}
      {metrics && <MetricSwitch metrics={metrics} metric={only} onMetric={onMetric} text={text} />}
      <PeriodSwitch
        period={period}
        onPeriodChange={onPeriodChange}
        hideLocal={only === "avgSt"}
        tall={embedded}
        range={range}
        text={text}
      />
    </>
  );
}

/**
 * stats: useSixBoatCourseStats の戻り値（直近3期の行と平均。親の RaceWakuInfoTab が1艇ずつの表と共有する）。
 * period は親（PredictionPanel）の state。タブを移っても選んだ期間を保つ（BOA-1294）。
 * 当地の行は scopedBefore（レースより前の当社データ、選手ごと。undefined＝取得中・null＝失敗）から作る。
 * only・metrics・onMetric・embedded は /my の部品用（指標1つ・切り替え・題と副題なしで行は選べない）
 */
export default function SixBoatCourseTable(props) {
  const { period = "recent3", embedded = false, only = null } = props;
  const { t } = useTranslation();
  // PC（1200px 以上）は注を貼り付く箱の外へ出す（SixBoatCourseNotesPc が2列の下に置く）。/my の部品（embedded）は箱が無いので表の下に出す
  const notesOutside = useMinWidth(PC_MIN) && !embedded;
  // 平均ST は直近3期だけ（当地の行は ST を持たない）。当地の選びが残っていても直近3期で描く
  const isLocal = period === "local" && only !== "avgSt";
  const text = (key, options) => t(`wakuInfo.sixBoat.${key}`, options);
  const { status, rows, range } = useCourseRows({ ...props, isLocal });
  // /my の部品は行を選べないので「行を選ぶと…」の注（notePeriod・noteLocal）は出さず、少ない進入の注だけ。平均ST は率でないので注なし
  const showNotes = !notesOutside && !(embedded && only === "avgSt");
  const notes = showNotes ? <SixBoatCourseNotes period={period} keys={embeddedNoteKeys(embedded, isLocal)} /> : null;
  return (
    <section className={`six-boat-course${embedded ? " is-embedded" : ""}`}>
      <CourseControls {...props} embedded={embedded} period={isLocal ? "local" : "recent3"} range={range} text={text} />
      <CourseBody
        {...props}
        status={status} rows={rows} range={range} diffTitle={text(isLocal ? "colDiffLocal" : "colDiff")}
        text={text} isLocal={isLocal} notes={notes}
      />
    </section>
  );
}

/**
 * 6艇表の下の注。PC（1200px 以上）は表が画面に貼り付く箱の中で、注まで入れると箱の中だけ動く量が増えるので、
 * 箱の外（2列の下）に置く。中身は1199px 以下と同じ
 */
export function SixBoatCourseNotes({ period = "recent3", keys: only }) {
  const { t } = useTranslation();
  const keys =
    only ?? (period === "local" ? ["noteLocal", "noteSample"] : ["noteSample", "notePeriod"]);
  return (
    <div className="six-boat-course-notes">
      {keys.map((key) => (
        <p key={key}>
          {t(`wakuInfo.sixBoat.${key}`)}
          {/* 閾値・操作の案内・差の定義は「?」へ（オーナー 2026-12-15）。骨子は注に残す */}
          <TermHintButton
            termKey={`sixBoat.${key}`}
            explanation={t(`wakuInfo.sixBoat.${key === "noteSampleLocal" ? "noteSample" : key}More`)}
          />
        </p>
      ))}
    </div>
  );
}

/** PC（1200px 以上）だけ、枠別タブの2列の下に置く注（RaceWakuInfoTabPc.css の .rwit-six-notes）。1199px 以下は表の中に出す */
export function SixBoatCourseNotesPc({ period }) {
  const isPc = useMinWidth(PC_MIN);
  if (!isPc) return null;
  return (
    <div className="rwit-six-notes">
      <SixBoatCourseNotes period={period} />
    </div>
  );
}
