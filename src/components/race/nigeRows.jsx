/**
 * データ出走表の「逃げ率・逃がし率」の1行（決まり手型の行の代わり。12/15 に2行で入れ、12/17 に1行へまとめた、オーナー 2026-12-17）。
 * コースは艇番（枠なりの想定コース）。同じ表の「想定コース1着率」と同じ取り方で、展示の後の進入は使わない。
 * 1号艇は逃げ率（1コースで走った走のうち決まり手が逃げの走の割合。勝ったのは本人）、
 * 2〜6号艇は逃がし率（そのコースで走った走のうち、1コースの艇に逃げで1着を取られた走の割合）。
 * どちらも選手本人のそのレースより前の走（当社データ全期間）から、枠別タブの逃がし率のカードと同じ式
 * （src/pure/nigashiStats.js の buildNigashiBreakdown）で数える。1号艇だけ、同じ走の1着率を添える（オーナー 2026-12-15 案C）。
 * 値の下に改行して全国の値を「(53%)」で出す（オーナー 2026-12-17）。全国は「1コースの艇が逃げで勝つレースの割合」で、
 * 1コースの逃げ率とも、2〜6コースのどの逃がし率とも同じ値になる（nationalNigashiBaseline の注釈）。
 * 値は「率＋走数」（「n/N」は日付に読めるので使わない、number-wording.md）。30走未満は薄い色（割合は出す）。金枠は付けない。
 * 期間と定義は行名の「?」へ（plan.md §14）
 */
import { buildCourseWinRate, buildNigashiBreakdown } from "../../pure/nigashiStats.js";
import { getDaysAgoJST } from "../../utils/dateUtils";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";

const slash = (date) => (date ? date.replaceAll("-", "/") : date);

// course: 艇番＝枠なりの想定コース
function cellOf(records, course) {
  if (records === undefined) return { pending: true };
  if (records === null) return { failed: true };
  return {
    b: buildNigashiBreakdown(records, course),
    w: course === 1 ? buildCourseWinRate(records, course) : null,
  };
}

// 6艇の走の端（最も早い日〜最も遅い日）。走が無ければ当社データの開始日〜レースの前日
function rangeOf(cells, raceDate) {
  const bs = cells.map((c) => c.b).filter((b) => b && b.from);
  const from = bs.reduce((m, b) => (m === null || b.from < m ? b.from : m), null);
  const to = bs.reduce((m, b) => (m === null || b.to > m ? b.to : m), null);
  return `${slash(from ?? RACE_PAGE_FROM)}〜${slash(to ?? getDaysAgoJST(1, raceDate ? new Date(`${raceDate}T00:00:00+09:00`) : undefined))}`;
}

export function buildNigeRows({ t, players, recordsByRacer, baseline, raceDate }) {
  const cells = new Map(
    players.map((p) => [p.number, cellOf(recordsByRacer[p.racerId], p.number)]),
  );
  const hasNational = Boolean(baseline && !baseline.empty);
  const national = hasNational
    ? t("dataTable.nigeHintNational", { pct: baseline.pct, from: slash(baseline.from), to: slash(baseline.to) }) +
      (raceDate && raceDate <= baseline.to ? t("dataTable.nigeHintLater") : "")
    : "";
  return [
    {
      key: "nigeNigashi",
      label: t("dataTable.rowNigeNigashi"),
      shortLabel: t("dataTable.rowNigeNigashiShort"),
      // どの艇がどちらの値かを行名の下の札で言う（艇ごとに値の意味が違うので「?」の中だけにしない）
      note: t("dataTable.nigeNigashiNote"),
      wrapNote: true,
      best: null,
      hintKey: "nigeNigashi",
      hintValues: { pct: hasNational ? baseline.pct : "—" },
      hintPeriod:
        t("dataTable.nigeHintPeriod", { range: rangeOf([...cells.values()], raceDate) }) + national,
      render: (p) => {
        const c = cells.get(p.number);
        if (!c || c.pending) return <span className="drt-skeleton" aria-hidden="true" />;
        if (c.failed) return "—";
        const { b, w } = c;
        const nationalLine = hasNational && (
          <span className="drt-sub drt-nige-national">{t("dataTable.nigeNational", { pct: baseline.pct })}</span>
        );
        if (b.n === 0)
          return (
            <span className="drt-value">
              <span className="drt-sub">{t("dataTable.nigeNoRuns")}</span>
              {nationalLine}
            </span>
          );
        return (
          <span className={`drt-value${b.n >= 30 ? "" : " drt-value--muted"}`} data-course={p.number}>
            {b.pct}%
            {nationalLine}
            <span className="drt-sub">{t("dataTable.nigeRuns", { n: b.n })}</span>
            {w && <span className="drt-sub">{t("dataTable.nigeWinRate", { pct: w.pct })}</span>}
          </span>
        );
      },
    },
  ];
}
