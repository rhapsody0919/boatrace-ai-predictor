import { ASSIST_COPY } from "../../../data/thinkingAssistCopy";

const pct0 = (v) => Math.round(v * 100);
const pct1 = (v) => (v * 100).toFixed(1);
const comma = (n) => n.toLocaleString("ja-JP");

/**
 * 名前の横は「15%（全国 17%）」。高め・低めの札とぶれ幅の帯は出さない
 * （2026-11-29 オーナー決定、色なしで B の「63%（全国55%）」と同じ形。plan.md §14 の値と比べる相手）
 */
export function BaseBarLabel({ label, rate, base, v, few, labelRate }) {
  return (
    <span className="ta-bar-label">
      {label} {labelRate && <b className="ta-num">{pct0(rate)}%</b>}
      {base != null && (
        <span className="ta-num">{ASSIST_COPY.baseInline(pct0(base))}</span>
      )}{" "}
      {v && few && <span className="ta-tag">{ASSIST_COPY.roughFew}</span>}
    </span>
  );
}

export function BaseBarTrack({ rate, base, refRate }) {
  return (
    <span className="ta-bar-track" aria-hidden="true">
      <span className="ta-bar-fill" style={{ width: `${rate * 100}%` }} />
      {base != null && (
        <span className="ta-baseline" style={{ left: `${base * 100}%` }} />
      )}
      {refRate != null && (
        <span className="ta-bar-ref" style={{ left: `${refRate * 100}%` }} />
      )}
    </span>
  );
}

export function BaseBarValue({ rate, open }) {
  return (
    <span className="ta-num" style={{ textAlign: "right" }}>
      {pct0(rate)}%
      {/* 押すと件数とぶれ幅が開くことの手がかり（PR4 の UI/UX デザイナーのレビュー P2-6） */}
      <span className="ta-bar-more-mark" aria-hidden="true">
        {open ? "▾" : "›"}
      </span>
    </span>
  );
}

export function BaseBarMore({ v, k, n, rate, base, lo, hi }) {
  return (
    <p className="ta-bar-more ta-num">
      {/* i18n-allow: 思考アシストとレース詳細の龍神ヒントの日本語の画面だけで出すシートの部品 */}
      {v
        ? ASSIST_COPY.baseMore(
            pct1(base),
            Number(((rate - base) * 100).toFixed(1)),
            comma(k),
            comma(n),
            pct0(lo),
            pct0(hi),
          )
        : `${comma(k)}/${comma(n)}件・ぶれ幅${pct0(lo)}〜${pct0(hi)}%`}
    </p>
  );
}
