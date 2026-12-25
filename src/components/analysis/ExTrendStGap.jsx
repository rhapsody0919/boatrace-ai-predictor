/**
 * 選手別展示タイム推移の下の「展示STと本番ST」（展示と本番の合い方 段5、オーナー 2026-12-16「stも」）。
 * 走ごとの展示STと本番STを既存の棒の図（StRunsDumbbell）で重ね、その上に本番−展示の符号つき平均を1行で出す。
 * 展示STは着順に効かない（相関0.08）ので着順とは結ばない。選んだレースより前の走だけ（展示の推移と同じ線）。
 * 走ごとの行は選手ごとに1回取り（withCache）、取得に失敗したら「データなし」にせずそう書く。
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getStRuns } from "../../services/racerQueries8.js";
import { stGapOf } from "../../pure/exhibitionReliability.js";
import { NARROW_CHART_RUNS } from "../racer/racerPerformanceView.js";
import InlineFetchError from "../InlineFetchError";
import StRunsDumbbell from "./StRunsDumbbell";

// 本番−展示。表示する桁（0.01 秒）に丸めた値で向きを決める（+0.004 を「+0.00 本番が遅め」と言わない）
const hundredths = (v) => Math.round(v * 100);
const signed = (v) => (hundredths(v) > 0 ? "+" : hundredths(v) < 0 ? "−" : "") + Math.abs(v).toFixed(2);
const noteKeyOf = (v) => (hundredths(v) > 0 ? "stGapLater" : hundredths(v) < 0 ? "stGapEarlier" : "stGapSame");

function GapLine({ runs, t }) {
  const gap = stGapOf(runs.map((r) => ({ exhibitionSt: r.exhibitionSt, startTiming: r.actualSt })));
  return (
    <p className="racer-run-finish-note">
      {gap.meanSigned === null
        ? t("analysis.exTrend.stGapNone", { n: gap.n })
        : t("analysis.exTrend.stGapMean", {
            value: signed(gap.meanSigned),
            note: t(`beforeInfo.${noteKeyOf(gap.meanSigned)}`),
            n: gap.n,
          })}
    </p>
  );
}

export default function ExTrendStGap({ racerId, raceId }) {
  const { t } = useTranslation();
  // 結果は取得した時の鍵（選手・再読み込み）と一緒に持つ。鍵が今と違えば読み込み中（effect の中で state を空にしない）
  const [reload, setReload] = useState(0);
  const key = `${racerId}:${raceId}:${reload}`;
  const [result, setResult] = useState({ key: null, rows: undefined });
  useEffect(() => {
    let alive = true;
    getStRuns(racerId, raceId)
      .then((data) => alive && setResult({ key, rows: data }))
      .catch((err) => {
        console.error("Failed to load ST runs for the exhibition trend:", err);
        if (alive) setResult({ key, rows: null });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // undefined=読み込み中、null=失敗、配列=取得済み
  const rows = result.key === key ? result.rows : undefined;

  if (rows === undefined) return null;
  if (rows === null) return <InlineFetchError onRetry={() => setReload((n) => n + 1)} />;
  const past = rows.filter((r) => r.raceId < raceId);
  if (past.length === 0) return null;
  const narrow = window.matchMedia?.("(max-width: 600px)").matches ?? false;
  return (
    <section className="racer-run-st">
      <h4 className="racer-run-st-heading">{t("analysis.exTrend.stGapHeading")}</h4>
      <GapLine runs={past} t={t} />
      <StRunsDumbbell runs={narrow ? past.slice(-NARROW_CHART_RUNS) : past} />
    </section>
  );
}
