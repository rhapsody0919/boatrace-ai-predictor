/**
 * モータ情報タブの「今の値｜推移」の推移の中身（オーナー 2026-11-25 承認のモック改訂2、号機を足した形）。
 * このレースの6基を今の世代（そのレースの日以前で最新の入れ替えの後）の中だけで重ねる。
 * 率は公式の累積を節ごとの点（20走から）、展示タイムは直近30走の平均（24走から）。
 * 根拠は docs/design/indicator-parts/analysis/motor-trend-window.md
 * 取得は入口（モータ情報タブは MotorConditionChart）が useMotorGenerationRuns で行い、結果を gen で受け取る（plan.md §13）
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import BoatBadge from "../race/BoatBadge";
import InlineFetchError from "../InlineFetchError";
import MotorTrendChart from "./MotorTrendChart";
import TermHintButton from "../race/TermHintButton";
import MotorMeetTooltip from "./MotorMeetTooltip";
import {
  MOTOR_EXHIBITION_MIN_RUNS,
  MOTOR_RATE_MIN_RUNS,
  motorExhibitionMeetTrend,
  motorMeetTip,
  motorRateTrend,
  motorMeetFinals,
} from "../../pure/motorGenerationTrend.js";
import { formatGenerationDate } from "../../utils/motorGeneration";
import "../race/basic-info/TrendChart.css";
import "./MotorTrendChart.css";

// 展示タイムは検証した値（レース内の平均との差）と画面の値（秒の平均）が違うので、同じデータで評価し直すまで出さない
// （AGENTS「画面に出す推定量は評価した推定量と同じにする」）。部品と純関数は展示タイムにも対応している
// 展示タイムはレース内の平均との差（検証した値と同じ。オーナー 2026-11-25「B 差で作る」）。秒の平均は出さない
// 1着率は公式に無く当サイトが着順から出す（オーナー 2026-12-01）。見出し・「?」・吹き出しで公式の率と分ける
const METRICS = ["top1Rate", "top2Rate", "top3Rate", "exhibitionDiff"];
const isOwn = (metric) => metric === "top1Rate";
const isExDiff = (metric) => metric === "exhibitionDiff";
const minRunsOf = (metric) => (isExDiff(metric) ? MOTOR_EXHIBITION_MIN_RUNS : MOTOR_RATE_MIN_RUNS);
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** 「今の値｜推移」の切り替え（選手の成績比較と同じ見た目） */
// nowHint: 今の値の「?」に出す文（元の注記と同じ条件。clipped＝入れ替えで期間を限った、rowClick＝行を押すと推移が出る、
// best＝ベージュの地がある）。どれも無ければ「?」を出さない（ファン評価 12/01: 過去・入れ替え前のレースで画面と食い違った）
function nowHintValues(t, nowHint) {
  // clipped・rowClick・best は専用の文、parts（交換Nの数え方）・power（機力指数の意味）は一覧の下の注記と同じ文を引く
  // （オーナー 2026-12-15「モータータブは文字が多い」で画面の段落から「?」へ移した）。「?」の中の順もこの並び
  const lookup = { clipped: "genTrend.nowHint.clipped", rowClick: "genTrend.nowHint.rowClick", best: "genTrend.nowHint.best", parts: "partsCountNote", power: "powerIndexNote" };
  const keys = Object.keys(lookup);
  // 注記の頭の絵文字（💡）は「?」の中の文の途中に残るので外す
  const text = (k) => t(`analysis.motor.${lookup[k]}`).replace(/^💡\s*/u, "");
  return keys.some((k) => nowHint?.[k]) ? Object.fromEntries(keys.map((k) => [k, nowHint?.[k] ? text(k) : ""])) : null;
}

// 題の行。今の値（一覧）と推移は縦に両方出すので、2択の札は無い（オーナー 2026-12-12）。推移の題は .trc-head（推移の図の共通の見出し）、
// 今の値の題は同じ見た目の mtc-now-head
export function MotorViewHead({ view, metric, nowHint = null }) {
  const { t } = useTranslation();
  return (
    <div className={`${view === "now" ? "mtc-now-head" : "trc-head"} mtc-head`}>
      {/* 見出しは短くし、出どころ・数え方は横の札（6字以内）。375px で2行に折れない（取りまとめ 12/01、オーナー「この形で入れる」）。
          長い名（genTrend.title）は図の読み上げの名に残す */}
      <p className="trc-title">{t(view === "now" ? "analysis.motor.genTrend.nowTitle" : `analysis.motor.genTrend.titleShort.${metric}`)}</p>
      {/* 今の値の読み方（入れ替え前は別のモーター・行を押すと推移・ベージュの地）は「?」の中（取りまとめ 12/01） */}
      {view === "now" && nowHintValues(t, nowHint) && <TermHintButton termKey="motorGenNow" values={nowHintValues(t, nowHint)} />}
      {view === "trend" && <span className="mtc-tag">{t(`analysis.motor.genTrend.tag.${metric}`)}</span>}
      {/* 推移の読み方（点の意味・描かない区間・偶然の幅）は見出しの横の「?」の中（plan.md §14、オーナー 2026-11-28） */}
      {view === "trend" && (
        <TermHintButton
          // 横の軸・押し方・太線の説明も「?」の中（推移の図の共通の形、取りまとめ 12/01・オーナー「この形で入れる」）
          termKey={isExDiff(metric) ? "motorGenTrendExhibitionDiff2" : isOwn(metric) ? "motorGenTrendRate1" : metric === "top3Rate" ? "motorGenTrendRate3" : "motorGenTrendRate2"}
          values={{ n: MOTOR_RATE_MIN_RUNS, metric: t(`analysis.motor.genTrend.metric.${metric}`) }}
          period={t(isExDiff(metric) ? "analysis.motor.genTrend.periodExhibitionDiff" : isOwn(metric) ? "analysis.motor.genTrend.periodRate1" : "analysis.motor.genTrend.periodRate", {
            metric: t(`analysis.motor.genTrend.metric.${metric}`),
          })}
        />
      )}
    </div>
  );
}

/** 指標の札（モックどおり「今の値｜推移」の行の上に置く。推移のときだけ） */
export function MotorMetricChips({ metric, setMetric }) {
  const { t } = useTranslation();
  return (
    <div className="mtc-chips" role="group" aria-label={t("analysis.motor.genTrend.metricLabel")}>
      {METRICS.map((k) => (
        <button key={k} type="button" className="mtc-chip" aria-pressed={metric === k} onClick={() => setMetric(k)}>
          {t(`analysis.motor.genTrend.metric.${k}`)}
        </button>
      ))}
    </div>
  );
}

function seriesOf(rows, runsByMotor, metric, today) {
  const out = new Map();
  for (const r of rows) {
    const runs = runsByMotor[r.motor_number] ?? [];
    // 展示の差は節ごとの点（検証の exh_r30 と同じ時点: 節の初日より前の直近30走）。率と同じく右端は今日まで延ばす
    const s = isExDiff(metric) ? motorExhibitionMeetTrend(runs, { today }) : motorRateTrend(runs, metric, { today });
    if (s.length > 0) out.set(r.boat_number, s);
  }
  return out;
}

// 右端（最新）の値の字（図の右の札と同じ桁）
const endValue = (s, metric) => {
  if (!s?.length) return "—";
  const v = s[s.length - 1].value;
  if (!isExDiff(metric)) return v.toFixed(1);
  const a = Math.abs(v).toFixed(2);
  return a === "0.00" ? "±0.00" : `${v < 0 ? "−" : "+"}${a}`;
};

/** 太線にする艇を選ぶ札。1200px 以上は右の列で6基の一覧（艇番・号機・右端の値）になる（オーナー 11/25 の案 A、選手の推移と同じ形） */
function BoatMotorPicker({ rows, series, runsByMotor, selected, onSelect, showRuns, metric }) {
  const { t } = useTranslation();
  return (
    <div className="trc-boats mtc-boats">
      {!showRuns && (
        <div className="trc-boats-head" aria-hidden="true">
          <span>{t("basicInfo.trend.pickHint")}</span>
          <span>{t("basicInfo.trend.latest")}</span>
        </div>
      )}
      {rows.map((r) => (
        <button key={r.boat_number} type="button" className="trc-boat mtc-boat" aria-pressed={r.boat_number === selected}
          disabled={showRuns || !series.has(r.boat_number)} onClick={() => onSelect(r.boat_number)}
          aria-label={t("basicInfo.trend.selectBoat", { boat: r.boat_number })}>
          <BoatBadge n={r.boat_number} />
          <span className="trc-boat-name mtc-motor-no">{t("analysis.motor.genTrend.motorNo", { n: r.motor_number })}</span>
          {!showRuns && <span className="trc-boat-value">{endValue(series.get(r.boat_number), metric)}</span>}
          {showRuns && (
            <span className="mtc-motor-no">{t("analysis.motor.genTrend.runs", { n: (runsByMotor[r.motor_number] ?? []).length })}</span>
          )}
        </button>
      ))}
    </div>
  );
}

function TrendEmpty({ rows, data, metric, today, onShowNow }) {
  const { t } = useTranslation();
  if (data.generationStart === null) return <p className="trc-note">{t("analysis.motor.genTrend.noGeneration")}</p>;
  // 1着率は着順のある走から出すので、走数が足りていても結果が取れず描けないことがある。「入れ替えたばかり」と言わない（ファン評価 12/01）
  const enough = Object.values(data.runsByMotor ?? {}).some((r) => r.length >= minRunsOf(metric));
  const text = isOwn(metric) && enough
    ? t("analysis.motor.genTrend.emptyTop1")
    : t("analysis.motor.genTrend.empty", { date: formatGenerationDate(data.generationStart, { short: true }), days: dayDiff(data.generationStart, today) + 1, n: minRunsOf(metric) });
  return (
    <>
      <BoatMotorPicker rows={rows} series={new Map()} runsByMotor={data.runsByMotor} showRuns />
      <div className="mtc-empty">
        <p>{text}</p>
        <button type="button" className="mtc-to-now" onClick={onShowNow}>
          {t("analysis.motor.genTrend.toNow")}
        </button>
      </div>
    </>
  );
}

function TrendBody({ rows, data, series, metric, today, selected, onSelect, venueCode, fit }) {
  const { t } = useTranslation();
  const selRow = rows.find((r) => r.boat_number === selected);
  const selRuns = data.runsByMotor[selRow?.motor_number] ?? [];
  const runs = selRuns.length;
  // 節の点の吹き出し（オーナー 11/25 承認のモック）。率だけ（展示タイムは今は出さない）
  // 優出・優勝の印は率の図だけ（節の点が節の初日に打たれる図。F-044）
  const finalLabels = isExDiff(metric)
    ? null
    : new Map([...motorMeetFinals(selRuns)].map(([d, k]) => [d, t(`analysis.motor.genTrend.${k === "win" ? "finalWin" : "finalIn"}`)]));
  const renderTip = (p) => {
    const tip = motorMeetTip(selRuns, p.point.date, data.meets ?? [], { today });
    return tip && <MotorMeetTooltip tip={tip} venueCode={venueCode} metric={metric} {...p} />;
  };
  // 1200px 以上は左に図・右に6基の一覧と注記（.race-split、オーナー 11/25 の案 A）。それ未満は縦に並ぶ
  return (
    <div className="race-split trc-split">
      <div className="race-split__main">
        <MotorTrendChart seriesByBoat={series} metric={metric} selected={selected} generationStart={data.generationStart} today={today} renderTip={isExDiff(metric) ? null : renderTip} finalLabels={finalLabels} fit={fit} />
      </div>
      <div className="race-split__side">
        <BoatMotorPicker rows={rows} series={series} runsByMotor={data.runsByMotor} selected={selected} onSelect={onSelect} metric={metric} />
        {selRow && (
          <p className="mtc-selected">
            {t("analysis.motor.genTrend.selected", { boat: selected, n: selRow.motor_number, date: formatGenerationDate(data.generationStart), runs })}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * @param {{gen: {status: "idle"|"loading"|"ok"|"error", data: object|null}}} props gen は入口の useMotorGenerationRuns の結果
 */
export default function MotorGenerationTrend({ gen, venueCode, raceId, rows, metric, onShowNow, focusedBoat, onFocusBoat, fit = false }) {
  const { t } = useTranslation();
  const [localBoat, setLocalBoat] = useState(null);
  const sorted = [...rows].filter((r) => Number.isInteger(r.motor_number)).sort((a, b) => a.boat_number - b.boat_number);
  const { status, data } = gen;
  const today = raceId.slice(0, 10);
  const series = status === "ok" ? seriesOf(sorted, data.runsByMotor, metric, today) : new Map();
  const want = focusedBoat ?? localBoat ?? 1;
  const selected = series.has(want) ? want : [...series.keys()][0];
  const pick = (boat) => (onFocusBoat ? onFocusBoat(boat) : setLocalBoat(boat));
  return (
    <div className="trc-wrap trc-wrap--wide mtc-wrap">
      {(status === "loading" || status === "idle") && <p className="trc-note">{t("analysis.loading")}</p>}
      {status === "error" && <InlineFetchError />}
      {status === "ok" && series.size === 0 && <TrendEmpty rows={sorted} data={data} metric={metric} today={today} onShowNow={onShowNow} />}
      {series.size > 0 && <TrendBody rows={sorted} data={data} series={series} metric={metric} today={today} selected={selected} onSelect={pick} venueCode={venueCode} fit={fit} />}
    </div>
  );
}
