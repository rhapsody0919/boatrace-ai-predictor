import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import { BAND_KEYS, attackDefenseBand } from "../../utils/attackDefenseCells";

// 超展開データの帯（G4 T-28 案B）。艇ごとに出走を100%にして決まり手で塗り分ける。
// 色は茶の濃淡と灰（design-system「表とグラフ」4: 艇の色は艇にだけ）。
// 1号艇は1着を左から、負けを右端から詰め、負けは受け身の語（まくられ・差され）で書く
const labelKey = (key, side) =>
  key === "other" || key === "unsplit"
    ? `attackDefense.band.${key}`
    : `attackDefense.${key}${side}`;
const listOf = (segs) => segs.map((s) => `${s.label} ${s.n}`).join("、");

function rowParts(band, t) {
  const { kind, wins, total } = band;
  const pct = total ? ((wins / total) * 100).toFixed(1) : "0.0";
  const sum = t("attackDefense.band.sumAttack", { wins, total, pct });
  if (kind === "none")
    return { sum: t("attackDefense.band.noStarts"), segs: [] };
  if (kind === "few") {
    const segs = wins ? [{ k: "few", n: wins }] : [];
    return { sum, segs, detail: [t("attackDefense.band.few")] };
  }
  const side = kind === "defense" ? "Defense" : "Attack";
  const tail = band.segments
    .map((s) => ({ k: s.key, n: s.count, label: t(labelKey(s.key, side)) }))
    .filter((s) => s.n > 0);
  if (kind === "attack") {
    return {
      sum,
      segs: tail,
      detail: [listOf(tail) || t("attackDefense.band.noWin")],
    };
  }
  const head = [
    { k: "nige", n: band.nige, label: t("attackDefense.nige") },
    {
      k: "nigeother",
      n: band.otherWins,
      label: t("attackDefense.band.otherWins"),
    },
  ].filter((s) => s.n > 0);
  return {
    sum: t("attackDefense.band.sumDefense", {
      ...{ wins, total, pct },
      nige: band.nige,
      losses: total - wins,
    }),
    segs: [...head, { k: "gap" }, ...tail.map((s) => ({ ...s, loss: true }))],
    detail: [listOf(head), listOf(tail)],
  };
}

export default function AttackDefenseBands({ sorted, getPlayerName }) {
  const { t } = useTranslation();
  const bands = sorted.map(attackDefenseBand);
  const legend = [
    ["nige", t("attackDefense.nige")],
    ...BAND_KEYS.map((k) => [k, t(labelKey(k, "Attack"))]),
    ["rest", t("attackDefense.band.notWin")],
    ["makuri adb-loss", t("attackDefense.band.loss")],
  ];
  return (
    <div className="adb-bands">
      <p className="adb-sub">{t("attackDefense.band.subtitle")}</p>
      <div className="adb-legend">
        {legend.map(([k, l]) => (
          <span key={k}>
            <i className={`adb-${k}`} />
            {l}
          </span>
        ))}
      </div>
      {bands.map((band) => {
        const { sum, segs, detail } = rowParts(band, t);
        const dim = band.kind === "few" || band.total < 6;
        return (
          <div
            key={band.waku}
            className={`adb-row${dim ? " is-dim" : ""}`}
            data-waku={band.waku}
            data-kind={band.kind}
          >
            <div className="adb-head">
              <BoatBadge n={band.waku} size="sm" />
              <span className="adb-name" translate="no">
                {getPlayerName(band.waku)}
              </span>
              <span className="adb-sum">
                {sum}
                {band.reference && <sup>※</sup>}
              </span>
            </div>
            <div className="adb-track">
              {segs.map((s, i) => (
                <span
                  key={i}
                  className={`adb-${s.k === "gap" ? "gap" : `seg adb-${s.k}`}${s.loss ? " adb-loss" : ""}`}
                  style={
                    s.n
                      ? { flexBasis: `${(s.n / band.total) * 100}%` }
                      : undefined
                  }
                  data-count={s.n}
                />
              ))}
            </div>
            {detail && (
              <div className="adb-detail">
                {detail.map((d, i) => (
                  <span key={i}>{d}</span>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {bands.some((b) => b.reference) && (
        <p className="adb-sub">※{t("attackDefense.band.reference")}</p>
      )}
    </div>
  );
}
