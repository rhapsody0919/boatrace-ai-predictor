/**
 * VenueRankingChart - 会場ランキング（BOA-171、BOA-267で90日指標を追加）
 * 「本日限定」（固い場・荒れている場・イン逃げ率・万舟率、本日の結果確定済み
 * レースのみが対象）と「直近90日実績」（1号艇勝率、全24会場）の2グループを
 * 表示する。タブ名・見出しから「本日の」を外しているのは、90日指標を追加した
 * ことで「このタブ全体が本日限定」という前提が成り立たなくなったため
 * （2026-09-15、ユーザー指摘を受けて修正。両グループを見出しで明確に分離する）
 * 90日の1号艇の1着率は、24会場を並べ、全会場の平均（レース数で重みづけ）を真ん中の点線にして、平均との差を灰の棒で左右に伸ばす（G4 T-05、plan.md §14）
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  getTodaysVenueRates,
  getVenueFirstWinRateRanking,
} from "../../services/venueQueries2.js";
import RateBars from "./RateBars";
import "./MotorConditionChart.css";
import "./MotorTrendChart.css";

// 本日の横棒で選べる3つの指標（G4 T-06〜T-08）。順位の表と「固い場・荒れている場」の判定の題をやめ、
// 本日の全会場を値の大きい順に並べ、値の下に母数、点線に全会場の本日の値を出す（plan.md §14）
const yen = (v) => `¥${Math.round(v).toLocaleString()}`;
// 目盛りは ¥0・¥5千・¥1万・¥1.5万…（375px で重ならない短い書き方）
const yenTick = (v) => (v === 0 ? "¥0" : v < 10000 ? `¥${v / 1000}千` : `¥${v / 10000}万`);
const TODAY_METRICS = {
  nige: {
    rows: (r) => r.nigeRateVenues,
    pct: (v) => v.nige_rate,
    num: (v) => v.nige_count,
    den: (v) => v.race_count,
    scale: { scaleMax: 100 },
  },
  manshu: {
    rows: (r) => r.payoutVenues,
    pct: (v) => v.manshu_rate,
    num: (v) => v.manshu_count,
    den: (v) => v.payout_count,
    scale: { scaleMax: 50 },
  },
  payout: {
    rows: (r) => r.payoutVenues,
    pct: (v) => v.avg_payout,
    num: (v) => v.payout_count,
    den: (v) => v.payout_count,
    // 平均配当は ¥0〜¥2万を固定の幅にし、超えたら ¥5千 刻みで伸ばす
    scale: { scaleMax: 20000, step: 5000, format: yen, tickFormat: yenTick },
  },
};

// 全会場の本日の値（分子と分母を足してから割る。平均配当は配当の合計÷配当のあるレース）
const pooled = (metric, venues) => {
  const den = venues.reduce((n, v) => n + metric.den(v), 0);
  return den > 0 ? venues.reduce((n, v) => n + metric.pct(v) * metric.den(v), 0) / den : null;
};

function TodayGroup({ rates }) {
  const { t } = useTranslation();
  const [key, setKey] = useState("nige");
  const metric = TODAY_METRICS[key];
  const venues = [...metric.rows(rates)].sort((a, b) => metric.pct(b) - metric.pct(a));
  const ref = pooled(metric, venues);
  const refText = ref == null ? "" : key === "payout" ? yen(ref) : `${ref.toFixed(1)}%`;
  return (
    <>
      <h3 className="venue-ranking-scope-heading">
        {t("analysis.venueRanking.todayGroupHeading")}
      </h3>
      <div className="mtc-chips" role="group" aria-label={t("analysis.venueRanking.todayMetricLabel")}>
        {Object.keys(TODAY_METRICS).map((k) => (
          <button key={k} type="button" className="mtc-chip" aria-pressed={key === k} onClick={() => setKey(k)}>
            {t(`analysis.venueRanking.todayMetric.${k}`)}
          </button>
        ))}
      </div>
      {venues.length === 0 ? (
        <div className="empty-state">{t("analysis.venueRanking.notEnoughData")}</div>
      ) : (
        <RateBars
          title={t(`analysis.venueRanking.todayTitle.${key}`)}
          rows={venues.map((v) => ({
            key: v.venue_code,
            label: t(`venues.${v.venue_code}`, String(v.venue_code)),
            pct: metric.pct(v),
            num: metric.num(v),
            den: metric.den(v),
          }))}
          refPct={ref}
          refTick={refText}
          refLabel={t("analysis.venueRanking.todayAllVenues", { value: refText })}
          countLabel={(r) =>
            key === "payout"
              ? t("analysis.venueGrade.raceCount", { n: r.den })
              : t("analysis.venueRanking.todayCountOf", { num: r.num, den: r.den })
          }
          labelWidth="3.5rem"
          dense
          {...metric.scale}
        />
      )}
      {/* 対象の条件と母数の注は、本日の図の直下に置く（G4 T-06 の審査） */}
      <p className="table-note">{t("analysis.venueRanking.noteToday")}</p>
    </>
  );
}

// 全会場の1号艇の1着率（各会場のレース数で重みづけ）
const weightedMean = (rows) => {
  const races = rows.reduce((n, r) => n + r.race_count, 0);
  return races > 0
    ? rows.reduce((n, r) => n + r.first_win_rate * r.race_count, 0) / races
    : null;
};

function NinetyDayGroup({ firstWinRate }) {
  const { t } = useTranslation();
  const mean = weightedMean(firstWinRate);
  return (
    <>
      <h3 className="venue-ranking-scope-heading">
        {t("analysis.venueRanking.ninetyDayGroupHeading")}
      </h3>
      {firstWinRate.length === 0 ? (
        <div className="empty-state">{t("analysis.venueRanking.notEnoughData")}</div>
      ) : (
        <RateBars
          title={t("analysis.venueRanking.firstRateTitle")}
          rows={firstWinRate.map((row) => ({
            key: row.venue_code,
            label: t(`venues.${row.venue_code}`, String(row.venue_code)),
            pct: row.first_win_rate,
            den: row.race_count,
          }))}
          refPct={mean}
          refTick={t("analysis.venueRanking.meanTick", { pct: mean?.toFixed(1) })}
          refLabel={t("analysis.venueRanking.allVenueMean", { pct: mean?.toFixed(1) })}
          countLabel={(r) => t("analysis.venueGrade.raceCount", { n: r.den })}
          labelWidth="3.5rem"
          diverge
        />
      )}
    </>
  );
}

function VenueRankingChart() {
  const { t } = useTranslation();
  const [rates, setRates] = useState({ nigeRateVenues: [], payoutVenues: [] });
  const [firstWinRate, setFirstWinRate] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadRanking = async () => {
      setLoading(true);
      setError(null);
      // allSettled: 1号艇勝率（日次バッチの保存値。BOA-303）の失敗が
      // 従来から安定していた本日限定の4指標まで道連れでエラー状態にしないよう、
      // 互いに独立して失敗を扱う
      const [todaysResult, firstWinRateResult] = await Promise.allSettled([
        getTodaysVenueRates(),
        getVenueFirstWinRateRanking(),
      ]);

      if (todaysResult.status === "fulfilled") {
        setRates(todaysResult.value);
      } else {
        setError(todaysResult.reason?.message || t("analysis.dataLoadError"));
        console.error(
          "Failed to load today's venue ranking:",
          todaysResult.reason,
        );
      }

      if (firstWinRateResult.status === "fulfilled") {
        setFirstWinRate(firstWinRateResult.value);
      } else {
        console.error(
          "Failed to load venue first-win-rate ranking:",
          firstWinRateResult.reason,
        );
      }

      setLoading(false);
    };
    loadRanking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isEmpty =
    rates.nigeRateVenues.length === 0 &&
    firstWinRate.length === 0;

  return (
    <div className="motor-condition-container">
      <h2>{t("analysis.venueRanking.title")}</h2>
      <p className="section-description">
        {t("analysis.venueRanking.descriptionToday")}
      </p>

      {loading && <div className="loading-state">{t("analysis.loading")}</div>}
      {error && (
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      )}

      {!loading && !error && isEmpty && (
        <div className="empty-state">{t("analysis.venueRanking.empty")}</div>
      )}

      {!loading && !error && !isEmpty && (
        <>
          <TodayGroup rates={rates} />

          <NinetyDayGroup firstWinRate={firstWinRate} />
        </>
      )}

    </div>
  );
}

export default VenueRankingChart;
