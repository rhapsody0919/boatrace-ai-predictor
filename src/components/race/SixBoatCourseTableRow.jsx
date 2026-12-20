import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import CompareBar from "../dataDisplay/CompareBar";
import { courseRowDir } from "../../pure/sixBoatCourseStats.js";
import { formatSigned } from "../../pure/dataFormat.js";

const rate = (value) => (value == null ? "—" : value.toFixed(1));
// 10走未満（reliability "none"）は率を出さない（spec §1.2）。直近3期は純関数が null にしているが、
// 当地の行は1艇ずつの表と同じ率を持つので、ここで外す。/my の部品（loose）は一覧の決まりに合わせ、
// 少ない進入も走数つき・灰の字で率を出す（オーナーの決まり。差は出さない＝diff は null のまま）
const shown = (row, key, loose = false) => (row.reliability === "none" && !loose ? null : row[key]);

function PendingCell({ reliability, text, span = 4 }) {
  const { t } = useTranslation();
  if (reliability === "loading") {
    return (
      <td colSpan={span} className="six-boat-course-pending rwit-loading">
        {t("wakuInfo.loading")}
      </td>
    );
  }
  return (
    <td colSpan={span} className="six-boat-course-pending">
      — <small>{text("localFetchError")}</small>
    </td>
  );
}

// 想定コースへの進入が0走の行。率の3列を1つにまとめて理由を文で書き、進入の列は「0」（期別成績・当地の走が無いときは「—」）。
// 添える最多のコースは全コースの進入数から数え、30走未満は灰色（行の「進入数が少ない」の線とは別。注に書いた）
const FEW_RUNS = 30;

function NoEntryCells({ row, text, isLocal, span = 3 }) {
  const { kind, course, often } = row.noEntry;
  const lead =
    kind === "noPeriods"
      ? text("noPeriods")
      : kind === "noLocalRuns"
        ? text("noLocalRuns")
        : text(isLocal ? "noEntryLocal" : "noEntryRecent", { course });
  const tie = often && often.courses.length > 1;
  const detail = often
    ? text(tie ? "oftenTie" : "oftenOne", {
        course: often.courses[0],
        courses: often.courses.join(text("courseSeparator")),
        n: often.n,
        total: often.total,
      })
    : null;
  return (
    <>
      <td colSpan={span} className="six-boat-course-noentry">
        <span>{lead}</span>
        {detail && (
          <small className={often.total < FEW_RUNS ? "is-few" : undefined}>
            {detail}
          </small>
        )}
      </td>
      <td>{kind === "noEntry" ? 0 : "—"}</td>
    </>
  );
}

// 平均ST は小数2桁（期別の推移の平均STと同じ）。率は小数1桁
const stText = (value) => (value == null ? "—" : value.toFixed(2));

function WinCell({ row, text, diffTitle, isLocal, loose }) {
  const winRate = shown(row, "winRate", loose);
  // 進入が10走未満の行（loose で率を出す行）には差の棒を描かない。1走だと率は 0 か 100 にしかならず、棒が平均との大差に見える（ファン評価 P1）
  const few = row.reliability === "none";
  const barDiff = winRate == null || row.avg == null || few ? null : winRate - row.avg;
  const judged = barDiff == null ? null : courseRowDir(row, isLocal);
  // 当地は判定していないので、細い灰（偶然と区別できない）でなく元の太さの灰にする
  const dir = isLocal && judged === "unclear" ? "unjudged" : judged;
  return (
    <td>
      <span className="six-boat-course-rate">{rate(winRate)}</span>
      <small className="six-boat-course-diff" title={diffTitle}>
        {row.diff == null
          ? "—"
          : text("diff", {
              // 符号は共通の + / −（U+2212）/ ±（M 規則1、オーナー 2026-12-07）
              value: formatSigned(row.diff, 1),
            })}
      </small>
      {barDiff == null ? (
        <small>{text("avg", { value: rate(row.avg) })}</small>
      ) : (
        <CompareBar
          diff={barDiff}
          dir={dir}
          baseLabel={text("avg", { value: rate(row.avg) })}
        />
      )}
    </td>
  );
}

// only: 指標を1つに絞る（/my の枠別・コース別。winRate・top2Rate・top3Rate・avgSt）。無ければ3つの率を並べる
function RateCells({ row, text, diffTitle, isLocal, only }) {
  const loose = only != null;
  const cells = {
    winRate: <WinCell key="winRate" row={row} text={text} diffTitle={diffTitle} isLocal={isLocal} loose={loose} />,
    top2Rate: <td key="top2Rate" className="six-boat-course-rate">{rate(shown(row, "top2Rate", loose))}</td>,
    top3Rate: <td key="top3Rate" className="six-boat-course-rate">{rate(shown(row, "top3Rate", loose))}</td>,
    avgSt: <td key="avgSt" className="six-boat-course-rate">{stText(shown(row, "avgSt", loose))}</td>,
  };
  return (
    <>
      {only ? cells[only] : [cells.winRate, cells.top2Rate, cells.top3Rate]}
      <td>
        {row.entries}
        {row.reliability !== "ok" && (
          <span title={text("smallSampleTitle")}> ⚠</span>
        )}
        {!row.contiguous && <small>{text("skippedPeriod")}</small>}
      </td>
    </>
  );
}

// 行の中身。取得中・失敗／進入0走の説明／率の3種
function RowCells({ row, text, diffTitle, isLocal, only }) {
  if (row.reliability === "loading" || row.reliability === "error") {
    return <PendingCell reliability={row.reliability} text={text} span={only ? 2 : 4} />;
  }
  if (row.noEntry) {
    return <NoEntryCells row={row} text={text} isLocal={isLocal} span={only ? 1 : 3} />;
  }
  return <RateCells row={row} text={text} diffTitle={diffTitle} isLocal={isLocal} only={only} />;
}

// 行を選べるとき（onFocusBoat がある）の操作。/my の部品には選んだ艇を受ける先が無いので何も付けない
function selectProps(boat, onFocusBoat) {
  if (typeof onFocusBoat !== "function") return { style: { cursor: "default" } };
  return {
    tabIndex: 0,
    onClick: () => onFocusBoat(boat),
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onFocusBoat(boat);
      }
    },
  };
}

export default function SixBoatCourseTableRow({
  row,
  player,
  text,
  diffTitle,
  isLocal,
  focusedBoat,
  onFocusBoat,
  only = null,
}) {
  const selectable = typeof onFocusBoat === "function";
  const focused = focusedBoat === row.boat;
  return (
    <tr
      aria-selected={selectable ? focused : undefined}
      className={`${row.reliability !== "ok" ? "is-muted" : ""}${focused ? " is-focused" : ""}`}
      {...selectProps(row.boat, onFocusBoat)}
    >
      <th scope="row">
        <BoatBadge n={row.boat} size="xs" />{" "}
        <span translate="no">{player?.name?.replace(/\s+/g, "")}</span>
        <RacerGradeBadge grade={player?.grade} />
      </th>
      <RowCells row={row} text={text} diffTitle={diffTitle} isLocal={isLocal} only={only} />
    </tr>
  );
}
