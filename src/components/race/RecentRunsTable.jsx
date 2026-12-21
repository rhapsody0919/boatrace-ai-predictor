import { useTranslation } from "react-i18next";
import { groupRunsByMeet } from "../../pure/basicInfoStats.js";
import { summarizeMeets } from "../../pure/runMeetSummary.js";
import { OverallBar, RunGroupHeadRow, RunRow } from "./RecentRunsTableRows";
import TermHintButton from "./TermHintButton.jsx";
import "./RecentRunsTable.css";

/**
 * 選手の走を、節ごとの見出し行つきの6列で並べる表（BOA-623）。
 * 基本情報タブの「直近10走」と、選手ページの「レース一覧」が使う。
 *
 * 列は「日付・R・枠番・進入・ST・着順」（＋PC だけ単勝配当）。並びは
 * 「どの枠から、何コースに入り、STが何番目で、何着か」の読む順にした。
 * 以前の11列（RaceHistoryTable）は 375px で幅 約770px あり、最初の画面に
 * 入るのは「日付・会場・R・着順」だけで、枠番・ST は横に送らないと見えなかった。
 *
 * - 会場・グレード・レース名は、節ごとの見出し行に1回だけ出す
 *   （同じ節は10行とも同じ値で、レース名だけで 252px を取っていた）
 * - 日付は月日（09-14）。年は見出し行の期間に出す（選手ページは2年分並ぶ）
 * - レース種別（予選・準優など）は R の下に小さく、決まり手は1着のときだけ
 *   着順の下に小さく出す
 * - ST にはそのレースの6艇の中での順位（F を除く）を「(4)」で添え、表の下に凡例を出す
 * - 単勝配当は PC だけ（選手の力を表す数字ではないため、375px では省く）
 *
 * 行のクリックは onClick で遷移する（iOS の WebKit は `<tr>` の
 * position: relative を効かせず、行全体リンクの ::after が横スワイプを止めた。
 * BOA-609）。日付の `<Link>` は残すので、中クリック・新しいタブはそのまま。
 *
 * 今節タブの日別の表は展示の列を持つなど用途が違うので、引き続き
 * RaceHistoryTable を使う。
 *
 * @param {Array} rows getRecentRaces / aggregateRacerVenueBoatStats の matchedRaces の行。
 *   新しい順で渡す（いちばん上が前走）。直近10走と選手ページで向きをそろえる
 * @param {(raceId: string) => string} [buildRaceHref]
 * @param {Array} [summaryBaseRows] 渡すと PC（1024px 以上）だけ、節の見出し行の2段目に節ごとの
 *   要約を、表の上に「全体」を出す（選手ページのレース一覧。数え方は src/pure/runMeetSummary.js）。
 *   節の値は表に出ている走、全体はここに渡した全部の行
 */
function RecentRunsTable({
  rows,
  buildRaceHref = (raceId) => `/race/${raceId}`,
  summaryBaseRows,
}) {
  const { t } = useTranslation();
  const groups = groupRunsByMeet(rows);
  const summary = summaryBaseRows ? summarizeMeets(rows, summaryBaseRows) : null;
  // PC の「全体」の横の「?」に畳む注記（ST の（ ）は ST 列の見出しの「?」）。1024px 未満は表の下の凡例を出し続ける
  const hintText =
    summary &&
    [
      t("raceHistoryTable.sum.scope", { n: summary.base.n }),
      t("raceHistoryTable.sum.refNote"),
    ].join(" ");

  return (
    <div className="rrt-wrap">
      {summary && (
        <OverallBar
          base={summary.base}
          hint={<TermHintButton termKey="racerRaceListNote" explanation={hintText} />}
        />
      )}
      <table className={`rrt-table${summary ? " has-sum" : ""}`}>
        <thead>
          <tr>
            <th className="rrt-left">{t("raceHistoryTable.date")}</th>
            <th className="rrt-left">{t("raceHistoryTable.raceNo")}</th>
            <th>{t("raceHistoryTable.boatNumber")}</th>
            <th>{t("raceHistoryTable.entryCourse")}</th>
            <th className={summary ? "rrt-th-st" : undefined}>
              {t("raceHistoryTable.startTiming")}
              {/* PC では表の下の凡例を隠すので、ST の（ ）の意味は列の見出しの「?」に入れる */}
              {summary && (
                <span className="rrt-st-hint">
                  <TermHintButton termKey="racerRaceListSt" explanation={t("raceHistoryTable.stRankLegend")} />
                </span>
              )}
            </th>
            <th>{t("raceHistoryTable.finish")}</th>
            <th className="rrt-pc">{t("raceHistoryTable.payout")}</th>
          </tr>
        </thead>
        {groups.map((g, i) => (
          <tbody key={`${g.firstDate}-${g.venueCode}-${g.raceTitle}`}>
            <RunGroupHeadRow
              g={g}
              summary={summary && summary.groups[i]}
            />
            {g.rows.map((race) => (
              <RunRow
                key={race.raceId}
                race={race}
                buildRaceHref={buildRaceHref}
              />
            ))}
          </tbody>
        ))}
      </table>
      <p className={`rrt-legend${summary ? " has-sum" : ""}`}>{t("raceHistoryTable.stRankLegend")}</p>
    </div>
  );
}

export default RecentRunsTable;
