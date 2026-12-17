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

function PeriodSwitch({ period, onPeriodChange, range, text }) {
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
          className={`rwit-chip${period === key ? " is-active" : ""}`}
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

/**
 * stats: useSixBoatCourseStats の戻り値（直近3期の行と平均。親の RaceWakuInfoTab が1艇ずつの表と共有する）。
 * period は親（PredictionPanel）の state。タブを移っても選んだ期間を保つ（BOA-1294）。
 * 当地の行は scopedBefore（レースより前の当社データ、選手ごと。undefined＝取得中・null＝失敗）から作る。
 */
export default function SixBoatCourseTable({
  stats,
  players,
  venueCode,
  scopedBefore,
  periodAnchor,
  period = "recent3",
  onPeriodChange,
  focusedBoat,
  onFocusBoat,
}) {
  const { t } = useTranslation();
  // PC（1200px 以上）は注を貼り付く箱の外へ出す（SixBoatCourseNotesPc が2列の下に置く）
  const notesOutside = useMinWidth(PC_MIN);
  const { status: recentStatus, rows: recentRows, baseline } = stats;
  const isLocal = period === "local";
  const text = (key, options) => t(`wakuInfo.sixBoat.${key}`, options);
  // 当地の行は選手ごとの当社データ（scopedBefore）から作り、直近3期の取得を待たない（取得中・失敗は行ごとに出す）。
  // 直近3期の取得（会場の平均を含む）が済んでいなければ、平均と差は「—」のまま
  const status = isLocal ? "ready" : recentStatus;
  const rows = isLocal
    ? buildSixBoatLocalRows({
        players,
        scopedByRacer: scopedBefore,
        venueCode,
        now: periodAnchor,
        baseline,
      })
    : recentRows;
  const range = periodRange(isLocal, baseline);
  const diffTitle = text(isLocal ? "colDiffLocal" : "colDiff");
  return (
    <section className="six-boat-course">
      <h3>{text("title")}</h3>
      <p>{text("sub")}</p>
      <PeriodSwitch
        period={period}
        onPeriodChange={onPeriodChange}
        range={range}
        text={text}
      />
      {status === "loading" ? (
        <p className="rwit-loading">{t("wakuInfo.loading")}</p>
      ) : status === "error" ? (
        <p role="alert">{text("fetchError")}</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                {["colBoat", "colWin", "colTop2", "colTop3", "colEntries"].map(
                  (key) => (
                    <th
                      key={key}
                      scope="col"
                      // 1着率の列は基準と比べる棒を入れるので広く取る（意味づけ 2026-11-26）
                      style={key === "colWin" ? { width: "34%" } : undefined}
                    >
                      {text(key)}
                      {key === "colWin" && (
                        <small className="six-boat-course-diff-head">
                          {diffTitle}
                          {/* 棒の読み方は「?」の中（plan.md §14、オーナー 2026-11-28）。当地は色を付けないので noteLocal のまま */}
                          {diffHintOf(isLocal, range, text)}
                        </small>
                      )}
                    </th>
                  ),
                )}
              </tr>
            </thead>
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
                />
              ))}
            </tbody>
          </table>
          {!notesOutside && <SixBoatCourseNotes period={period} />}
        </>
      )}
    </section>
  );
}

/**
 * 6艇表の下の注。PC（1200px 以上）は表が画面に貼り付く箱の中で、注まで入れると箱の中だけ動く量が増えるので、
 * 箱の外（2列の下）に置く。中身は1199px 以下と同じ
 */
export function SixBoatCourseNotes({ period = "recent3" }) {
  const { t } = useTranslation();
  const keys =
    period === "local" ? ["noteLocal", "noteSample"] : ["noteSample", "notePeriod"];
  return (
    <div className="six-boat-course-notes">
      {keys.map((key) => (
        <p key={key}>
          {t(`wakuInfo.sixBoat.${key}`)}
          {/* 閾値・操作の案内・差の定義は「?」へ（オーナー 2026-12-15）。骨子は注に残す */}
          <TermHintButton
            termKey={`sixBoat.${key}`}
            explanation={t(`wakuInfo.sixBoat.${key}More`)}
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
