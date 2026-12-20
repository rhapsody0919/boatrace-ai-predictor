/**
 * ミニ出走表を開いたときの、6艇の公式の期ごとの全国勝率・平均ST の線（V-29・V-34、オーナー 2026-12-01 案B）。
 * 値は racer_period_stats の直近5期（getRacerPeriodStats。基本情報タブ・思考アシストと同じ cache で、開いたときだけ取る）。
 * 期ごとの級（その期の成績で決まった級）は線の下に艇ごとの1行で、線の点と同じ横の位置に書き、前の期から変わった級を○で囲む。
 * 並べ方と座標の計算は src/pure/periodLinesLayout.js。凡例（右端の札）・押した時点の値・線の色は推移の図の共通の
 * src/components/common/TrendLegend.jsx（2026-12-01）。
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "./TermHintButton.jsx";
import { getRacerPeriodStats } from "../../services/racerQueries4.js";
import { stepLabelParts } from "../../pure/racerWinRateSteps.js";
import {
  PERIOD_LINE_METRICS,
  periodLinesOf,
  periodLineScale,
  periodLineSegments,
  gradeChangedAt,
  nudgeOf,
} from "../../pure/periodLinesLayout.js";
import {
  TrendBadge,
  TrendSeries,
  EndLegend,
  TrendPickFrame,
} from "../common/TrendLegend.jsx";

const PAD = { l: 34, r: 62, t: 16 };
const PLOT_H = 124;
const AXIS_H = 30;
const ROW_H = 15;
// 図が広い（/my の部品など）ときは右端の札を PC で大きくする（RaceCardDataTable.css の ≥1200px）ので、札の間隔を広げる
const WIDE_W = 380;
// 指標ごとの見出し（全国2連率は V-32、オーナー 2026-12-03 案1「推移の部品を再利用」）
const TITLE_OF = {
  winRate: "raceCard.periodLines.title",
  top2Rate: "raceCard.periodLines.titleTop2",
  top3Rate: "raceCard.periodLines.titleTop3",
  avgSt: "raceCard.periodLines.titleSt",
};

// 見出しの「?」の説明（指標ごと。3連率は列が無く算出した値なので出し方も書く）
const HINT_OF = {
  winRate: "periodLinesWinRateGrade",
  top2Rate: "periodLinesWinRateGrade",
  top3Rate: "periodLinesTop3",
  avgSt: "periodLinesStGrade",
};

// 座標の幅を図の枠の実際の幅にする（カードは PC でも約300px。基本情報タブの useChartWidth は 343 より狭い枠で縮めるので、文字が9px を切った）
function useFrameWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = (px) => setW(Math.max(280, Math.floor(px)));
    fit(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => fit(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// 線と点。艇ごとに横へ少しずらす（同じ値の点が重なった。ファン評価 12/01）
function Line({ l, metric, x, y }) {
  const xb = (i) => x(i) + nudgeOf(l.boat);
  const dots = l.cols.flatMap((c, i) =>
    c?.[metric] == null ? [] : [[xb(i), y(c[metric])]],
  );
  return (
    <TrendSeries
      boat={l.boat}
      segments={periodLineSegments(l.cols, metric, xb, y)}
      dots={dots}
    />
  );
}

// 級の表。列は線の点と同じ横の位置。前の期から変わった級は○で囲み（太字は差が小さく見分けにくかった。オーナー 12/01）、
// 押した期の列は地の色を付けて図とつなげる。読み方は見出しの「?」へ
function GradeRows({ lines, x, top, pickI, rowH = ROW_H }) {
  const { t } = useTranslation();
  return (
    <g>
      <text x={4} y={top - 2} className="tl-tick">
        {t("raceCard.periodLines.gradeHead")}
      </text>
      {pickI != null && (
        <rect
          x={x(pickI) - 15}
          y={top}
          width="30"
          height={rowH * lines.length}
          rx="4"
          className="rcpl-grade-col"
        />
      )}
      {lines.map((l, r) => {
        const yy = top + rowH * r + 11 + (rowH - ROW_H) / 2;
        return (
          <g key={l.boat} data-grade-boat={l.boat}>
            <TrendBadge x={PAD.l - 14} y={yy - 3.5} boat={l.boat} />
            {l.cols.map((c, i) =>
              gradeChangedAt(l.cols, i) ? (
                <rect
                  key={`ring${i}`}
                  x={x(i) - 12}
                  y={yy - 10}
                  width="24"
                  height="13"
                  rx="6.5"
                  className="rcpl-grade-ring"
                />
              ) : null,
            )}
            {l.cols.map((c, i) => (
              <text
                key={i}
                x={x(i)}
                y={yy}
                textAnchor="middle"
                className={`rcpl-grade${gradeChangedAt(l.cols, i) ? " is-changed" : ""}`}
              >
                {c?.grade ?? "—"}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
}

// 横軸の期の札（成績を取った期間）。10px のまま（11px だと 300px の枠で隣の期の札とつながった）
function PeriodAxis({ periods, x, base }) {
  const { t } = useTranslation();
  return (
    <g>
      {periods.map((p, i) => {
        const { from, to, month } = stepLabelParts(p);
        return (
          <text
            key={p.calcFrom}
            data-period={p.calcFrom}
            x={x(i)}
            y={base + 13}
            className="rcpl-tick"
            textAnchor="middle"
          >
            <tspan x={x(i)}>{t("basicInfo.trend.stepFrom", { from })}</tspan>
            <tspan x={x(i)} dy="12">
              {month === null ? to : t("basicInfo.trend.stepMonth", { month })}
            </tspan>
          </text>
        );
      })}
    </g>
  );
}

function Chart({ lines, periods, metric }) {
  const { t } = useTranslation();
  const [ref, W] = useFrameWidth();
  const x = (i) => PAD.l + ((W - PAD.l - PAD.r) * (i + 0.5)) / periods.length;
  const { y, ticks } = periodLineScale(lines, metric, PAD.t, PLOT_H);
  const base = PAD.t + PLOT_H;
  const wide = W >= WIDE_W;
  const rowH = wide ? 20 : ROW_H;
  const gradeTop = base + AXIS_H + 14;
  const xs = periods.map((_, i) => x(i));
  const digits = PERIOD_LINE_METRICS[metric].digits;
  const ends = lines.flatMap((l) => {
    const i = l.cols.findLastIndex((c) => c?.[metric] != null);
    if (i < 0) return [];
    const v = l.cols[i][metric];
    return [
      {
        boat: l.boat,
        px: x(i) + nudgeOf(l.boat),
        y: y(v),
        value: v.toFixed(digits),
      },
    ];
  });
  const rowOf = (k) => {
    const { from, to, month } = stepLabelParts(periods[k]);
    return {
      label: `${t("basicInfo.trend.stepFrom", { from })}${month === null ? to : t("basicInfo.trend.stepMonth", { month })} ${t("raceCard.periodLines.pickLabel", { metric: t(`raceCard.periodLines.${metric}`) })}`,
      items: lines.map((l) => ({
        boat: l.boat,
        value: `${l.cols[k]?.grade ?? "—"} ${l.cols[k]?.[metric]?.toFixed(digits) ?? "—"}`,
      })),
    };
  };
  const plot = (pickI) => (
    <svg
      ref={ref}
      className="rcpl-svg"
      viewBox={`0 0 ${W} ${gradeTop + rowH * lines.length + 4}`}
      role="img"
      aria-label={t(`raceCard.periodLines.${metric}`)}
    >
      {ticks.map((g) => (
        <g key={g}>
          <line
            x1={PAD.l}
            x2={W - PAD.r + 4}
            y1={y(g)}
            y2={y(g)}
            className="rcpl-grid"
          />
          <text x={PAD.l - 4} y={y(g) + 3} className="tl-tick" textAnchor="end">
            {g.toFixed(metric === "avgSt" ? 2 : 0)}
          </text>
        </g>
      ))}
      {metric === "avgSt" && (
        <text x={PAD.l - 4} y={PAD.t - 2} className="tl-tick" textAnchor="end">
          {t("raceCard.periodLines.faster")}
        </text>
      )}
      <PeriodAxis periods={periods} x={x} base={base} />
      {lines.map((l) => (
        <Line key={l.boat} l={l} metric={metric} x={x} y={y} />
      ))}
      {pickI != null && (
        <line
          x1={x(pickI)}
          x2={x(pickI)}
          y1={PAD.t - 6}
          y2={base}
          className="tl-pick-line"
        />
      )}
      <EndLegend
        items={ends}
        x0={W - PAD.r + 18}
        top={PAD.t}
        bottom={base}
        gap={W >= WIDE_W ? 20 : 14}
        valueClassName="rcpl-end-value"
      />
      <GradeRows lines={lines} x={x} top={gradeTop} pickI={pickI} rowH={rowH} />
    </svg>
  );
  return (
    <TrendPickFrame
      xs={xs}
      width={W}
      resetKey={metric}
      ariaLabel={t(`raceCard.periodLines.${metric}`)}
      rowOf={rowOf}
    >
      {plot}
    </TrendPickFrame>
  );
}

// 取得の結果は、どの問い合わせの物かの鍵と一緒に持つ。鍵が今と違えば読み込み中（effect の中で消し直さない）
function usePeriodStats(players, raceDate) {
  const [attempt, setAttempt] = useState(0);
  const ids = players
    .map((p) => p.racerId)
    .filter(Boolean)
    .join(",");
  const key = `${ids}|${raceDate}|${attempt}`;
  const [state, setState] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    getRacerPeriodStats(ids.split(",").map(Number), raceDate).then(
      (result) => alive && setState({ key, result }),
      () => alive && setState({ key, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [ids, raceDate, key]);
  const current = state.key === key ? state : {};
  return { ...current, retry: () => setAttempt((a) => a + 1) };
}

// 指標の切り替えのボタン（押した指標を aria-pressed で示す）
function MetricSwitch({ metrics, metric, onPick }) {
  const { t } = useTranslation();
  return (
    <div className="rcpl-switch">
      {metrics.map((k) => (
        <button key={k} type="button" className="rcpl-chip" aria-pressed={metric === k} onClick={() => onPick(k)}>
          {t(`raceCard.periodLines.${k}`)}
        </button>
      ))}
    </div>
  );
}

// 描く指標と、押した時に呼ぶ物。固定（only）→ 呼び手の選び（chosen・onPick）→ 中の state の順
function useMetricChoice(only, chosen, onPick) {
  const [picked, setPicked] = useState("winRate");
  return [only ?? chosen ?? picked, onPick ?? setPicked];
}

// 切り替えに出す指標の既定（レース詳細・ミニ出走表。3連率は出さない）
const SWITCH_METRICS = Object.keys(PERIOD_LINE_METRICS).filter((k) => k !== "top3Rate");

// only を渡すと指標を1つに固定し、切り替えのボタンを出さない（/my のレースボードの期別の部品。指標1つが1部品）。
// metric・onMetric を渡すと選びを呼び手が持つ（/my の期別の推移は部品の保存の view に書く）。metrics は切り替えに出す指標
export default function RaceCardPeriodLines({
  players,
  raceDate,
  only = null,
  metric: chosen,
  onMetric,
  metrics = SWITCH_METRICS,
}) {
  const { t } = useTranslation();
  const [metric, setMetric] = useMetricChoice(only, chosen, onMetric);
  const { result, failed, retry } = usePeriodStats(players, raceDate);
  // 枠の中に出し、表（useRaceAnalysisData）の取得の失敗と分ける
  if (failed)
    return (
      <section className="rcpl rcpl--failed">
        <InlineFetchError onRetry={retry} />
      </section>
    );
  // 095 未適用（権限が無い）の環境は枠ごと出さない（基本情報タブと同じ）
  if (result?.state === "forbidden") return null;
  const { lines, missing, periods } = result
    ? periodLinesOf(result, players, raceDate)
    : { lines: [], missing: [] };

  return (
    <section className="rcpl" aria-label={t(TITLE_OF[metric])}>
      <div className="rcpl-head">
        {/* 読み方（左が古い・横の札・記録なし・級の○）は見出しの「?」へ（オーナー 2026-12-01「注釈は「?」へ」） */}
        <h4 className="rcpl-title">
          {t(TITLE_OF[metric])}
          <TermHintButton
            termKey={HINT_OF[metric]}
          />
        </h4>
        {!only && <MetricSwitch metrics={metrics} metric={metric} onPick={setMetric} />}
      </div>
      {!result ? (
        <p className="rcpl-note">{t("basicInfo.loading")}</p>
      ) : lines.length === 0 ? (
        <p className="rcpl-note">{t("basicInfo.trend.noRecord")}</p>
      ) : (
        <Chart lines={lines} periods={periods} metric={metric} />
      )}
      {/* 図に出ない艇と、図がどこで終わるかは、読み方ではなく今の表示の状態なので画面に出す */}
      {missing.length > 0 && lines.length > 0 && (
        <p className="rcpl-note">
          {t("raceCard.periodLines.noRecordBoats", {
            boats: missing.join(t("raceCard.periodLines.boatSep")),
          })}
        </p>
      )}
      {result?.latestImported === false && (
        <p className="rcpl-note">{t("raceCard.periodLines.pending")}</p>
      )}
    </section>
  );
}
