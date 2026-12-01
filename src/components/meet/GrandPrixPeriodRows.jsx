/**
 * グランプリの特集の、出場18人の期ごとの成績の一覧（オーナー 2026-12-01、見本 v3 を承認）。
 * 1人1行で、最後の期の値・出走数・その前の期との差の灰の棒。獲得賞金の順に、トライアル2nd・1st の組で区切る。
 * 行を押すと、その1人を重ねた線（GrandPrixPeriodOverlay.jsx）で太く出す。値は src/pure/grandPrixPeriodTrend.js
 */
import { Link } from "react-router-dom";
import { stepLabelParts } from "../../pure/racerWinRateSteps.js";
import { GP_TREND_METRICS } from "../../pure/grandPrixPeriodTrend.js";
import "./GrandPrixPeriodRows.css";

/** 期の短い札（例 25/05〜10月、年をまたぐ期は 25/11〜26/04） */
const periodLabel = (p) => {
  const { from, to, month } = stepLabelParts(p);
  return month === null ? `${from}〜${to}` : `${from}〜${month}月`;
};
const fmt = (v, key) =>
  v.toFixed(GP_TREND_METRICS[key].digits) + GP_TREND_METRICS[key].unit;
const signed = (d, key) =>
  (d > 0 ? "+" : d < 0 ? "−" : "±") +
  Math.abs(d).toFixed(GP_TREND_METRICS[key].digits);

/** 差の灰の棒。0 を中央に、18人の差の最大で両側をそろえる */
function DiffBar({ d, max, k }) {
  if (d == null) return <span className="gpr-diff gpr-sub">—</span>;
  const w = max > 0 ? (Math.abs(d) / max) * 50 : 0;
  return (
    <span className="gpr-diff">
      <span className="gpr-diff-track">
        <span
          className="gpr-diff-fill"
          style={
            d >= 0
              ? { left: "50%", width: `${w}%` }
              : { right: "50%", width: `${w}%` }
          }
        />
      </span>
      <span className="gpr-diff-num">{signed(d, k)}</span>
    </span>
  );
}

const GROUPS = [
  [0, "gpr-group--2nd", "トライアル2ndから（賞金1〜6位）"],
  [6, "gpr-group--1st", "トライアル1stから（賞金7〜18位）"],
];

function Row({ r, i, k, max, on, onSel }) {
  return (
    // 行のどこを押しても選ぶ（番号だけでは375px で小さかった。名前は選手ページへのリンクのまま）
    <div
      data-toban={r.toban}
      role="row"
      className={`gpr-row${on ? " gpr-row--on" : ""}`}
      onClick={(e) =>
        !e.target.closest("a, button") && onSel(on ? null : r.toban)
      }
    >
      <span role="cell" className="gpr-row-name">
        <button
          type="button"
          className="gpr-pick"
          aria-pressed={on}
          aria-label={`${r.name}を図で太く出す`}
          onClick={() => onSel(on ? null : r.toban)}
        >
          {i + 1}
        </button>
        <Link to={`/racer/${r.toban}`} translate="no">
          {r.name}
        </Link>
      </span>
      <span role="cell" className="gpr-row-val">
        {r.last ? (
          <>
            <b>{fmt(r.last.v, k)}</b>
            <span className="gpr-sub">{r.last.starts}走</span>
          </>
        ) : (
          <span className="gpr-sub">記録なし</span>
        )}
      </span>
      <span role="cell">
        <DiffBar d={r.diff} max={max} k={k} />
      </span>
    </div>
  );
}

/**
 * @param {{trend: object, k: "winRate"|"top2Rate", sel: number|null, onSel: (toban: number|null) => void}} props
 *   trend は grandPrixPeriodTrend の戻り値（racers は獲得賞金の順の18人）
 */
export default function GrandPrixPeriodRows({ trend, k, sel, onSel }) {
  const max = Math.max(...trend.racers.map((r) => Math.abs(r.diff ?? 0)));
  const [prev, last] = trend.periods.slice(-2).map(periodLabel);
  return (
    <div
      className="gpr-rows"
      role="table"
      aria-label={`出場18人の${GP_TREND_METRICS[k].label}`}
    >
      <div className="gpr-row gpr-row--head" role="row">
        <span role="columnheader">選手</span>
        <span role="columnheader">{last}</span>
        <span role="columnheader">{prev}との差</span>
      </div>
      {GROUPS.map(([from, cls, label], g) => (
        <div key={cls} role="rowgroup">
          <p className={`gpr-group ${cls}`}>
            <span className="gpr-group-dot" />
            {label}
          </p>
          {trend.racers
            .slice(from, GROUPS[g + 1]?.[0] ?? trend.racers.length)
            .map((r, j) => (
              <Row
                key={r.toban}
                r={r}
                i={from + j}
                k={k}
                max={max}
                on={sel === r.toban}
                onSel={onSel}
              />
            ))}
        </div>
      ))}
    </div>
  );
}
