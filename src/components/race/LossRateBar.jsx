/**
 * 0〜100% の横棒（まくられ・差され／逃がし率のカードで、本人と全国を同じ目盛りで並べる。
 * オーナー 12/16「全部推奨どおり」、案P）。値は隣の文字が持つので読み上げには出さない（aria-hidden）。
 * 全国は棒を副の色にして、本人の棒（主役の色）と色でなく濃さで見分ける。
 */
export default function LossRateBar({ pct, national = false }) {
  const w = Math.min(100, Math.max(0, Number(pct) || 0));
  return (
    <span className="loss-bar" aria-hidden="true">
      <span
        className={`loss-bar-fill${national ? " is-national" : ""}`}
        style={{ width: `${w}%`, minWidth: w > 0 ? undefined : 0 }}
      />
    </span>
  );
}
