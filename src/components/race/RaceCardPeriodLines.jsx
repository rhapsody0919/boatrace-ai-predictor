/**
 * ミニ出走表を開いたときの、6艇の公式の期ごとの全国勝率・平均ST の線（V-29・V-34、オーナー 2026-12-01 案B）。
 * 値は racer_period_stats の直近5期（getRacerPeriodStats。基本情報タブ・思考アシストと同じ cache で、開いたときだけ取る）。
 * 期ごとの級（その期の成績で決まった級）は線の下に艇ごとの1行で、線の点と同じ横の位置に書き、前の期から変わった級を太字にする。
 * 並べ方と座標の計算は src/pure/periodLinesLayout.js。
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
  periodLineEnds,
  gradeChangedAt,
  nudgeOf,
} from "../../pure/periodLinesLayout.js";
import { BOAT_COLORS, BOAT_LINE_COLORS } from "../../utils/colors";

const PAD = { l: 34, r: 62, t: 16 };
const PLOT_H = 124;
const AXIS_H = 30;
const ROW_H = 15;
// 線の色は公式の艇の色。白（1号艇）と黒（2号艇）は灰の縁を下に敷き、ライトでもダークでも見えるようにする
// （BOAT_LINE_COLORS の 1＝薄い灰・2＝文字色は、ダークで2号艇が白く1号艇と見分けられなかった。ファン評価 12/01 P1）
const LINE_OF = { ...BOAT_LINE_COLORS, 1: "#ffffff", 2: "#000000" };
const HALO = "#9ca3af";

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

// 艇番の色の小さな札
function Badge({ x, y, boat }) {
  const c = BOAT_COLORS[boat];
  return (
    <g>
      <rect
        x={x - 6}
        y={y - 9.5}
        width="12"
        height="12"
        rx="2"
        fill={c.bg}
        stroke="var(--border-hairline)"
      />
      <text
        x={x}
        y={y}
        className="rcpl-badge"
        textAnchor="middle"
        fill={c.text}
      >
        {boat}
      </text>
    </g>
  );
}

function Line({ l, metric, x, y }) {
  const xb = (i) => x(i) + nudgeOf(l.boat);
  return (
    <g data-boat={l.boat} className="rcpl-line">
      {periodLineSegments(l.cols, metric, xb, y).map((pts) => (
        <g key={pts[0]}>
          {l.boat <= 2 && (
            <polyline
              className="rcpl-halo"
              points={pts.join(" ")}
              fill="none"
              stroke={HALO}
              strokeWidth="3.4"
            />
          )}
          <polyline
            points={pts.join(" ")}
            fill="none"
            stroke={LINE_OF[l.boat]}
            strokeWidth="1.8"
          />
        </g>
      ))}
      {l.cols.map((c, i) =>
        c?.[metric] == null ? null : (
          <circle
            key={i}
            cx={xb(i)}
            cy={y(c[metric])}
            r="2.6"
            fill={LINE_OF[l.boat]}
            stroke={l.boat <= 2 ? HALO : "none"}
          />
        ),
      )}
    </g>
  );
}

function GradeRows({ lines, x, top }) {
  const { t } = useTranslation();
  return (
    <g>
      <text x={4} y={top - 2} className="rcpl-tick">
        {t("raceCard.periodLines.gradeRow")}
      </text>
      {lines.map((l, r) => {
        const yy = top + ROW_H * r + 11;
        return (
          <g key={l.boat} data-grade-boat={l.boat}>
            <Badge x={PAD.l - 14} y={yy + 0.5} boat={l.boat} />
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

function Chart({ lines, periods, metric }) {
  const { t } = useTranslation();
  const [ref, W] = useFrameWidth();
  const x = (i) => PAD.l + ((W - PAD.l - PAD.r) * (i + 0.5)) / periods.length;
  const { y, ticks } = periodLineScale(lines, metric, PAD.t, PLOT_H);
  const base = PAD.t + PLOT_H;
  const gradeTop = base + AXIS_H + 14;
  return (
    <svg
      ref={ref}
      className="rcpl-svg"
      viewBox={`0 0 ${W} ${gradeTop + ROW_H * lines.length + 4}`}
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
          <text
            x={PAD.l - 4}
            y={y(g) + 3}
            className="rcpl-tick"
            textAnchor="end"
          >
            {g.toFixed(metric === "avgSt" ? 2 : 0)}
          </text>
        </g>
      ))}
      {metric === "avgSt" && (
        <text
          x={PAD.l - 4}
          y={PAD.t - 2}
          className="rcpl-tick"
          textAnchor="end"
        >
          {t("raceCard.periodLines.faster")}
        </text>
      )}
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
      {lines.map((l) => (
        <Line key={l.boat} l={l} metric={metric} x={x} y={y} />
      ))}
      {periodLineEnds(lines, metric, x, y).map((e) => (
        <g key={e.boat} className="rcpl-end">
          <line
            x1={e.px + 3}
            y1={e.py}
            x2={W - PAD.r + 10}
            y2={e.yy}
            className="rcpl-leader"
          />
          <Badge x={W - PAD.r + 18} y={e.yy + 3.5} boat={e.boat} />
          <text x={W - PAD.r + 28} y={e.yy + 3.5} className="rcpl-end-value">
            {e.v.toFixed(PERIOD_LINE_METRICS[metric].digits)}
          </text>
        </g>
      ))}
      <GradeRows lines={lines} x={x} top={gradeTop} />
    </svg>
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

export default function RaceCardPeriodLines({ players, raceDate }) {
  const { t } = useTranslation();
  const [metric, setMetric] = useState("winRate");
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
    <section
      className="rcpl"
      aria-label={t(
        metric === "avgSt"
          ? "raceCard.periodLines.titleSt"
          : "raceCard.periodLines.title",
      )}
    >
      <div className="rcpl-head">
        {/* 読み方（左が古い・横の札・記録なし・級の太字）は見出しの「?」へ（オーナー 2026-12-01「注釈は「?」へ」） */}
        <h4 className="rcpl-title">
          {t(
            metric === "avgSt"
              ? "raceCard.periodLines.titleSt"
              : "raceCard.periodLines.title",
          )}
          <TermHintButton
            termKey={
              metric === "avgSt" ? "periodLinesSt" : "periodLinesWinRate"
            }
          />
        </h4>
        <div className="rcpl-switch">
          {Object.keys(PERIOD_LINE_METRICS).map((k) => (
            <button
              key={k}
              type="button"
              className="rcpl-chip"
              aria-pressed={metric === k}
              onClick={() => setMetric(k)}
            >
              {t(`raceCard.periodLines.${k}`)}
            </button>
          ))}
        </div>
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
