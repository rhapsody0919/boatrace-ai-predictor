// 「?」の吹き出しの中身。上から 意味 → 区切り線 → 集計期間 → 説明（読み方）→ 確かめた事 の段で出す
// （indicator-parts/plan.md §14「「?」の中の分け方」、オーナー 2026-11-30）。無い段は出さない。
// 区切り線は1本だけで、意味の後に引く。意味が無ければ今までどおり集計期間の後に引き、意味だけなら引かない。
// explanation が文字列なら小見出しを付けずに出す（意味と統計が混ざった今の termHints の文。段へ分けるのは台帳のレーン）。
// { reading, verified } なら「読み方」「確かめた事」の小見出しを付ける。
function Stage({ heading = undefined, className = "", children }) {
  return (
    <span className={`term-hint__stage ${className}`.trim()}>
      {heading && <strong className="term-hint__heading">{heading}</strong>}
      <span className="term-hint__text">{children}</span>
    </span>
  );
}

// 意味の段の下に続く段（集計期間・説明・読み方・確かめた事）。無い段は除く
function statStages({ parts, period, periodLabel, readingLabel, verifiedLabel }) {
  return [
    period && (
      <span key="period" className="term-hint__stage term-hint__period">
        <strong>{periodLabel}</strong>: {period}
      </span>
    ),
    parts.body && (
      <Stage key="body" className="term-hint__body">
        {parts.body}
      </Stage>
    ),
    parts.reading && (
      <Stage key="reading" heading={readingLabel}>
        {parts.reading}
      </Stage>
    ),
    parts.verified && (
      <Stage key="verified" heading={verifiedLabel}>
        {parts.verified}
      </Stage>
    ),
  ].filter(Boolean);
}

export default function TermHintPopoverBody({
  meaning = undefined,
  explanation,
  period = undefined,
  periodLabel = "",
  readingLabel = "",
  verifiedLabel = "",
}) {
  const parts =
    typeof explanation === "string" ? { body: explanation } : (explanation ?? {});
  const stats = statStages({ parts, period, periodLabel, readingLabel, verifiedLabel });
  if (!meaning) {
    // 意味の無い「?」は今までと同じ（説明だけ、または集計期間の1行と区切り線の後に説明）
    if (!period && stats.length === 1 && parts.body) return parts.body;
    return <>{stats}</>;
  }
  return (
    <>
      <Stage
        className={`term-hint__meaning${stats.length ? " term-hint__stage--ruled" : ""}`}
        heading={meaning.title}
      >
        {meaning.text}
      </Stage>
      {stats}
    </>
  );
}
