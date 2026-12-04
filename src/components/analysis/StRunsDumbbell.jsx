/**
 * 展示ST と本番ST を1走ごとに縦の棒で結ぶ図（T-24、オーナー 2026-12-03 承認）。○ 展示ST・● 本番ST、棒が短いほど
 * 展示と本番が近い。縦は上ほど早い。F の走は本番の位置に F の印だけ（棒を描かない）。
 * 展示の F・L も値を描かず、上の帯に印（展示の F でも start_timing は正の数で入るため。ファン評価 12/3 の P0）。
 * 押す・←→・Home・End で走を選ぶと、図の下の決まった枠に日付・会場・R と展示・本番・差（推移の図の共通の TrendPickFrame）。
 * 差は表の「ズレ」と同じ絶対値（向きは図の上下で見る）。
 * 「ズレ」の日平均は出さない（元の2つの値と、どちらが早かったかが消えるため）。
 * @param {{runs: Array<{raceId: string, date: string, venueCode: number, raceNo: number,
 *   exhibitionSt: number|null, exhibitionFlag: string|null, actualSt: number|null, actualFlag: string|null}>}} props
 *   getStRuns の行（古い順）
 */
import { useTranslation } from "react-i18next";
import { TrendPickFrame } from "../common/TrendLegend.jsx";
import "../common/TrendLegend.css";
import "./StRunsDumbbell.css";

const W = 340;
const H = 210;
// 上の帯は2段（上が展示の印、下が本番の印）。単位の札は図の外の上に置く（印と重ねない）
const PAD = { l: 34, r: 12, t: 38, b: 26 };
const EX_ROW = 9;
const AC_ROW = 25;
const STEP = 0.05;

const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const st2 = (v) => v.toFixed(2);

// 縦の範囲は値を 0.05 の刻みで包む（上下に余白）
function rangeOf(runs) {
  const vs = runs
    .flatMap((r) => [r.exhibitionSt, r.actualSt])
    .filter((v) => v != null);
  if (vs.length === 0) return { lo: 0, hi: 0.2 };
  const lo = Math.floor((Math.min(...vs) - 0.01) / STEP) * STEP;
  const hi = Math.ceil((Math.max(...vs) + 0.01) / STEP) * STEP;
  return { lo: Math.max(lo, 0), hi };
}

function rowOf(t, r) {
  const both = r.exhibitionSt != null && r.actualSt != null;
  return {
    label: `${md(r.date)} ${t(`venues.${r.venueCode}`)} ${r.raceNo}R`,
    items: [
      {
        label: t("table.exhibitionST"),
        tone: "lo2",
        value: r.exhibitionFlag ?? st2(r.exhibitionSt),
      },
      {
        label: t("result.columns.start"),
        tone: "hi1",
        value: r.actualFlag ?? (r.actualSt == null ? "—" : st2(r.actualSt)),
      },
      {
        label: t("inCaution.reasonDiff"),
        tone: "lo4",
        value: both ? st2(Math.abs(r.actualSt - r.exhibitionSt)) : "—",
      },
    ],
  };
}

// 上の帯の印（F・L）。凡例の ○ 展示ST・● 本番ST と同じ形で、展示は白抜きの丸・本番は塗った丸に字（色だけで分けない）。
// 押した後も薄くしない（ほかの走を薄くしても印は読めるように）
function Flags({ r, x }) {
  return (
    <>
      {r.exhibitionFlag && (
        <g className="strd-flag-ex">
          <circle cx={x} cy={EX_ROW} r={6.5} />
          <text x={x} y={EX_ROW + 3.5} textAnchor="middle">
            {r.exhibitionFlag}
          </text>
        </g>
      )}
      {r.actualFlag && (
        <g className="strd-flag-ac">
          <circle cx={x} cy={AC_ROW} r={6.5} />
          <text x={x} y={AC_ROW + 3.5} textAnchor="middle">
            {r.actualFlag}
          </text>
        </g>
      )}
    </>
  );
}

function Run({ r, x, y, dim }) {
  return (
    <>
      <g className="strd-run" opacity={dim ? 0.45 : 1}>
        {r.exhibitionSt != null && r.actualSt != null && (
          <line
            x1={x}
            x2={x}
            y1={y(r.exhibitionSt)}
            y2={y(r.actualSt)}
            className="strd-bar"
          />
        )}
        {r.exhibitionSt != null && (
          <circle cx={x} cy={y(r.exhibitionSt)} r={2.8} className="strd-ex" />
        )}
        {r.actualSt != null && (
          <circle cx={x} cy={y(r.actualSt)} r={2.8} className="strd-ac" />
        )}
      </g>
      <Flags r={r} x={x} />
    </>
  );
}

// 縦の目盛り（0.05 ごと）と横の日付（4か所）の札を1つの並びにして描く
function Axis({ lo, hi, y, n, x, runs }) {
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += STEP) ticks.push(Number(v.toFixed(2)));
  const at = [
    ...new Set([
      0,
      Math.round((n - 1) / 3),
      Math.round((2 * (n - 1)) / 3),
      n - 1,
    ]),
  ];
  const labels = [
    ...ticks.map((v) => ({
      k: `y${v}`,
      x: PAD.l - 4,
      y: y(v) + 4,
      a: "end",
      s: st2(v),
    })),
    ...at.map((i) => ({
      k: `x${i}`,
      x: x(i),
      y: H - 6,
      a: "middle",
      s: md(runs[i].date),
    })),
  ];
  return (
    <>
      {ticks.map((v) => (
        <line
          key={v}
          x1={PAD.l}
          x2={W - PAD.r}
          y1={y(v)}
          y2={y(v)}
          className="tl-grid"
        />
      ))}
      {labels.map((l) => (
        <text key={l.k} x={l.x} y={l.y} textAnchor={l.a} className="tl-tick">
          {l.s}
        </text>
      ))}
    </>
  );
}

export default function StRunsDumbbell({ runs }) {
  const { t } = useTranslation();
  if (runs.length === 0) return null;
  const n = runs.length;
  const { lo, hi } = rangeOf(runs);
  const x = (i) =>
    n > 1 ? PAD.l + ((W - PAD.l - PAD.r) * i) / (n - 1) : (W + PAD.l) / 2;
  const y = (v) => PAD.t + ((H - PAD.t - PAD.b) * (v - lo)) / (hi - lo);
  const xs = runs.map((_, i) => x(i));
  // 区切りは言語に依らない「 / 」（中黒は訳を通らない日本語になる）
  const label = `${t("table.exhibitionST")} / ${t("result.columns.start")}`;
  return (
    <div className="strd">
      <p className="strd-unit">{t("basicInfo.trend.unitSec")}</p>
      <TrendPickFrame
        xs={xs}
        width={W}
        resetKey={runs[0].raceId}
        ariaLabel={label}
        rowOf={(i) => rowOf(t, runs[i])}
      >
        {(pick) => (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            className="strd-svg"
            role="img"
            aria-label={label}
          >
            <Axis lo={lo} hi={hi} y={y} n={n} x={x} runs={runs} />
            {pick != null && (
              <line
                x1={xs[pick]}
                x2={xs[pick]}
                y1={2}
                y2={H - PAD.b}
                className="tl-pick-line"
              />
            )}
            {runs.map((r, i) => (
              <Run
                key={r.raceId}
                r={r}
                x={x(i)}
                y={y}
                dim={pick != null && pick !== i}
              />
            ))}
          </svg>
        )}
      </TrendPickFrame>
      <p className="strd-legend">
        <span className="strd-key strd-key-ex" aria-hidden="true" />{" "}
        {t("table.exhibitionST")}
        <span className="strd-key strd-key-ac" aria-hidden="true" />{" "}
        {t("result.columns.start")}
        {/* 描いた走の数（スマホ幅は直近50走に切るので、表のサンプル数と違いうる） */}
        <span className="strd-count">
          {t("analysis.motor.genTrend.runs", { n: runs.length })}
        </span>
      </p>
    </div>
  );
}
