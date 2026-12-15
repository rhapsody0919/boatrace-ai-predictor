/**
 * 会場の進入コース別の1着率の表（直近1年、BOA-1687 GS02 V1）。
 * 列は 進入コース・1着率・全国・1着の回数。母数と期間は表の上の行（VenueCharacteristicsCard）に書く。
 * 行は進入コース（枠番ではない）なので、艇の色は使わない（number-wording.md）
 * 1着率の下に、全国の同じコースと比べる棒（見せ方の型1・値の尺度、意味づけ 2026-11-26 オーナー承認）。
 * 灰の棒＝この会場の率、｜＝全国。緑・赤は全国との差を言える1コースで、24会場の線を超えたときだけ（row.dir）。
 * 「▲全国より出やすい」等の文字と、表の下の読み方の注記は外し、読み方は1着率の見出しの「?」へ（plan.md §14、オーナー 2026-11-28）
 */
import { formatCount, formatRate } from "../../utils/venueSummary";
import TermHintButton from "../race/TermHintButton";
import "./VenueCourseTable.css";

// 棒の目盛りの右端（%）。表の中の一番大きい値に1割の余白（6コースの小さい率も見えるよう0からの長さ）
function scaleMax(rows) {
  return (
    Math.max(...rows.flatMap((row) => [row.rate, row.nationalRate ?? 0])) *
      1.1 || 1
  );
}

// 符号つきの差（+3.8・−1.2）。小数1桁は表の率と同じ
function signedDiff(diff) {
  const v = Math.abs(diff).toFixed(1);
  return diff > 0 ? `+${v}` : diff < 0 ? `−${v}` : `±${v}`;
}

function CourseBar({ t, row, max }) {
  const tone = { higher: "good", lower: "bad" }[row.dir] ?? "plain";
  return (
    <span
      className={`venue-course-bar venue-course-bar--${tone}`}
      data-dir={row.dir ?? "none"}
    >
      <span className="venue-course-bar__track" aria-hidden="true">
        <span
          className="venue-course-bar__fill"
          style={{ width: `${(row.rate / max) * 100}%` }}
        />
        {row.nationalRate != null && (
          <span
            className="venue-course-bar__national"
            style={{ left: `${(row.nationalRate / max) * 100}%` }}
          />
        )}
      </span>
      {/* 向きと「偶然を超えた」は見た目では色だけ（文字の判定は外した、plan.md §14）。読み上げでは文で補う（WCAG 1.4.1） */}
      {row.dir && (
        <span className="venue-course-bar__sr">
          {t(
            row.dir === "higher"
              ? "venueCharacteristics.courseHigher"
              : "venueCharacteristics.courseLower",
          )}
        </span>
      )}
    </span>
  );
}

export default function VenueCourseTable({ t, rows, course1Rank = null }) {
  const max = scaleMax(rows);
  return (
    <>
      <table className="venue-course-table" data-testid="venue-course-table">
        <thead>
          <tr>
            <th scope="col">{t("venueCharacteristics.courseColumn")}</th>
            <th scope="col">
              {t("venueCharacteristics.winRateColumn")}
              {/* 順位の断りは、順位（24場中同率3位）を出す表の「?」の中（visual-designer 12/15: 順位から遠い見出しの「?」に置かない） */}
              <TermHintButton termKey="venueCourseBar" explanation={`${t("termHints.venueCourseBar")} ${t("venueCharacteristics.rankNote")}`} />
            </th>
            <th scope="col">{t("venueCharacteristics.techniqueNational")}</th>
            <th scope="col">{t("venueCharacteristics.winsColumn")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.course} data-testid={`venue-course-row-${row.course}`}>
              <th scope="row">
                {t("venueCharacteristics.courseLabel", { course: row.course })}
              </th>
              <td className="venue-course-table__own">
                {formatRate(row.rate)}%
                {/* 24場中の順位は1コースだけ（2〜6コースは偶然の幅で入れ替わる。venueCourseFeature.js）。
                    率の直後に置く（行の文字が「1コース59.3%」の並びのまま読めるよう） */}
                {row.course === 1 && course1Rank && (
                  <small className="venue-course-table__rank">{course1Rank}</small>
                )}
                {/* ▲▼ の代わりに全国との符号つきの差（plan.md §14）。色の付く行だけ。主語と単位を付けて
                    この会場の率の側に置く（全国の列の下だと「全国が +3.8」と読まれる。ファン評価 11/30 P2） */}
                {row.dir && row.nationalRate != null && (
                  <small className={`venue-course-table__diff venue-course-table__diff--${row.dir}`}>
                    {t("venueCharacteristics.courseDiffVsNational", {
                      diff: signedDiff(row.rate - row.nationalRate),
                    })}
                  </small>
                )}
                <CourseBar t={t} row={row} max={max} />
              </td>
              <td>
                {row.nationalRate == null
                  ? "—"
                  : `${formatRate(row.nationalRate)}%`}
              </td>
              <td>{formatCount(row.wins)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
