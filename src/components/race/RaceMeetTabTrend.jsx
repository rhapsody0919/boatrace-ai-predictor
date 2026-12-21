/**
 * RaceMeetTab の「6艇の推移」（レース単位）。同じ節・同じ水面を走った6艇を、共通の推移の図
 * （basic-info/TrendChart）1枚に重ねる（オーナー 2026-11-26「重ねて日付で」）。選んだ艇を太く、ほかは薄く、
 * 点の中に着順、点を押すと吹き出しとレースへの飛び先。横軸は日付（BOA-538。走数の違う艇の同じ横位置が
 * 別の日にならないよう、節の日を等間隔に並べて各走をその日の位置に置く）。下の6行は艇を選ぶ行で、前走と
 * 今節平均 ST・6艇中の順位を出す。値は RaceMeetTabModel の `buildMeetModel` の結果（m）で受け取る。
 */
import BoatBadge from "./BoatBadge";
import { lastStartTiming } from "../../pure/basicInfoStats.js";
import { trendScaleOf } from "../../pure/trendMetricScale.js";
import { dayTicksOf, pointOf } from "./meetTrendPoints";
import TrendChart from "./basic-info/TrendChart";
import TermHintButton from "./TermHintButton";
import "./basic-info/TrendChart.css";

export function TrendDayChart({ m }) {
  const { t, trendKey, trendRows, trendDates, selectedBoat, meetRows } = m;
  const labelOf = m.finishLabelOf;
  const selRows = new Map((meetRows ?? []).map((r) => [r.raceId, r]));
  // 今節をまだ走っていない艇（中止の翌日など）は線も札も無いので外す。空の並びは右端の札が読めず落ちる
  const seriesByBoat = new Map(
    trendRows
      .filter(({ runs }) => runs.length > 0)
      .map(({ player, runs, layout }) => [
        player.number,
        runs.map((r, j) =>
          pointOf(r, j, layout, {
            trendKey,
            labelOf,
            rowOf: (id) =>
              player.number === selectedBoat ? selRows.get(id) : null,
          }),
        ),
      ]),
  );
  if (seriesByBoat.size === 0) return null;
  const xTicks = dayTicksOf(trendDates);
  const baseScale = trendScaleOf(trendKey === "st" ? "meetDaySt" : "meetDayExhibition");
  // 艇を選んでいない図（/my のレースボード）は、6本を薄くせず同じ太さで描き、吹き出しの枠を取らない（今節タブは必ず1艇を選ぶので変わらない）
  const noSelection = selectedBoat == null;
  return (
    <TrendChart
      seriesByBoat={seriesByBoat}
      metric={trendKey}
      scale={noSelection ? { ...baseScale, dimOthers: false } : baseScale}
      compactTip={noSelection}
      selected={selectedBoat}
      label={t("meetTab.compareTrendTitle")}
      lineClass="rmt-trend-series"
      xTicks={xTicks}
    />
  );
}

function TrendMetricChips({ m }) {
  const { t, trendMetric, setTrendMetric } = m;
  return (
    <div className="rmt-metric-chips" role="group">
      {[
        { key: "st", label: t("meetTab.compareTrendSt") },
        { key: "exhibition", label: t("meetTab.compareTrendEx") },
      ].map((chip) => (
        <button
          key={chip.key}
          type="button"
          className={`rmt-metric-chip${trendMetric === chip.key ? " is-active" : ""}`}
          onClick={() => setTrendMetric(chip.key)}
          aria-pressed={trendMetric === chip.key}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

function TrendStAvg({ m, p }) {
  const { t, meetStRanks } = m;
  const stAvg = meetStRanks.find((row) => row.boat === p.number);
  return (
    <span className="rmt-trend-st-avg">
      {stAvg.avg === null
        ? // 何を出さないかを頭に書く（「2走のため出さない」だけでは主語が無かった。審査の6点目、オーナー承認 12/9）
          t("meetTab.trendStAvgTooFewSubject", { n: stAvg.n })
        : t("meetTab.trendStAvg", {
            avg: stAvg.avg.toFixed(2),
            rank: stAvg.rank,
            n: stAvg.n,
          })}
    </span>
  );
}

function TrendRow({ m, row }) {
  const { player: p, runs } = row;
  const { trendKey, selectedBoat, onFocusBoat } = m;
  // 右端の「前走」。STは直前がFならFと出す（BOA-597）。展示はFでも
  // 走っている（展示タイムはある）ので、数値のある最後の走のまま
  const lastRun = lastStartTiming(runs, {
    valueOf: (r) => r[trendKey],
    markOf: (r) =>
      trendKey === "st" && (r.finish === "F" || r.finish === "L")
        ? r.finish
        : null,
  });
  return (
    <li>
      {/* 行全体を1つのボタンにする（BOA-550）。押すと図の太線と下の詳細の艇が替わる */}
      <button
        type="button"
        className="rmt-trend-row"
        onClick={() => onFocusBoat(p.number)}
        aria-pressed={p.number === selectedBoat}
      >
        <span className="rmt-trend-label">
          {/* 艇番は表・一覧の正の丸（M 規則4、design-system.md 決まり7） */}
          <BoatBadge n={p.number} className="rmt-boat-chip" />
          <span className="rmt-name" translate="no">
            {p.name?.replace(/\s+/g, "")}
          </span>
        </span>
        <span className="rmt-trend-last">
          {lastRun === null ? "—" : (lastRun.mark ?? lastRun.value.toFixed(2))}
        </span>
        {trendKey === "st" && <TrendStAvg m={m} p={p} />}
      </button>
    </li>
  );
}

// 横軸の期間と、行を押すと下が変わること。どちらも
// 「点を押したら情報が出る」より先に要る、というファン評価の結論
// （2026-09-29、BOA-495）
function TrendRange({ m }) {
  const { t, sp, trendRange, trendNoRaceDays, mdList } = m;
  if (!trendRange) return null;
  return (
    <p className="rmt-trend-range">
      {t("meetTab.trendAxisLabel")}
      {/* 期間は「?」の頭へ（plan.md §14、オーナー 2026-12-03）。読み方は見出しの「?」へ移し、
          ここは日付の意味（集計期間）だけ（審査の5点目、オーナー承認 12/9）。
          1日だけの節で「9/20〜9/20」と書かない（BOA-538 ファン評価） */}
      <TermHintButton
        termKey="meetTrendAxis"
        explanation=""
        period={
          trendRange.from === trendRange.to
            ? t("meetTab.trendPeriodOneDay", { day: trendRange.from })
            : t("meetTab.trendPeriod", trendRange)
        }
      />
      {/* 目盛りから抜けている日の理由（BOA-636）。横軸の範囲の中だけ。
          段落の他の文（2xs）に埋もれないよう、この1文だけ一段大きくする
          （ファン評価3周目、予選確定の一文と同じ大きさ） */}
      {trendNoRaceDays.length > 0 && (
        <>
          {sp}
          <span className="rmt-trend-noday">
            {t("meetTab.compareTrendNoRaceDays", {
              days: mdList(trendNoRaceDays),
            })}
          </span>
        </>
      )}
    </p>
  );
}

// 見出し「6艇の今節の推移」の「?」の読み方。前は図の下の3段落（平均ST の注・行をタップ・重ね方）と横軸の「?」の中にあった。
// 行をタップは6艇の今節の表の下に1行あるので、ここには入れない（審査の7点目）。文はそのまま移した（plan.md §14、オーナー承認 12/9）
function trendHint(m) {
  const { t, sp, trendKey } = m;
  return {
    reading: [
      t("meetTab.trendChartNote"),
      t("termHints.meetTrendAxis"),
      ...(trendKey === "st" ? [t("meetTab.trendStAvgNote")] : []),
    ].join(sp),
  };
}

export default function RaceMeetTabTrend({ m }) {
  const { t, trendDomain, trendKey, trendRows } = m;
  if (!trendDomain) return null;
  return (
    <div
      className={`rmt-card${trendKey === "st" ? " rmt-trend-with-avg" : ""}`}
    >
      <div className="rmt-card-head">
        <h3 className="rmt-card-title">
          {t("meetTab.compareTrendTitle")}
          <TermHintButton termKey="meetTrend" explanation={trendHint(m)} />
        </h3>
        <TrendMetricChips m={m} />
      </div>
      {/* 1200px 以上は左に図と吹き出し・右に6艇の行と注記（.race-split、基本情報の推移と同じ案 A）。
          それ未満は囲みが無いのと同じで縦に並ぶ（375px は変えない） */}
      <div className="race-split rmt-trend-split">
        <div className="race-split__main rmt-trend-chart">
          <TrendDayChart m={m} />
        </div>
        <div className="race-split__side">
          <ul className="rmt-trend-rows">
            {trendRows.map((row) => (
              <TrendRow key={row.player.number} m={m} row={row} />
            ))}
          </ul>
          <TrendRange m={m} />
        </div>
      </div>
    </div>
  );
}
