/**
 * /ai-prediction の「公開後の実績」の区分ごとの内訳（低・中・高）。オーナー承認のモック mock-band-2026-12-21（12/22）。
 * 公開後の結果だけを、n件中m件・割合・95%の幅で出す。色で良し悪しを塗らず、公開前の率は重ねない。初めから開いておく（オーナー）。
 * 区分の範囲の字は AI_PREDICTION_LINES から作る。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import BoatBadge from "../race/BoatBadge";
import TermHintButton from "../race/TermHintButton.jsx";
import { bandRangeTexts } from "../../pure/aiPredictionPage.js";

const NAMES = ["低", "中", "高"];
const pct = (x) => `${Math.round(x * 100)}%`;
const at = (x) => `${(x * 100).toFixed(2)}%`;

const EXPLAIN =
  "区分は、朝の見込みの高さで分けた3つ（低・中・高）です。点は、その区分のアラートのうち3着以内に入った割合です。線は、件数が少ないために割合が動きうる範囲（95%）で、長いほど、まだ確かなことは言えません。";

function BoatBands({ boat, bands }) {
  const ranges = bandRangeTexts(boat);
  return (
    <div className="ai-pred__bandfig" data-testid={`ai-pred-bands-${boat}`}>
      <h4>
        <BoatBadge n={boat} size="sm" /> {boat}号艇
      </h4>
      {bands.map((b, i) => (
        <div className="ai-pred__bandrow" key={NAMES[i]} data-testid={`ai-pred-band-${boat}-${i}`}>
          <div className="ai-pred__bandname">
            <b>{NAMES[i]}</b>
            <small>{ranges[i]}</small>
          </div>
          <div className="ai-pred__bandtrack" aria-hidden="true">
            {b.ci && <i className="ai-pred__bandwhisk" style={{ left: at(b.ci.lo), width: at(b.ci.hi - b.ci.lo) }} />}
            {b.n > 0 && <i className="ai-pred__banddot" style={{ left: at(b.hit / b.n) }} />}
          </div>
          <div className="ai-pred__bandn">
            {b.n}件中{b.hit}件
            {b.n > 0 && <small>{pct(b.hit / b.n)}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** bands は liveBands の結果、unsure は区分ごとの件数が足りないか（bandsUnsure）。bands が無ければ（内訳の件数が合計と合わない）図を出さない */
export default function AiPredictionLiveBands({ bands, unsure = false }) {
  if (!bands) return null;
  return (
    <details className="ai-pred__bands" open data-testid="ai-pred-bands">
      <summary>見込みの区分ごとの内訳（低・中・高）</summary>
      {unsure && (
        <p className="ai-pred__fine" data-testid="ai-pred-bands-unsure">
          区分ごとの件数が少なく、区分の間の差は判断できません。
        </p>
      )}
      <p className="ai-pred__fine">
        3着以内に入った割合（点）と、ありえる範囲（95%、線）です。
        <TermHintButton termKey="aiLiveBands" explanation={EXPLAIN} />
      </p>
      <div className="ai-pred__bandaxis" aria-hidden="true">
        <span>見込みの区分</span>
        <span className="ai-pred__bandscale">
          <u style={{ left: 0, transform: "none" }}>0%</u>
          <u style={{ left: "50%" }}>50%</u>
          <u style={{ left: "100%", transform: "translateX(-100%)" }}>100%</u>
        </span>
        <span />
      </div>
      <BoatBands boat={5} bands={bands[5]} />
      <BoatBands boat={6} bands={bands[6]} />
      <p className="ai-pred__fine">区分の順に割合が上がるとは限りません。公開前の検証でも、5号艇の低と中の差は確かではありません。</p>
    </details>
  );
}
