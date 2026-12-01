/**
 * 率を行ごとの横の棒で並べる（G4 T-25・T-26。plan.md §14: 値・母数・比べる相手を出し、判定の色を付けない）。
 * 棒は灰の1色。比べる相手（refPct、例: 6枠が同じなら 16.7%）を点線で引き、線の真下に値を書く。
 * 目盛りの右端（scaleMax）は呼び手が指標ごとに固定する（同じ見た目の図を並べたとき・会場を切り替えたときに
 * 棒の長さを見比べられるように。値が右端を超えたときだけ10%刻みで伸ばす）。10%ごとに薄い縦線。
 * データは props で受け取る（§13）。rows: [{ key, label, pct, num, den }]（label は行の札、num/den は母数の文字に使う）
 * diverge（G4 T-05）: 値が狭い幅に固まる並び（例: 24会場の1号艇の1着率 42〜64%）では、0 からの棒だと差がつぶれるので、
 * 比べる相手（refPct）を真ん中に置き、相手との差を左右に伸ばす。目盛りは5pt刻み、真ん中の目盛りに相手の値（refTick）を書く
 */
import "./RateBars.css";

const STEP = 10;
const fmtPct = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
const fmtTick = (v) => `${v}%`;

function Ticks({ max, refPct, refTick, step, tickFormat }) {
  // 縦線は step ごと、文字は5区切りを超えたら2区切りごと（375px で文字が重ならないように）
  const labelStep = max / step > 5 ? 2 * step : step;
  const ticks = Array.from({ length: max / labelStep + 1 }, (_, i) => i * labelStep);
  const at = (v) => ({ left: `${(v / max) * 100}%` });
  return (
    <div className="rb-axis" aria-hidden="true">
      <span />
      <span className="rb-axis-scale">
        {ticks.map((v) => (
          <span key={v} className="rb-tick" style={at(v)}>
            {tickFormat(v)}
          </span>
        ))}
        {refPct != null && (
          <span className="rb-tick rb-tick--ref" style={at(refPct)}>
            {refTick ?? fmtPct(Math.round(refPct * 10) / 10)}
          </span>
        )}
      </span>
      <span />
    </div>
  );
}

const DIFF_STEP = 5;

// diverge のときの棒の位置: 真ん中（50%）が比べる相手、左右の端が ±diffMax。外側の端だけ丸める
function divergeBar(pct, refPct, diffMax) {
  const half = (Math.abs(pct - refPct) / diffMax) * 50;
  return pct >= refPct
    ? { className: "rb-bar rb-bar--plus", style: { left: "50%", width: `${half}%` } }
    : { className: "rb-bar rb-bar--minus", style: { left: `${50 - half}%`, width: `${half}%` } };
}

function DivergeTicks({ diffMax, refTick }) {
  // 縦線は5ptごと、文字は両端と真ん中（相手の値）だけ（375px で重ならないように）
  const ticks = [-diffMax, 0, diffMax];
  return (
    <div className="rb-axis" aria-hidden="true">
      <span />
      <span className="rb-axis-scale">
        {ticks.map((v) => (
          <span key={v} className={`rb-tick${v === 0 ? " rb-tick--ref" : ""}`} style={{ left: `${50 + (v / diffMax) * 50}%` }}>
            {v === 0 ? refTick : v > 0 ? `+${v}pt` : `−${-v}pt`}
          </span>
        ))}
      </span>
      <span />
    </div>
  );
}

function DivergeRateBars({ title, rows, refPct, refTick, refLabel, countLabel, labelWidth }) {
  const top = Math.max(...rows.map((r) => Math.abs(r.pct - refPct)));
  const diffMax = Math.max(DIFF_STEP, Math.ceil(top / DIFF_STEP) * DIFF_STEP);
  return (
    <figure className="rb rb--diverge" style={{ "--rb-label": labelWidth, "--rb-steps": (2 * diffMax) / DIFF_STEP }}>
      <figcaption className="rb-title">{title}</figcaption>
      <ul className="rb-rows">
        {rows.map((r) => {
          const bar = divergeBar(r.pct, refPct, diffMax);
          return (
            <li key={r.key} className="rb-row">
              <span className="rb-label">{r.label}</span>
              <span className="rb-track">
                <span className={bar.className} style={bar.style} />
                <span className="rb-ref" style={{ left: "50%" }} />
              </span>
              <span className="rb-value">
                <strong>{r.pct.toFixed(1)}%</strong>
                <span className="rb-count">{countLabel(r)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <DivergeTicks diffMax={diffMax} refTick={refTick} />
      <p className="rb-legend">
        <span className="rb-legend-line" aria-hidden="true" />
        {refLabel}
      </p>
    </figure>
  );
}

export default function RateBars(props) {
  return props.diverge ? <DivergeRateBars {...props} /> : <PlainRateBars {...props} />;
}

// 率でない値（例: 平均配当）は step・format・tickFormat・refTick を渡す。既定は 10% 刻みの率。
// dense: 会場名のように行が多い並びで、名前を右寄せにして行を詰める（T-05 の diverge と同じ高さ）
// named: 札に艇番と選手名を並べて左に寄せる（G4 T-23）
// fixedScale: 目盛りを scaleMax で止め、超えた棒は右端で切って切れ目を描く（値の文字は実の値）。少ない走数の1回の大穴で
// 目盛りが伸び、ほかの艇の棒がつぶれるのを防ぐ（G4 T-23 のファン評価）
function PlainRateBars({
  title, rows, scaleMax, refPct, refTick, refLabel, countLabel, labelWidth = "2rem",
  step = STEP, format = (v) => `${v.toFixed(1)}%`, tickFormat = fmtTick, dense = false,
  named = false, fixedScale = false,
}) {
  const top = Math.max(refPct ?? 0, ...rows.map((r) => r.pct));
  const max = fixedScale ? scaleMax : Math.max(scaleMax, Math.ceil(top / step) * step);
  const at = (pct) => `${(Math.min(pct, max) / max) * 100}%`;
  const mods = `${dense ? " rb--dense" : ""}${named ? " rb--named" : ""}`;
  return (
    <figure className={`rb${mods}`} style={{ "--rb-label": labelWidth, "--rb-steps": max / step }}>
      <figcaption className="rb-title">{title}</figcaption>
      <ul className="rb-rows">
        {rows.map((r) => (
          <li key={r.key} className="rb-row">
            <span className="rb-label">{r.label}</span>
            <span className="rb-track">
              <span className={`rb-bar${r.pct > max ? " rb-bar--over" : ""}`} style={{ width: at(r.pct) }} />
              {refPct != null && <span className="rb-ref" style={{ left: at(refPct) }} />}
            </span>
            <span className="rb-value">
              <strong>{format(r.pct)}</strong>
              <span className="rb-count">{countLabel(r)}</span>
            </span>
          </li>
        ))}
      </ul>
      <Ticks max={max} refPct={refPct} refTick={refTick} step={step} tickFormat={tickFormat} />
      {refPct != null && (
        <p className="rb-legend">
          <span className="rb-legend-line" aria-hidden="true" />
          {refLabel}
        </p>
      )}
    </figure>
  );
}
