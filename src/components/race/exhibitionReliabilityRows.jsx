/**
 * 直前情報の表に足す「展示と本番の合い方」の3行（オーナー 2026-12-16、docs/design/racer-exhibition-reliability/）。
 * 展示が上位（1〜2位）・下位（5〜6位）だった走の3着以内、展示STと本番STの差（符号つき平均）を、6艇を並べて出す。
 * 「信頼できる」とは書かず事実（◯/◯走）だけ。色・金枠は付けない（偶然の幅を超えたと確かめるまで、段2）。
 * 母数が足りない側は率を出さず走数だけ（「—」）。
 */
import { reliabilityViewOf } from "../../pure/exhibitionReliability.js";

const pct = (rate) => `${Math.round(rate * 100)}%`;

const tierCell = (t, tier) => {
  return (
    <span className="drt-value">
      {tier.rate === null ? "—" : pct(tier.rate)}
      <span className="drt-sub">
        {tier.rate === null
          ? t("beforeInfo.reliabilityRunsOnly", { n: tier.n })
          : t("beforeInfo.reliabilityRuns", { in3: tier.in3, n: tier.n })}
      </span>
    </span>
  );
};

// 本番−展示。正は本番が遅め（符号つきで見せる。0 は符号なし）
const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(2);

const stCell = (t, st) => {
  if (st.meanSigned === null)
    return (
      <span className="drt-value">
        —<span className="drt-sub">{t("beforeInfo.reliabilityRunsOnly", { n: st.n })}</span>
      </span>
    );
  const note = st.meanSigned > 0 ? "stGapLater" : st.meanSigned < 0 ? "stGapEarlier" : "stGapSame";
  return (
    <span className="drt-value">
      {signed(st.meanSigned)}
      <span className="drt-sub">{t(`beforeInfo.${note}`)}</span>
      <span className="drt-sub">{t("beforeInfo.reliabilityRunsOnly", { n: st.n })}</span>
    </span>
  );
};

const cellOf = ({ t, raceId, runsByRacer, pick }) => (p) => {
  if (!p.racerId) return "—";
  if (runsByRacer === undefined) return <span className="drt-skeleton" aria-hidden="true" />;
  // null＝取得失敗。「走なし」に化けさせず、そう書く
  if (runsByRacer === null) return <span className="drt-sub">{t("beforeInfo.reliabilityFailed")}</span>;
  return pick(reliabilityViewOf(runsByRacer.get(p.racerId) ?? [], raceId));
};

/**
 * @param {{t: Function, raceId: string, sortedPlayers: Array, runsByRacer: Map|null|undefined}} ctx
 */
export function buildReliabilityRows({ t, raceId, sortedPlayers, runsByRacer }) {
  // 選手が1人も特定できない（取得対象が無い）ときは行を出さない
  if (!sortedPlayers.some((p) => p.racerId)) return [];
  const row = (key, labelKey, pick, tab = null) => ({
    key,
    label: t(labelKey),
    // 狭い幅（375px）では短い形（幅で CSS が切り替える）。長いと3行に折れる
    shortLabel: t(`${labelKey}Short`),
    // 入口は上位の行の見出し（推移の図 ?tab=extrend。選手ごとの「推移›」は図の側に選手の指定が要るので別の PR）
    tab,
    best: null,
    render: cellOf({ t, raceId, runsByRacer, pick }),
  });
  return [
    row("exReliabilityUpper", "beforeInfo.rowReliabilityUpper", (v) => tierCell(t, v.tiers.upper), "extrend"),
    row("exReliabilityLower", "beforeInfo.rowReliabilityLower", (v) => tierCell(t, v.tiers.lower)),
    row("exStGap", "beforeInfo.rowStGap", (v) => stCell(t, v.st)),
  ];
}
