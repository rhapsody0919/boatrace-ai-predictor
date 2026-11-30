// 「?」の吹き出しの中身。period があれば頭に「集計期間: …」の1行と区切り線を出し、無ければ説明だけ（今までと同じ）。
// 集計期間の書き方は indicator-parts/plan.md §14（案B、オーナー 2026-11-30）
export default function TermHintPopoverBody({
  explanation,
  period = undefined,
  periodLabel = "",
}) {
  if (!period) return explanation;
  return (
    <>
      <span className="term-hint__period">
        <strong>{periodLabel}</strong>: {period}
      </span>
      <span className="term-hint__body">{explanation}</span>
    </>
  );
}
