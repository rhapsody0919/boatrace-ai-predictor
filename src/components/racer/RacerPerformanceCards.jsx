import { formatPercent, slashDate } from "../../utils/formatters";
import { formatSigned } from "../../pure/dataFormat.js";
import TermHintButton from "../race/TermHintButton";
import InlineFetchError from "../InlineFetchError";
import { useEffect, useState } from "react";
import RacerOfficialStatsChart from "./RacerOfficialStatsChart";
import { TREND_METRICS, metricOf, trendAxis } from "./RacerOfficialStatsLogic";
import { officialPeriodOf } from "../../pure/basicInfoStatsPeriodMeet.js";
import { getTodayJST } from "../../utils/dateUtils";
import { getDaysAgoJST } from "../../pure/jstDate.js";
import { getRacerTermStats } from "../../services/racerQueries7.js";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay.js";
import { termChartValues, termsAfterOfficial } from "../../pure/racerTermProgress.js";

// 選手ページの成績・調子（RacerPerformanceStats）のカード（選手調子・平均ST・会場×枠番の固定時）と勝率の推移

export function FormCard({ formSummary }) {
  return (
    <div className="racer-stat-card">
      <h3>全国勝率（約90日前との差）</h3>
      <div className="racer-stat-value-row">
        <span className="racer-stat-value">
          {formSummary.current_win_rate?.toFixed(2)}
        </span>
        {/* 差は符号つきの数字だけ。↑↓と緑・赤は偶然の幅を見ない判定なので外した（plan.md §14、オーナー 12/6） */}
        {formSummary.delta !== null && (
          <span className="racer-stat-delta">
            {formatSigned(formSummary.delta, 2)}
          </span>
        )}
      </div>
      <p className="racer-stat-note">
        約90日前:{" "}
        {formSummary.past_win_rate !== null
          ? formSummary.past_win_rate.toFixed(2)
          : "データなし"}
      </p>
    </div>
  );
}

function AvgStCard({ officialAvgSt, aggregatedStats }) {
  const period = officialAvgSt?.period
    ? `${slashDate(officialAvgSt.period.calcFrom)}〜${slashDate(officialAvgSt.period.calcTo)}`
    : undefined;
  return (
    <div className="racer-stat-card">
      {/* 全会場・全条件の値で、上の絞り込みには連動しない（連動すると「桐生での平均ST」と
          読まれていた、BOA-583）。絞り込み後の平均STは下の表。
          データ出走表と同じ二本立て（BOA-815）: 主は公式の出走表と同じ値（2桁）、注記に直近30走。
          集計の期間・集計の違いは本文に書かず「?」へ（plan.md §14、P-20）。走数は残す */}
      <h3>
        平均ST（公式）
        <TermHintButton termKey="racerAvgStCard" period={period} />
      </h3>
      <div className="racer-stat-value-row">
        <span className="racer-stat-value">
          {officialAvgSt?.avgSt != null ? officialAvgSt.avgSt.toFixed(2) : "—"}
        </span>
        {aggregatedStats?.flying_rate > 0 && (
          <span className="racer-stat-sub">
            F率 {(aggregatedStats.flying_rate * 100).toFixed(1)}%
            {/* 本数も書く。上の要約の F（公式の期の本数）と窓が違っても、本文だけで食い違いに見えない（ファン評価 P2）。
                flying_rate は F の走 ÷ 走数を4桁で丸めた値なので、掛け戻して丸めれば本数に戻る */}
            {aggregatedStats.total_races > 0
              ? `（${aggregatedStats.total_races}走中${Math.round(aggregatedStats.flying_rate * aggregatedStats.total_races)}本）`
              : ""}
            {/* F率は日次の集計（aggregate-racer-stats.js）で730日の窓を通らないので、記録の始まりだけから出す */}
            <TermHintButton termKey="racerFlyingRate" period={`${slashDate(RACE_PAGE_FROM)}以降`} />
          </span>
        )}
      </div>
      <p className="racer-stat-note">
        直近30走:{" "}
        {aggregatedStats?.avg_st_last_30 != null
          ? Number(aggregatedStats.avg_st_last_30).toFixed(3)
          : "—"}
      </p>
    </div>
  );
}

// 調子の場所: 最新の1走の到着待ちは同じ高さの枠、落ちたら失敗の表示
function FormSlot({ stats }) {
  if (stats?.failed?.includes("formSummary")) {
    return <InlineFetchError message="全国勝率の差を読み込めませんでした。" onRetry={stats.retry} />;
  }
  if (stats?.formPending) {
    return (
      <div className="racer-stat-card" aria-busy="true">
        <h3>全国勝率（約90日前との差）</h3>
        <div className="racer-stat-value-row">
          <span className="racer-stat-value">…</span>
        </div>
        <p className="racer-stat-note">読み込み中...</p>
      </div>
    );
  }
  return stats?.formSummary ? <FormCard formSummary={stats.formSummary} /> : null;
}

// 平均ST の場所: 2つの取得の片方でも落ちたら、値の欠けたカードでなく失敗の表示にする（「—」はデータなしに読める）
function AvgStSlot({ stats }) {
  const { officialAvgSt, aggregatedStats, failed, retry } = stats ?? {};
  if (failed?.includes("officialAvgSt") || failed?.includes("aggregatedStats")) {
    return <InlineFetchError message="平均STを読み込めませんでした。" onRetry={retry} />;
  }
  if (officialAvgSt?.avgSt == null && aggregatedStats?.avg_st_last_30 == null) return null;
  return <AvgStCard officialAvgSt={officialAvgSt} aggregatedStats={aggregatedStats} />;
}

/** 選手調子と平均ST（公式）のカード */
export function SummaryCards({ stats }) {
  return (
    <div className="racer-stat-cards-grid">
      <FormSlot stats={stats} />
      <AvgStSlot stats={stats} />
    </div>
  );
}

/**
 * 勝率の推移（公式の期ごと）。全国勝率を期ごとの段で描く（オーナー 2026-11-27「期ごとの段に1つ」）。前は出走表の
 * 全国勝率を日ごとに並べた折れ線（直近約90日、ほぼ平ら）と、公式成績の欄の期別の折れ線の2本があった。
 * 当地勝率は出さない（節ごとに会場が変わる値で、線でつなぐと会場の切り替わりが調子の上下に見える。number-scope.md §5）。
 * 2026-12-02 オーナー: 1着率・2連対率・3連対率・平均ST も切り替えて見られるように。既定は勝率で、見出しは選んだ指標の名前になる。
 * 縦軸は指標ごとに等間隔（trendAxis。勝率は winRateAxis、design-system.md、BOA-1196）
 */
const CHIP = {
  padding: "4px 12px",
  minHeight: "2.75rem",
  border: "1px solid var(--border-hairline)",
  borderRadius: "999px",
  background: "var(--surface-card)",
  color: "var(--text-primary)",
  fontSize: "var(--font-size-sm)",
  cursor: "pointer",
};
const CHIP_ON = { ...CHIP, background: "var(--brand-accent-primary)", borderColor: "var(--brand-accent-primary)", color: "var(--surface-page)", fontWeight: 700 };

// 公式の最後の期より後ろの半年（今期の途中、と公式が未取り込みの直前の半年）の値。
// 失敗は図を止めず、段の代わりに1行で知らせる（「データなし」に化けさせない）
const dayLabel = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
// 集計は毎晩（racer_term_stats の更新）なので、日中は前日までの値。今期の初日の当日だけは今日を出す
const lastDay = (start, today) => {
  const yesterday = getDaysAgoJST(1);
  return yesterday >= start ? yesterday : today;
};
const monthsOf = (start) => {
  const [y, m] = start.split("-").map(Number);
  return { from: `${String(y).slice(2)}年${m}月〜`, to: m === 5 ? "10月" : "4月" };
};

function useTermMid(racerId, lastRange) {
  const [load, setLoad] = useState(null);
  const today = getTodayJST();
  const key = `${racerId}|${lastRange}|${today}`;
  useEffect(() => {
    const terms = racerId ? termsAfterOfficial(lastRange, today) : [];
    if (terms.length === 0) return undefined;
    let cancelled = false;
    Promise.all(terms.map((t) => getRacerTermStats(racerId, t.start)))
      .then((all) => {
        if (cancelled) return;
        const mids = terms.map((t, i) => {
          const v = termChartValues(all[i]);
          return v && { ...v, start: t.start, current: t.current, ...(t.current ? { from: monthsOf(t.start).from, to: dayLabel(lastDay(t.start, today)) } : monthsOf(t.start)) };
        });
        setLoad({ key, mids });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("当サイト集計の半年の取得エラー:", err?.message);
        setLoad({ key, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [key, racerId, lastRange, today]);
  return load?.key === key ? load : null;
}

export function WinRateChart({ steps, racerId }) {
  const [metricKey, setMetricKey] = useState("winRate");
  const term = useTermMid(racerId, steps.chartData.at(-1)?.range);
  if (!(steps.chartData.length > 0)) return null;
  const metric = metricOf(metricKey);
  // 足す段は、その指標の値がある所まで（間を抜かして隣り合わせない。平均ST は件数の表に無いので出ない）
  const given = term?.mids ?? [];
  const firstLacking = given.findIndex((m) => !m || m.values[metricKey] == null);
  const mids = firstLacking < 0 ? given : given.slice(0, firstLacking);
  // 縦軸は公式の期だけで決める（走数の少ない集計中の値で軸が広がり、公式の推移が平らに潰れた。ファン評価 2026-12-02）
  const axis = metricKey === "winRate" ? steps.rateAxis : trendAxis(steps.chartData, metricKey);
  const inUse = officialPeriodOf(getTodayJST());
  return (
    <div className="racer-stat-chart">
      <h3>{metric.name}の推移（公式の期ごと）</h3>
      <div role="group" aria-label="図に出す指標" style={{ display: "flex", flexWrap: "wrap", gap: "var(--spacing-1)", margin: "0 0 var(--spacing-2)" }}>
        {TREND_METRICS.map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === metricKey} data-metric={m.key}
            style={m.key === metricKey ? CHIP_ON : CHIP} onClick={() => setMetricKey(m.key)}>
            {m.name}
          </button>
        ))}
      </div>
      {axis ? (
        <RacerOfficialStatsChart
          chartData={steps.chartData}
          rateAxis={axis}
          metric={metricKey}
          inUseKey={inUse ? `${inUse.periodYear}-${inUse.periodNo}` : null}
          mids={mids}
        />
      ) : (
        <p className="racer-stat-note">この指標の公式の値がありません</p>
      )}
      {term?.failed && <p className="racer-stat-note" data-testid="rps-mid-failed">今期の途中の成績（当サイトの集計）を読み込めませんでした</p>}
    </div>
  );
}

function VcCard({ title, value, note }) {
  return (
    <div className="racer-stat-card">
      <h3>{title}</h3>
      <span className="racer-stat-value">{value}</span>
      <p className="racer-stat-note">{note}</p>
    </div>
  );
}

const rateOrDash = (v) => (v !== null ? formatPercent(v) : "-");
const returnOrDash = (v) => (v !== null ? `${v.toFixed(0)}%` : "-");

/** 会場・枠番を両方固定したときの7枚のカード */
export function VcCards({ vc, vcData }) {
  if (!(vc.vcVenueFixed && vc.vcBoatFixed && vcData && vcData.n > 0))
    return null;
  return (
    <div className="racer-stat-cards-grid racer-vc-cards-grid">
      <VcCard
        title="1着率"
        value={rateOrDash(vcData.winRate)}
        note={
          <>
            {vcData.win}回/{vcData.n}回
          </>
        }
      />
      <VcCard
        title="2連率"
        value={rateOrDash(vcData.top2Rate)}
        note={
          <>
            {vcData.top2}回/{vcData.n}回
          </>
        }
      />
      <VcCard
        title="3連率"
        value={rateOrDash(vcData.top3Rate)}
        note={
          <>
            {vcData.top3}回/{vcData.n}回
          </>
        }
      />
      <VcCard
        title="単勝回収率"
        value={returnOrDash(vcData.returnRate)}
        note={<>{vcData.n}回</>}
      />
      <VcCard
        title="複勝回収率"
        value={returnOrDash(vcData.placeReturnRate)}
        note={<>{vcData.n}回</>}
      />
      {/* 上の平均STカード（0.175）と桁をそろえる（BOA-624） */}
      <VcCard
        title="平均ST"
        value={vcData.avgSt !== null ? vcData.avgSt.toFixed(3) : "-"}
        note={<>{vcData.stN}回</>}
      />
      <VcCard
        title="平均展示タイム"
        value={
          vcData.avgExhibitionTime !== null
            ? vcData.avgExhibitionTime.toFixed(2)
            : "-"
        }
        note={<>{vcData.exN}回</>}
      />
    </div>
  );
}
