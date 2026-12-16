import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import RecentRunsTable from "../race/RecentRunsTable";
import TermHintButton from "../race/TermHintButton";
import RacerRunTrend from "./RacerRunTrend";
import { ST_TREND_ID } from "../../utils/racerPagePath";
import { NARROW_CHART_RUNS, raceTick } from "./racerPerformanceView";

// 選手ページの成績・調子（RacerPerformanceStats）の展示タイム・ST の推移とレース一覧（常時表示、ADR-0063）

// 「?」の頭の「集計期間」。データの最初の走の年月から作り、始まりの日は直書きしない（過去の走を足すと前へ伸びる）。
// スマホ幅は図だけ直近 N 走に絞るので、そのことも書く（点線の平均は全走。母数を取り違えない。visual-designer 11/27）
const sinceOf = (rows, isNarrow) => {
  const d = rows[0]?.run?.date;
  const since = d
    ? `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月以降・最大過去2年`
    : "";
  // 図は直近 N 走だけだが、点線の平均は全走の値（札に「全N走」）。範囲を取り違えないよう両方書く
  return isNarrow && rows.length > NARROW_CHART_RUNS
    ? `${since}（図は直近${NARROW_CHART_RUNS}走だけ。点線の平均は全走）`
    : since;
};

// 期間の平均の横線（点線）の札。カードと同じ桁（ST は3桁・展示は2桁）と母数（全N走）。絞り込みのときはその名前も
const avgOf = (value, digits, n, vcActive, vcLabel) =>
  value == null
    ? null
    : {
        cls: "avg",
        value,
        text: `平均 ${value.toFixed(digits)}`,
        sub: `${vcActive ? `${vcLabel}・` : ""}全${n}走`,
      };

// 今の級×同じ進入コースの全国平均（破線）の札（オーナー 2026-11-27、ファン4人の議論の推奨）
const baseOf = (base, grade) =>
  base == null
    ? null
    : {
        cls: "base",
        value: base.value,
        text: `${grade} ${base.value.toFixed(3)}`,
        sub: "同コース",
      };

function VcScope({ vcActive, vcLabel }) {
  return vcActive && <span className="racer-vc-scope">— {vcLabel}</span>;
}

/** 展示タイムの推移。履歴があれば1走ごと（共通の推移の図）、無ければ日次の集計 */
export function ExhibitionChart({ view, vcActive, vcLabel }) {
  const { vcData, hasVcData, exhibitionChartData, isNarrow, chartRuns } = view;
  const runs = hasVcData
    ? vcData.series.filter((d) => d.avg_exhibition_time != null)
    : [];
  const show = hasVcData ? runs.length > 0 : exhibitionChartData.length > 0;
  if (!show) return null;
  return (
    <div className="racer-stat-chart">
      <h3>
        展示タイムの推移
        <VcScope vcActive={vcActive} vcLabel={vcLabel} />
      </h3>
      {/* 図の前は凡例の1行だけ。読み方・操作は「?」へ（plan.md §14、オーナー 11/28） */}
      <p className="racer-stat-note">
        {hasVcData
          ? "点線は条件の全走の平均"
          : "日ごとの展示タイムの平均。下ほど速い"}
        {/* 期間は「?」の頭へ（plan.md §14、オーナー 2026-12-03）。履歴が無いときは日次の集計（過去90日）の説明 */}
        <TermHintButton
          termKey={hasVcData ? "racerExhibitionTrend" : "racerExhibitionDaily"}
          period={hasVcData ? sinceOf(runs, isNarrow) : "過去90日"}
        />
      </p>
      {hasVcData ? (
        <RacerRunTrend
          rows={chartRuns(runs)}
          metric="exhibition"
          label="展示タイムの推移"
          lines={[
            avgOf(vcData.avgExhibitionTime, 2, vcData.exN, vcActive, vcLabel),
          ]}
        />
      ) : (
        <DailyExhibitionChart data={exhibitionChartData} view={view} />
      )}
    </div>
  );
}

// 履歴が無いときの日次の平均（過去90日）。走ごとでないので吹き出しの飛び先が無く、今までの図のまま
function DailyExhibitionChart({ data, view }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="date"
          tickFormatter={raceTick}
          tick={{ fontSize: 11 }}
        />
        <YAxis
          tick={{ fontSize: 11 }}
          domain={["auto", "auto"]}
          tickFormatter={(v) => v.toFixed(2)}
          unit="秒"
          width={56}
        />
        <Tooltip
          formatter={(value) => [`${value?.toFixed(2)}秒`, "展示タイム"]}
          labelFormatter={view.raceLabelOf}
        />
        {/* 階段線（stepAfter）だと1走ごとの値が縦線に埋もれて傾向が読めなかった（BOA-583） */}
        <Line
          type="linear"
          dataKey="avg_exhibition_time"
          name="展示タイム"
          stroke="var(--brand-accent-primary)"
          strokeWidth={1.5}
          dot={{ r: 1.5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** STの推移（本番ST、履歴が2走以上のときだけ。共通の推移の図） */
export function StTrendChart({ view, vcActive, vcLabel, base }) {
  const { stBase, grade } = base ?? {};
  const { vcData, isNarrow, chartRuns } = view;
  if (!view.showStTrend) return null;
  const runs = vcData.series.filter(
    (d) => d.start_timing != null || d.flying != null,
  );
  return (
    <div className="racer-stat-chart racer-st-trend" id={ST_TREND_ID}>
      <h3>
        STの推移
        <VcScope vcActive={vcActive} vcLabel={vcLabel} />
      </h3>
      <p className="racer-stat-note">
        点線は条件の全走の平均
        <span style={{ whiteSpace: "nowrap" }}>
          （Fの走を除く）
          {/* 期間はデータの最初の走から作り、「?」の頭に出す（本番ST は 2025-12 から。直書きしない） */}
          <TermHintButton termKey="racerStTrend" period={sinceOf(runs, isNarrow)} />
        </span>
      </p>
      {/* 破線の凡例は別の行に（1行目の「（Fの走を除く）」が破線にも掛かって読めないように。visual-designer 11/28） */}
      {stBase != null && (
        <p className="racer-stat-note-base">
          破線は{grade}の同コースの全国平均
        </p>
      )}
      {/* トップST の金の印の凡例（オーナー承認 2026-12-10 のモック v5）。回数は図に描いた走の中で数える */}
      <p className="racer-st-top-legend">
        <span className="racer-st-top-legend-dot" aria-hidden="true" />
        トップST {chartRuns(runs).filter((d) => d.run?.isTopSt).length}回
        <span className="racer-st-top-legend-note">（6艇で一番速い ST）</span>
      </p>
      <RacerRunTrend
        rows={chartRuns(runs)}
        metric="st"
        topMarks
        label="STの推移"
        lines={[
          avgOf(vcData.avgSt, 3, vcData.stN, vcActive, vcLabel),
          baseOf(stBase, grade),
        ]}
      />
    </div>
  );
}

/** レース一覧（10走ずつのページ） */
export function RaceList({ vc, view, vcLabel }) {
  const { vcData, vcRaceTotalPages, vcRacePageRows } = view;
  const { vcRacePage, setVcRacePage } = vc;
  if (!(view.hasVcData && vcData.n > 0)) return null;
  return (
    <div className="racer-vc-race-list">
      <h3>
        レース一覧
        <VcScope vcActive={vc.vcActive} vcLabel={vcLabel} />
      </h3>
      <RecentRunsTable
        rows={vcRacePageRows}
        summaryBaseRows={vcData.matchedRaces}
      />
      {vcRaceTotalPages > 1 && (
        <div className="racer-vc-pager">
          <button
            type="button"
            disabled={vcRacePage <= 1}
            onClick={() => setVcRacePage((p) => p - 1)}
          >
            ← 前へ
          </button>
          <span>
            {vcRacePage} / {vcRaceTotalPages}ページ（全
            {vcData.matchedRaces.length}走）
          </span>
          <button
            type="button"
            disabled={vcRacePage >= vcRaceTotalPages}
            onClick={() => setVcRacePage((p) => p + 1)}
          >
            次へ →
          </button>
        </div>
      )}
    </div>
  );
}
