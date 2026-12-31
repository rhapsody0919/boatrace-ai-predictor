/**
 * 直前情報の表に足す「展示と本番の合い方」の3行（オーナー 2026-12-16、docs/design/racer-exhibition-reliability/）。
 * 展示が上位（1〜2位）・下位（5〜6位）だった走の3着以内、展示STと本番STの差（符号つき平均）を、6艇を並べて出す。
 * 「信頼できる」とは書かず事実（◯/◯走）だけ。色・金枠は付けない（偶然の幅を超えたと確かめるまで、段2）。
 * 母数が足りない側は率を出さず走数だけ（「—」）。
 */
import { Link } from "react-router-dom";
import { reliabilityViewOf } from "../../pure/exhibitionReliability.js";
import { parseRaceId } from "../../utils/raceId";
import { chunks } from "./RaceBeforeInfoTabRows";
import { trackEvent } from "../../utils/analytics";

const pct = (rate) => `${Math.round(rate * 100)}%`;

const tierCell = (t, tier) => {
  return (
    <span className="drt-value">
      {tier.rate === null ? "—" : pct(tier.rate)}
      <span className="drt-sub drt-nowrap">
        {tier.rate === null
          ? t("beforeInfo.reliabilityRunsOnly", { n: tier.n })
          : chunks(t("beforeInfo.reliabilityRuns", { in3: tier.in3, n: tier.n }))}
      </span>
    </span>
  );
};

// 本番−展示。正は本番が遅め（符号つきで見せる。0 は符号なし）
// 向きは表示する桁（0.01 秒）に丸めた値で決める（+0.004 を「+0.00 本番が遅め」と言わない）
const hundredths = (v) => Math.round(v * 100);
const signed = (v) => (hundredths(v) > 0 ? "+" : hundredths(v) < 0 ? "−" : "") + Math.abs(v).toFixed(2);

const stCell = (t, st) => {
  if (st.meanSigned === null)
    return (
      <span className="drt-value">
        —<span className="drt-sub drt-nowrap">{t("beforeInfo.reliabilityRunsOnly", { n: st.n })}</span>
      </span>
    );
  const note = hundredths(st.meanSigned) > 0 ? "stGapLater" : hundredths(st.meanSigned) < 0 ? "stGapEarlier" : "stGapSame";
  return (
    <span className="drt-value">
      {signed(st.meanSigned)}
      <span className="drt-sub drt-nowrap">{chunks(t(`beforeInfo.${note}`))}</span>
      <span className="drt-sub drt-nowrap">{t("beforeInfo.reliabilityRunsOnly", { n: st.n })}</span>
    </span>
  );
};

// 選手ごとの推移への入口（選手別展示タイム推移の図に着順の点が付いた、段4a の後。押せる高さは44px）。
// 展示の2行のうち上の行にだけ置く（3行に同じ入口を並べない）
const trendLinkOf = ({ t, raceId, racerId }) => {
  const venue = parseRaceId(raceId)?.venueCode;
  if (!venue || !racerId) return null;
  return (
    <Link
      className="rbi-trend-link"
      to={`/winning-technique?venue_code=${venue}&race_id=${raceId}&tab=extrend&racer_id=${racerId}`}
      onClick={() => trackEvent("deep_link_click", { tab: "extrend", link_source: "race_before_info_reliability" })}
    >
      {t("beforeInfo.reliabilityTrendLink")}
    </Link>
  );
};

const cellOf = ({ t, raceId, runsByRacer, pick, withLink = false }) => (p) => {
  if (!p.racerId) return "—";
  if (runsByRacer === undefined) return <span className="drt-skeleton" aria-hidden="true" />;
  // null＝取得失敗。「走なし」に化けさせず、そう書く
  if (runsByRacer === null) return <span className="drt-sub">{t("beforeInfo.reliabilityFailed")}</span>;
  const cell = pick(reliabilityViewOf(runsByRacer.get(p.racerId) ?? [], raceId));
  return withLink ? (
    <>
      {cell}
      {trendLinkOf({ t, raceId, racerId: p.racerId })}
    </>
  ) : (
    cell
  );
};

/**
 * @param {{t: Function, raceId: string, sortedPlayers: Array, runsByRacer: Map|null|undefined}} ctx
 */
export function buildReliabilityRows({ t, raceId, sortedPlayers, runsByRacer }) {
  // 選手が1人も特定できない（取得対象が無い）ときは行を出さない
  if (!sortedPlayers.some((p) => p.racerId)) return [];
  const row = (key, labelKey, pick, withLink = false) => ({
    key,
    label: t(labelKey),
    // 狭い幅（375px）では短い形（幅で CSS が切り替える）。長いと3行に折れる
    shortLabel: t(`${labelKey}Short`),
    // 行見出しの「›」は置かない（3行が同じ先に行く）。入口は上の行の各選手のセルの「推移›」（段4b）
    tab: null,
    best: null,
    render: cellOf({ t, raceId, runsByRacer, pick, withLink }),
  });
  return [
    row("exReliabilityUpper", "beforeInfo.rowReliabilityUpper", (v) => tierCell(t, v.tiers.upper), true),
    row("exReliabilityLower", "beforeInfo.rowReliabilityLower", (v) => tierCell(t, v.tiers.lower)),
    row("exStGap", "beforeInfo.rowStGap", (v) => stCell(t, v.st)),
  ];
}
