import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { raceStageLabel } from "../../pure/raceStageConfig";
import { translateTechnique } from "../../pure/raceIndicatorText";
import { isRaceCancelled } from "../../utils/raceCancellation";
import { useRootClass } from "../../hooks/useRootClass";
import { OPEN_SITE_FEEDBACK_EVENT } from "../siteFeedback/openEvent";

// 終わった回の 1-2-3（無ければ null）
const orderOf = (result) =>
  result?.finished && result.rank1
    ? [result.rank1, result.rank2, result.rank3].filter(Boolean).join("-")
    : null;

function RaceState({ t, race, next }) {
  const rp = race.rawData;
  if (isRaceCancelled(rp)) return t("venuePcRail.cancelled");
  const order = orderOf(rp?.result);
  if (order) {
    return (
      <>
        {order}
        {rp.result.winningTechnique && <small> {translateTechnique(t, rp.result.winningTechnique)}</small>}
      </>
    );
  }
  if (next) return t("venuePcRail.next", { time: race.startTime ?? "" });
  return race.startTime ?? "";
}

/**
 * PC（1440px 以上）の会場ページの左の面（pc-zero 3/5、2026-12-05 オーナー承認の見本）: この日の12R。
 * R・番組・締切の時刻。次のレースに「次」、終わった回は薄くして 1-2-3、中止はその旨。押すとレース詳細へ。
 * 12R のカードは本文に残す（見比べて買うレースを選ぶ場所。左は移動用。見本のファン評価 P1）。
 * 左の面がある画面では、画面に留まるご意見のボタンを消し（body の pc-rail-page）、面の一番下に入口を置く
 */
export default function VenuePcRail({ venueRaces, liveNextIndex, isToday, localize, summary = null }) {
  const { t, i18n } = useTranslation();
  useRootClass("body", "pc-rail-page");
  return (
    <div className="vpc-rail" data-testid="venue-pc-rail">
      <h2 className="vpc-rail__title">
        {isToday ? t("venuePcRail.titleToday") : t("venuePcRail.titleDate")}
        <small>{t("venuePcRail.note")}</small>
      </h2>
      <ol className="vpc-rail__list">
        {venueRaces.map((r, i) => {
          const stage = raceStageLabel(r.rawData?.raceStage, t, i18n.resolvedLanguage);
          const done = isToday && (liveNextIndex < 0 || i < liveNextIndex);
          const next = isToday && i === liveNextIndex;
          return (
            <li key={r.id}>
              <Link
                to={localize(`/race/${r.id}`)}
                className={`vpc-rail__row${done ? " is-done" : ""}${next ? " is-next" : ""}`}
              >
                <span className="vpc-rail__no">{r.raceNumber}R</span>
                <span className="vpc-rail__stage" translate={stage?.isOfficial ? "no" : undefined}>
                  {stage?.text ?? ""}
                </span>
                <span className="vpc-rail__state">
                  <RaceState t={t} race={r} next={next} />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {summary && <div className="vpc-rail__summary">{summary}</div>}
      <button
        type="button"
        className="vpc-rail__feedback"
        onClick={() => window.dispatchEvent(new Event(OPEN_SITE_FEEDBACK_EVENT))}
      >
        {t("raceSummary.pcFeedback")}
      </button>
    </div>
  );
}
