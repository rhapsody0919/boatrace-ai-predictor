/**
 * 1号艇の1コースでの まくられ・差され（spec §1.8、BOA-1331）。
 * 値は親（RaceWakuInfoTab）が持つ、レースより前の本人の走（records）から作る。追加の取得はしない。
 * records: undefined＝取得中、null＝取得失敗、配列＝取得済み。失敗を「0走」に倒さない。
 * 期間は当社データの全期間で、6艇の表の「直近3期／当地」の切り替えに連動しない。
 * 画面は値と「上の表とは期間が違う」の1行だけ。日付の範囲と読み方の注意は見出しの「?」へ
 * （plan.md §14 の案B、G1 束13、オーナー承認 2026-12-02）。30走未満も割合を出す（§14）。
 */
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import LossRateBar from "./LossRateBar";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import { buildCourse1LossBreakdown } from "../../pure/courseGridStats.js";
import { getDaysAgoJST } from "../../utils/dateUtils";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";
import { VENUE_SUMMARY_STATS } from "../../data/venueSummaryStats";
import "./Course1LossCard.css";

const slash = (date) => date.replaceAll("-", "/");

// 比べる相手: 全国の全レースのうち、まくり・差しで決まったレースの割合（会場ページの要約と同じ1年の集計）。
// どのレースにも1コースの艇がいて、まくり・差しで決まれば1コースの艇は1着を取られているので、本人の「1コースで走った走のうち
// まくられ・差された割合」と同じ数え方になる（隣の逃がし率のカードの全国の行とそろえる、M2 オーナー承認 2026-12-10）
const NATIONAL = VENUE_SUMMARY_STATS.national;
// 件数から1回だけ丸める（小数1桁の率をもう一度丸めない）
const pctOf = (count) => Math.round((count / NATIONAL.races) * 100);
const NATIONAL_PCT = {
  rowMakurare: pctOf(NATIONAL.techniques.makuri.count),
  rowSashi: pctOf(NATIONAL.techniques.sashi.count),
};
// 全国は固定の1年の集計。レースの日がその終わり以前なら、このレースより後の走が入っている（逃がし率のカードと同じ断り）
const laterNote = (text, raceDate) =>
  typeof raceDate === "string" && raceDate <= VENUE_SUMMARY_STATS.to ? text("hintPeriodLater") : "";

export default function Course1LossCard({ player, records, now, sixBoatPeriod, raceDate }) {
  const { t } = useTranslation();
  if (!player) return null;
  const text = (key, options) => t(`wakuInfo.course1Loss.${key}`, options);
  const b = Array.isArray(records)
    ? buildCourse1LossBreakdown(records, { now })
    : null;
  // 0走のときは期間の端が走から決まらないので、当社データの開始日とレースの前日を出す
  const range = b && {
    from: slash(b.from ?? RACE_PAGE_FROM),
    to: slash(b.to ?? getDaysAgoJST(1, now)),
  };
  const body = () => {
    if (records === undefined)
      return <p className="rwit-loading">{t("wakuInfo.loading")}</p>;
    if (records === null)
      return (
        <p className="rwit-empty" role="alert">
          {text("fetchError")}
        </p>
      );
    if (b.n === 0)
      return <p className="course1-loss-sub">{text("empty", range)}</p>;
    const rows = [
      ["rowMakurare", b.makurare, b.makurarePct],
      ["rowSashi", b.sashi, b.sashiPct],
    ];
    return (
      <>
        {/* 「本人が進入1コースで走った走（当社データ・全期間）」は「?」の集計期間の行へ（§14、取りまとめ 12/10） */}
        <dl className="course1-loss-rows">
          {rows.map(([key, count, pct]) => (
            // 30走未満は6艇の表の走数の少ない艇と同じ灰で（割合は出す。ファン評価1周目 P2）
            <div key={key} className="course1-loss-pair">
              <div className={`course1-loss-row${b.reliable ? "" : " is-muted"}`}>
                <dt>{text(key)}</dt>
                <dd>
                  <small className="course1-loss-runs">{text("value", { n: b.n, count })}</small>
                  <span className="course1-loss-pct">{text("valuePct", { pct })}</span>
                </dd>
                <LossRateBar pct={pct} />
              </div>
              {/* 比べる相手は名前で言い切り、色でなく名前と段で本人の行と見分ける（visual-designer 12/10） */}
              <div className="course1-loss-row course1-loss-national" data-testid={`course1-loss-national-${key}`}>
                <dt>{text(`${key}National`)}</dt>
                <dd>
                  <small className="course1-loss-runs">
                    {text("nationalRaces", { races: NATIONAL.races.toLocaleString("ja-JP") })}
                  </small>
                  <span className="course1-loss-pct">{text("valuePct", { pct: NATIONAL_PCT[key] })}</span>
                </dd>
                <LossRateBar pct={NATIONAL_PCT[key]} national />
              </div>
            </div>
          ))}
        </dl>
        {/* 期間の違いの断りは値の後ろ（決まり手のカードの ※ と同じ置き方、visual-designer 12/10） */}
        <p className="course1-loss-period">
          {text(sixBoatPeriod === "local" ? "periodNoteLocal" : "periodNote")}
        </p>
      </>
    );
  };
  return (
    <section className="rwit-card course1-loss" data-testid="course1-loss">
      <h3 className="rwit-card-title">
        {text("title")}
        {b?.n > 0 && (
          <TermHintButton
            termKey="course1LossNational"
            period={text("periodWithNational", {
              start: range.from,
              end: range.to,
              nfrom: slash(VENUE_SUMMARY_STATS.from),
              nto: slash(VENUE_SUMMARY_STATS.to),
              later: laterNote(text, raceDate),
            })}
          />
        )}
      </h3>
      <p className="course1-loss-who">
        <BoatBadge n={1} size="xs" />
        <span className="course1-loss-name" translate="no">
          {player.name?.replace(/\s+/g, "")}
        </span>
        <RacerGradeBadge grade={player.grade} />
      </p>
      {body()}
    </section>
  );
}
