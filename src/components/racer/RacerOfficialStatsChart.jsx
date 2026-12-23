/**
 * 選手ページの公式の期別成績の勝率を、期ごとの段で描く（P-12。オーナー 2026-11-27「期ごとの段に1つ」）。
 * レース詳細の基本情報の「勝率の推移（公式の期ごと）」の段（WinRateStepChart）と同じ見え方で、選手1人・全部の期。
 * 期の値はその期の間ずっと同じなので、点を結ぶ折れ線でなく横の段にする。期は1つおきに薄い帯で区切り、
 * 期の札は重ならない間隔で間引く（最新の期は必ず出す）。期の帯に触れる・押すと、その期の勝率・集計期間・走数を出す。
 * 縦の目盛りは整数の等間隔（winRateAxis、BOA-1196）。データは props（chartData・rateAxis）で受け取る（plan.md §13）。
 * 2026-12-02 オーナー: 勝率に加えて 1着率・2連対率・3連対率・平均ST を切り替えて見られるように（metric）。
 * 公式が今日使っている級を決めた期（inUseKey）を点線の枠で示し、横軸に成績を集め始めた月を添える（初心者が期の呼び名を読めなくても読める）
 */
import { useState } from "react";
import { GridLines } from "../race/basic-info/TrendChart";
import TermHintButton from "../race/TermHintButton";
import { metricOf } from "./RacerOfficialStatsLogic";
import { useChartWidth } from "../race/basic-info/useChartWidth.js";

const H = 236;
const PAD = { l: 34, r: 12, t: 26, b: 42 };
// 期の札の最小の間隔（px）。2段目の「25年11月〜」が約56px
const LABEL_GAP = 70;

// 「2025年後期」→「25後」
const shortLabel = (label) =>
  label.replace(/^\d{2}(\d{2})年(前|後)期$/, "$1$2");

// extra: 右端に足す段の数（集計中の期）。n は公式の期の数のまま
function geometry(chartData, rateAxis, W, extra = 0) {
  const n = chartData.length;
  const cw = (W - PAD.l - PAD.r) / (n + extra);
  const [lo, hi] = rateAxis.domain;
  const y = (v) => PAD.t + (H - PAD.t - PAD.b) * (1 - (v - lo) / (hi - lo));
  const x0 = (i) => PAD.l + cw * i;
  // 札は k 期おき。最新の期から数えて置き、最新は必ず出す
  const k = Math.max(1, Math.ceil(LABEL_GAP / cw));
  const labeled = (i) => (n - 1 - i) % k === 0;
  return { n, cw, y, x0, labeled };
}

// 横（その期の値）と縦（期の変わり目）。値の無い期（出走0）で切る
function stepPaths(chartData, key, x0, cw, y) {
  let flat = "";
  let rise = "";
  chartData.forEach((d, i) => {
    if (d[key] == null) return;
    const prev = chartData[i - 1];
    if (prev?.[key] != null)
      rise += ` M${x0(i)},${y(prev[key])} L${x0(i)},${y(d[key])}`;
    flat += ` M${x0(i)},${y(d[key])} L${x0(i) + cw},${y(d[key])}`;
  });
  return { flat, rise };
}

// 値の札は今の級を決めた期だけ（無ければ値のある最後の期）。2つ並べると、どちらが枠の値か読み違えた（ファン評価 2026-12-02）。
// ほかの期の値は帯に触れる・押すと吹き出しで出る
function ValueLabel({ chartData, metric, inUseIndex, x0, cw, y, W }) {
  const i = inUseIndex >= 0 && chartData[inUseIndex][metric.key] != null
    ? inUseIndex
    : chartData.findLastIndex((d) => d[metric.key] != null);
  if (i < 0) return null;
  // 札は帯より幅が広い。隣の期の段が札の高さに来ると数字を横切る（73.2% が 78.2% に見えた）ので、そのときは段の下に置く
  const at = y(chartData[i][metric.key]);
  const hit = [i - 1, i + 1].some((j) => {
    const v = chartData[j]?.[metric.key];
    return v != null && y(v) > at - 20 && y(v) < at;
  });
  return (
    <text
      x={Math.min(x0(i) + cw / 2, W - PAD.r - 16)}
      y={hit ? at + 16 : at - 6}
      className="rps-latest-value"
      textAnchor="middle"
    >
      {metric.fmt(chartData[i][metric.key])}
    </text>
  );
}

// 期の鍵（「2027-1」）→ その期の級を使い始める月（「2027年1月」）。前期は1月、後期は7月から
// （発表済みの期を「次の級を決める半年」と書くと、頭の「2027年1月から（公式発表）」と食い違った。ファン評価 2026-12-02）
const appliedFrom = (key) => {
  const [y, no] = String(key).split("-");
  return `${y}年${no === "1" ? 1 : 7}月`;
};

// 値が縦軸の範囲の外か（集計中の値は端に寄せて描くので、上の1行でそう断る）
const outOfAxis = (v, [d0, d1]) => v < Math.min(d0, d1) || v > Math.max(d0, d1);

// 「2025/11/01〜2026/04/30」→「25年11月〜26年4月」
const spanLabel = (range) =>
  (range ?? "").replace(/^\d{2}(\d{2})\/(\d{2})\/\d{2}〜\d{2}(\d{2})\/(\d{2})\/\d{2}$/, (_, a, b, c, e) => `${a}年${Number(b)}月〜${c}年${Number(e)}月`);

// 札の x（端の札が図の外に切れないよう、文字の半分の幅だけ内へ寄せる）
const tickX = (x, half, W) => Math.min(Math.max(x, PAD.l + half), W - PAD.r - half);

// 公式が今日使っている級を決めた期の点線の枠（初心者向けの言い方。期の呼び名は札と吹き出しにある）
function InUseFrame({ d, i, x0, cw, W }) {
  if (i < 0) return null;
  return (
    <g data-testid="rps-in-use">
      <rect x={x0(i)} y={PAD.t} width={cw} height={H - PAD.t - PAD.b} fill="none"
        stroke="var(--brand-accent-primary)" strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={Math.min(Math.max(x0(i) + cw / 2, PAD.l + 100), W - PAD.r - 100)} y={PAD.t - 8} textAnchor="middle"
        fontSize={12} fontWeight={700} fill="var(--brand-accent-primary)">今の級を決めた半年（{spanLabel(d.range)}）</text>
    </g>
  );
}

function PeriodTip({ d, metric, leftPct }) {
  return (
    <div
      className={`rps-tip${leftPct > 55 ? " is-flip" : ""}`}
      // 右端の帯では中身の幅で縮み、54px に潰れた（ファン評価 3周目）ので最小の幅を持たせる
      style={{ left: `${leftPct}%`, minWidth: "11rem" }}
    >
      <p className="rps-tip-line">
        {d.label}（集計 {d.range}）
      </p>
      <p className="rps-tip-line">
        {!(d.starts > 0)
          ? "出走なし"
          : d[metric.key] == null
            ? `${metric.name}は公式の値なし・${d.starts}走`
            : `${metric.name} ${metric.fmt(d[metric.key])}・${d.starts}走`}
      </p>
    </div>
  );
}

// 指のなぞりの位置（x）から期を引いて選ぶ。マウスは帯ごとの当たり（rps-hit）で選ぶ
// last: 選べる最後の番号（集計中の段があれば n、無ければ n - 1。隣の公式の期を拾わない）
function touchPick(e, W, last, cw, setPick) {
  if (e.pointerType !== "touch") return;
  const r = e.currentTarget.getBoundingClientRect();
  const x = ((e.clientX - r.left) * W) / r.width;
  const i = Math.min(last, Math.max(0, Math.floor((x - PAD.l) / cw)));
  setPick({ i, pinned: true });
}

// 横軸の札: 公式の呼び名（「25後」）と、その下に成績を集め始めた月。枠の隣の期には月を出さない
// （枠の下に別の期の月が来て、今の級をその月からの成績で決めたように読めた。ファン評価 2026-12-02）
function PeriodTicks({ chartData, labeled, inUseIndex, n, x0, cw, W, hasMid }) {
  return (
    <>
    {chartData.map((d, i) =>
      labeled(i) ? (
        <text
          key={d.label}
          // 狭い幅は右隣の「今期」の札（右端に右寄せ）と1語に読めないよう、自分の列の中で左へ3px寄せる
          x={x0(i) + cw / 2 - (hasMid && cw < 30 && i === n - 1 ? 3 : 0)}
          y={H - PAD.b + 16}
          data-label={d.label}
          className={`trc-tick rps-period${i === n - 1 ? " rps-latest" : ""}`}
          textAnchor="middle"
        >
          {shortLabel(d.label)}
        </text>
      ) : null,
    )}
    {chartData.map((d, i) =>
      labeled(i) && (inUseIndex < 0 || Math.abs(i - inUseIndex) !== 1) && !(hasMid && i === n - 1) ? (
        <text key={`f${d.label}`} x={tickX(x0(i) + cw / 2, 26, W)} y={H - PAD.b + 31} className="trc-tick rps-from" textAnchor="middle" fontSize={10}>
          {d.from}
        </text>
      ) : null,
    )}
    </>
  );
}

// 期の帯の当たり（触れる・押すと吹き出し）。出走のある期に data-starts
function HitBands({ chartData, x0, cw, pick, setPick }) {
  return (
    <>
    {chartData.map((d, i) => (
      <rect
        key={`h${d.label}`}
        className="rps-hit"
        data-starts={d.starts > 0 ? "1" : undefined}
        x={x0(i)}
        y={PAD.t}
        width={cw}
        height={H - PAD.t - PAD.b}
        fill="transparent"
        onPointerEnter={() =>
          !pick?.pinned && setPick({ i, pinned: false })
        }
        onClick={() =>
          setPick((p) =>
            p?.pinned && p.i === i ? null : { i, pinned: true },
          )
        }
      />
    ))}
    </>
  );
}

// 当サイトの記録から集計した半年（今期の途中、と公式がまだ取り込んでいない直前の半年）を右端の破線の段で
// （オーナー 2026-12-02「期の途中のデータも集計して公式以上の価値に」、2026-12-23「今期を含む推移も、点線で」）。
// 値は racer_term_stats から公式と同じ計算で集計（1,618人で公式と一致、窓口 2026-12-02）。走数が少なく揺れるので、
// 値と走数は図の上の行に灰の字で出す。直前の段からは細い点線でつなぐ（#4087 は実線の縦線がなく「急落」に見えるのを避けて切っていた。
// 灰の点線にして、公式の段（濃い実線）と区別する）。縦軸は公式の期だけで決め、範囲の外の値は端に寄せる
const clampY = (v, y, [d0, d1]) => y(Math.min(Math.max(v, Math.min(d0, d1)), Math.max(d0, d1)));

function MidSteps({ mids, prev, metric, n, x0, cw, y, domain, W }) {
  let from = prev == null ? null : y(prev); // 直前の段の高さ
  return mids.map((mid, k) => {
    const vy = clampY(mid.values[metric.key], y, domain);
    const start = from;
    from = vy;
    const i = n + k;
    return (
      <g key={mid.start} data-testid="rps-mid">
        {start != null && (
          <path d={`M${x0(i)},${start} L${x0(i)},${vy}`} fill="none" stroke="var(--text-secondary)" strokeWidth={1} strokeOpacity={0.6} strokeDasharray="1 3" strokeLinecap="round" />
        )}
        <rect x={x0(i)} y={PAD.t} width={cw} height={H - PAD.t - PAD.b} fill="none" stroke="var(--text-secondary)" strokeDasharray="2 2" />
        <path d={`M${x0(i)},${vy} L${x0(i) + cw},${vy}`} fill="none" stroke="var(--text-secondary)" strokeWidth={2.5} strokeDasharray="5 3" />
        <text x={cw < 30 && k === mids.length - 1 ? W - 1 : tickX(x0(i) + cw / 2, 20, W)} y={H - PAD.b + 16} className="trc-tick rps-period" textAnchor={cw < 30 && k === mids.length - 1 ? "end" : "middle"}>{mid.current ? (cw < 56 ? "今期" : "今期（途中）") : "前の期"}</text>
      </g>
    );
  });
}

// 図の下の説明。画面には1行だけ出し、指標・今の級を決めた半年で変わる中身は「?」の中に置く
// （オーナー 2026-12-23「スクショの文章が長いものは退避」。中身は消さない）
function hintTextOf({ chartData, metric, inUseIndex, n, mids }) {
  const hasMid = mids.length > 0;
  return [
    "1本の段が半年分の成績です（下の札は公式の呼び名と、成績を集め始めた月）。級は半年ごとに見直され、",
    inUseIndex >= 0
      ? `点線の枠の${spanLabel(chartData[inUseIndex].range)}の成績で今の級が決まりました。${
          inUseIndex < n - 1 ? `${hasMid ? "公式の最新の段" : "右端の段"}は${appliedFrom(chartData[n - 1].key)}から使う級を決めた半年（${spanLabel(chartData[n - 1].range)}、公式発表）です。` : ""
        }`
      : "11月〜翌年4月の成績でその年の7〜12月の級、5〜10月の成績で翌年1〜6月の級が決まります。",
    metric.key === "firstRate" ? "1着率＝公式の1着回数÷出走回数。" : "",
    metric.key === "avgSt" ? "平均ST は上ほど速いスタートです。" : "",
    metric.key === "winRate" ? "上の「全国勝率（約90日前との差）」は出走表の勝率で、集計の期間が違います。" : "",
    hasMid ? "右端の点線は、今期の途中（と、公式の値が取り込まれていない直前の半年）の成績で、公式の値ではありません（公式と同じ計算で当サイトが集計。取り込まれると公式の段に替わります。平均STは点線の段に出しません）。" : "",
    "期の帯に触れる・押すと、その期の値と走数が出ます。",
  ].join("");
}

function ChartNote(props) {
  return (
    <p className="racer-official-note">
      {props.mids.length > 0
        ? "右端の点線は当サイトの記録からの集計で、公式の値ではありません。"
        : "1本の段が半年分の公式の成績です。"}
      <TermHintButton termKey="racerOfficialTrend" explanation={hintTextOf(props)} />
    </p>
  );
}

// 集計した段の当たり（触れる・押すとその値と走数の吹き出し）。公式の期の帯（rps-hit）とは別
function MidHit({ i, x0, cw, pick, setPick }) {
  return (
    <rect className="rps-mid-hit" x={x0(i)} y={PAD.t} width={cw} height={H - PAD.t - PAD.b} fill="transparent"
      onPointerEnter={() => !pick?.pinned && setPick({ i, pinned: false })}
      onClick={() => setPick((p) => (p?.pinned && p.i === i ? null : { i, pinned: true }))} />
  );
}

// 図の上の行。今期（いつまで・何走）と、公式が未取り込みの直前の半年があればその行
function MidValueLines({ mids, metric, domain }) {
  return mids.map((mid) => (
    <p key={mid.start} className="rps-mid-value" data-testid="rps-mid-value" style={{ margin: "0 0 2px", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" }}>
      {`${mid.current ? `今期（${mid.from}${mid.to}まで）` : `前の期（${mid.from}${mid.to}、公式の値の反映待ち）`}: ${metric.name} ${metric.fmt(mid.values[metric.key])}（${mid.starts}走）${outOfAxis(mid.values[metric.key], domain) ? "。図の範囲の外なので、点線は端に置いています" : ""}`}
    </p>
  ));
}

export default function RacerOfficialStatsChart({ chartData, rateAxis, metric: metricKey = "winRate", inUseKey = null, mids = [] }) {
  const [ref, W] = useChartWidth();
  const [pick, setPick] = useState(null);
  const metric = metricOf(metricKey);
  const { n, cw, y, x0, labeled } = geometry(chartData, rateAxis, W, mids.length);
  const { flat, rise } = stepPaths(chartData, metric.key, x0, cw, y);
  const inUseIndex = chartData.findIndex((d) => d.key === inUseKey);
  const midRows = mids.map((m) => ({ label: m.current ? "今期（途中）・当サイト" : "前の期・当サイト", range: `${m.from}${m.to}`, starts: m.starts, ...m.values }));
  const picked = pick === null ? null : pick.i >= n ? midRows[pick.i - n] : chartData[pick.i];
  return (
    <div
      className="racer-official-chart"
      onPointerLeave={() => !pick?.pinned && setPick(null)}
    >
      <MidValueLines mids={mids} metric={metric} domain={rateAxis.domain} />
      <svg
        ref={ref}
        className="trc-svg rps-svg"
        // スマホは帯が約16px と狭いので、押したまま指でなぞって期を選べる（visual-designer 11/27）
        onPointerMove={(e) => touchPick(e, W, n - 1 + mids.length, cw, setPick)}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`期ごとの${metric.name}（公式）`}
      >
        {chartData.map((d, i) =>
          i % 2 === 0 ? (
            <rect
              key={d.label}
              x={x0(i)}
              y={PAD.t}
              width={cw}
              height={H - PAD.t - PAD.b}
              className="trc-band"
            />
          ) : null,
        )}
        <GridLines
          ticks={rateAxis.ticks}
          y={y}
          x1={PAD.l}
          x2={W - PAD.r}
          label={(g) => (metric.key === "avgSt" ? g.toFixed(2) : String(g))}
        />
        <InUseFrame d={chartData[inUseIndex]} i={inUseIndex} x0={x0} cw={cw} W={W} />
        <path className="rps-rise" d={rise} fill="none" />
        <path className="rps-step" d={flat} fill="none" />
        <ValueLabel chartData={chartData} metric={metric} inUseIndex={inUseIndex} x0={x0} cw={cw} y={y} W={W} />
        <PeriodTicks chartData={chartData} labeled={labeled} inUseIndex={inUseIndex} n={n} x0={x0} cw={cw} W={W} hasMid={mids.length > 0} />
        <MidSteps mids={mids} prev={chartData[n - 1]?.[metric.key]} metric={metric} n={n} x0={x0} cw={cw} y={y} domain={rateAxis.domain} W={W} />
        {picked && (
          <rect
            x={x0(pick.i)}
            y={PAD.t}
            width={cw}
            height={H - PAD.t - PAD.b}
            className="rps-picked"
          />
        )}
        <HitBands chartData={chartData} x0={x0} cw={cw} pick={pick} setPick={setPick} />
        {mids.map((m, k) => <MidHit key={m.start} i={n + k} x0={x0} cw={cw} pick={pick} setPick={setPick} />)}
      </svg>
      {picked && (
        <PeriodTip d={picked} metric={metric} leftPct={((x0(pick.i) + cw / 2) / W) * 100} />
      )}
      <ChartNote chartData={chartData} metric={metric} inUseIndex={inUseIndex} n={n} mids={mids} />
    </div>
  );
}
