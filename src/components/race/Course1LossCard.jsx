/**
 * 1号艇の1コースでの まくられ・差され（spec §1.8、BOA-1331）。
 * 値は親（RaceWakuInfoTab）が持つ、レースより前の本人の走（records）から作る。追加の取得はしない。
 * records: undefined＝取得中、null＝取得失敗、配列＝取得済み。失敗を「0走」に倒さない。
 * 期間は当社データの全期間で、6艇の表の「直近3期／当地」の切り替えに連動しない。
 * 画面は値と「上の表とは期間が違う」の1行だけ。日付の範囲と読み方の注意は見出しの「?」へ
 * （plan.md §14 の案B、G1 束13、オーナー承認 2026-12-02）。30走未満は今までどおり割合を出さない
 * （§14 の「30走未満も率を出す」は既存の試験の振る舞いを逆にするので別の PR）。
 */
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import { buildCourse1LossBreakdown } from "../../pure/courseGridStats.js";
import { getDaysAgoJST } from "../../utils/dateUtils";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";
import "./Course1LossCard.css";

const slash = (date) => date.replaceAll("-", "/");

export default function Course1LossCard({ player, records, now, sixBoatPeriod }) {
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
        <p className="course1-loss-sub">{text("subShort")}</p>
        <p className="course1-loss-period">
          {text(sixBoatPeriod === "local" ? "periodNoteLocal" : "periodNote")}
        </p>
        <dl className="course1-loss-rows">
          {rows.map(([key, count, pct]) => (
            <div key={key} className="course1-loss-row">
              <dt>{text(key)}</dt>
              <dd>
                {text("value", { n: b.n, count })}
                {b.reliable && <small>{text("valuePct", { pct })}</small>}
              </dd>
            </div>
          ))}
        </dl>
        {!b.reliable && (
          <p className="course1-loss-period">{text("smallNote")}</p>
        )}
      </>
    );
  };
  return (
    <section className="rwit-card course1-loss" data-testid="course1-loss">
      <h3 className="rwit-card-title">
        {text("title")}
        {b?.n > 0 && (
          <TermHintButton
            termKey="course1Loss"
            period={t("wakuInfo.venueStatsPeriod", { start: range.from, end: range.to })}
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
