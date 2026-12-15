/**
 * データ出走表の「逃げ率（1コース）」「逃がし率（2コース）」の2行（決まり手型の行の代わり、オーナー 2026-12-15）。
 * 6艇それぞれの選手本人の、そのレースより前の走（当社データ全期間）から、枠別タブの逃がし率のカードと同じ式
 * （src/pure/nigashiStats.js の buildNigashiBreakdown）で数える。1コースの逃げ率は、1コースで走った走のうち決まり手が逃げの走の割合
 * （勝ったのは1コースの艇＝本人）、2コースの逃がし率は、2コースで走った走のうち1コースの艇に逃げで1着を取られた走の割合。
 * 逃げ率の下には、同じ走（1コースで走った走）の1着率を添える（逃げ率は1着率を超えない。公式の想定コース1着率は期間が違うので、並べて読んで矛盾して見えないように、オーナー 2026-12-15 案C）。
 * 値は「率＋走数」（「n/N」は日付に読めるので使わない、number-wording.md）。30走未満は薄い色（割合は出す）。金枠は付けない（効き目を確かめていない）。
 * 期間と定義・全国の基準は行名の「?」へ（plan.md §14）
 */
import { buildCourseWinRate, buildNigashiBreakdown } from "../../pure/nigashiStats.js";
import { getDaysAgoJST } from "../../utils/dateUtils";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";

const slash = (date) => (date ? date.replaceAll("-", "/") : date);

const DEFS = [
  { key: "nige", course: 1, withWinRate: true, label: "dataTable.rowNige", short: "dataTable.rowNigeShort" },
  { key: "nigashiRate", course: 2, label: "dataTable.rowNigashi", short: "dataTable.rowNigashiShort" },
];

function cellOf(records, course) {
  if (records === undefined) return { pending: true };
  if (records === null) return { failed: true };
  return { b: buildNigashiBreakdown(records, course), w: buildCourseWinRate(records, course) };
}

// 6艇の走の端（最も早い日〜最も遅い日）。走が無ければ当社データの開始日〜レースの前日
function rangeOf(cells, raceDate) {
  const bs = cells.map((c) => c.b).filter((b) => b && b.from);
  const from = bs.reduce((m, b) => (m === null || b.from < m ? b.from : m), null);
  const to = bs.reduce((m, b) => (m === null || b.to > m ? b.to : m), null);
  return `${slash(from ?? RACE_PAGE_FROM)}〜${slash(to ?? getDaysAgoJST(1, raceDate ? new Date(`${raceDate}T00:00:00+09:00`) : undefined))}`;
}

export function buildNigeRows({ t, players, recordsByRacer, baseline, raceDate }) {
  return DEFS.map(({ key, course, label, short, withWinRate }) => {
    const cells = new Map(
      players.map((p) => [p.number, cellOf(recordsByRacer[p.racerId], course)]),
    );
    const national =
      baseline && !baseline.empty
        ? t("dataTable.nigeHintNational", {
            pct: baseline.pct,
            from: slash(baseline.from),
            to: slash(baseline.to),
          }) +
          (raceDate && raceDate <= baseline.to ? t("dataTable.nigeHintLater") : "")
        : "";
    return {
      key,
      label: t(label),
      shortLabel: t(short),
      best: null,
      hintKey: key,
      hintValues: { pct: baseline && !baseline.empty ? baseline.pct : "—" },
      hintPeriod: t("dataTable.nigeHintPeriod", {
        range: rangeOf([...cells.values()], raceDate),
      }) + national,
      render: (p) => {
        const c = cells.get(p.number);
        if (!c || c.pending) return <span className="drt-skeleton" aria-hidden="true" />;
        if (c.failed) return "—";
        const { b, w } = c;
        if (b.n === 0) return <span className="drt-sub">{t("dataTable.nigeNoRuns")}</span>;
        return (
          <span className={`drt-value${b.n >= 30 ? "" : " drt-value--muted"}`}>
            {b.pct}%
            <span className="drt-sub">{t("dataTable.nigeRuns", { n: b.n })}</span>
            {withWinRate && <span className="drt-sub">{t("dataTable.nigeWinRate", { pct: w.pct })}</span>}
          </span>
        );
      },
    };
  });
}
