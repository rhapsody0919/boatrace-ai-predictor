/**
 * raceIndicators の行定義（平均ST・ST・展示ST・展示タイム）
 */
import { formatExhibitionSt, slashDate } from "../../utils/formatters";
import { EMPTY } from "../../pure/dataFormat.js";
import { rowFromIndicator } from "./raceIndicatorsRowDefs";
import { rankTiers } from "../../pure/compareBaseline.js";

export function buildStRows(c) {
  const { t, ph, players, analysis, stByBoat, officialPeriod } = c;
  const data = { players, analysis };
  const avgSt = rowFromIndicator(t, data, "racer.avgSt.official", "avgSt");
  const avgSt30 = rowFromIndicator(t, data, "racer.avgSt.last30", "avgSt30");
  const st = rowFromIndicator(t, data, "racer.exStGap.past", "st");
  const exSt = rowFromIndicator(t, data, "boat.exhibitionSt.today", "exSt");
  // 値が無ければ取得中の骨組みか「—」（出所ごとの pending、ph）
  const valueOr = (row, p, source, prefix = "") => {
    const { text } = row.text(p);
    return text === EMPTY ? (
      ph(source)
    ) : (
      <span className="drt-value">
        {prefix}
        {text}
      </span>
    );
  };
  return [
    // 平均ST は2行で出す（BOA-815、2026-10-10 ユーザー承認）。
    // 1行目は公式の出走表と同じ値（2桁、公式が2桁のため）。最良は表示桁で比べるので同じ値が並ぶことがある。
    // 2026-10-02 に3桁にした理由（2桁だと最良が5艇同時に光る）は、3桁の2行目で補う
    {
      ...avgSt,
      note: t("dataTable.rowAvgStOfficialNote"),
      // 期間は名前に入れず「?」に出す（「前期」と書くと5〜6月・11〜12月に意味がずれる。2026-10-10 ユーザー判断）
      ...(officialPeriod
        ? {
            hintKey: "avgStOfficialPeriod",
            hintValues: {
              from: slashDate(officialPeriod.calcFrom),
              to: slashDate(officialPeriod.calcTo),
            },
          }
        : {}),
      render: (p) => valueOr(avgSt, p, "officialAvgSt"),
    },
    { ...avgSt30, render: (p) => valueOr(avgSt30, p, "st30") },
    { ...st, render: (p) => valueOr(st, p, "stPredictability", "±") },
    {
      ...exSt,
      // 直前情報タブへ分離（BOA-304）: 発走30/15/10分前まで未確定のため
      category: "beforeInfo",
      // 6艇の上位と下位で1着の率に差が出るかを確かめていないので、金枠を付けず値だけ
      // （plan.md §14 の色の決まり、意味づけ 2026-11-30）
      best: null,
      render: (p) => {
        const row = stByBoat.get(p.number);
        const shown = formatExhibitionSt(
          row?.exhibition_st,
          row?.exhibition_start_flag,
        );
        if (shown === null) return ph("stPredictability");
        return row?.exhibition_start_flag ? (
          <span className="drt-value" title={t("dataTable.exStFlagTitle")}>
            {shown}
          </span>
        ) : (
          <span className="drt-value">{shown}</span>
        );
      },
    },
  ];
}

export function buildExhibitionRow(c) {
  const { t, ph, players, analysis, exByBoat } = c;
  const exhibition = rowFromIndicator(
    t,
    { players, analysis },
    "boat.exhibitionTime.today",
    "exhibition",
  );
  return [
    {
      ...exhibition,
      // 直前情報タブへ分離（BOA-304）: 発走30/15/10分前まで未確定のため
      category: "beforeInfo",
      // 6艇の上位2・下位2（意味づけ 2026-11-26。展示タイムの順位の効き目は stat-findings.md 6・80行）
      tiers: rankTiers(
        [...exhibition.values].map(([boat, v]) => ({ boat, value: v?.value ?? null })),
        "min",
        { digits: 2 },
      ),
      render: (p) => {
        const row = exByBoat.get(p.number);
        if (!row) return ph("exhibitionTime");
        if (row.exhibition_time !== null && row.exhibition_time !== undefined) {
          return <span className="drt-value">{exhibition.text(p).text}</span>;
        }
        if (
          row.avg_exhibition_time !== null &&
          row.avg_exhibition_time !== undefined
        ) {
          return (
            <span className="drt-value drt-sub">
              ({row.avg_exhibition_time.toFixed(2)})
              {/* 展示の前の代わりの過去の平均の母数（その選手の過去90日の走。raceQueries2.js の sample_count） */}
              {row.sample_count > 0 && (
                <>
                  {" "}
                  <span className="drt-nowrap">
                    {t("beforeInfo.sampleCount", { n: row.sample_count })}
                  </span>
                </>
              )}
            </span>
          );
        }
        return "—";
      },
    },
  ];
}
