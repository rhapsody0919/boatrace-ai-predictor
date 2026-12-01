import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import { getRacerPeriodStats } from "../../services/racerQueries4.js";
import {
  GP_TREND_METRICS,
  countUpDown,
  grandPrixPeriodTrend,
} from "../../pure/grandPrixPeriodTrend.js";
import GrandPrixPeriodOverlay from "./GrandPrixPeriodOverlay.jsx";
import GrandPrixPeriodRows from "./GrandPrixPeriodRows.jsx";
import { stepLabelParts } from "../../pure/racerWinRateSteps.js";
import "./GrandPrixPeriodTrend.css";

// グランプリの特集の、出場18人の公式の期ごとの成績（オーナー 2026-12-01「特集に足す」、見本 v3 を承認）。
// 値は公式の期別成績（racer_period_stats）。計算は src/pure/grandPrixPeriodTrend.js、重ねた線は GrandPrixPeriodOverlay.jsx。
// 下の一覧は GrandPrixPeriodRows.jsx。一覧の行か線を押すと、その1人を重ねた線で太く出す

const periodLabel = (p) => {
  const { from, to, month } = stepLabelParts(p);
  return month === null ? `${from}〜${to}` : `${from}〜${month}月`;
};
const ymJa = (d) => `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月`;

// 取得の結果は、どの問い合わせの物かの鍵と一緒に持つ。鍵が今と違えば読み込み中（ミニ出走表の線と同じ）
function usePeriodStats(ids, asOf) {
  const [attempt, setAttempt] = useState(0);
  const idsKey = ids.join(",");
  const key = `${idsKey}|${asOf}|${attempt}`;
  const [state, setState] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    getRacerPeriodStats(idsKey.split(",").map(Number), asOf).then(
      (result) => alive && setState({ key, result }),
      () => alive && setState({ key, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [idsKey, asOf, key]);
  const current = state.key === key ? state : {};
  return { ...current, retry: () => setAttempt((a) => a + 1) };
}

/**
 * @param {{racers: Array<{toban: number, name: string}>, asOf: string}} props
 *   racers は獲得賞金の順、asOf はこの日より前に終わった期を使う（開幕の日）
 */
export default function GrandPrixPeriodTrend({ racers, asOf }) {
  const [k, setK] = useState("winRate");
  // 重ねた図で太く出す1人（線か下の一覧の名前を押して選ぶ。もう一度押すと外す）
  const [sel, setSel] = useState(null);
  const { result, failed, retry } = usePeriodStats(
    racers.map((r) => r.toban),
    asOf,
  );
  if (failed) return <InlineFetchError onRetry={retry} />;
  // 期別成績を匿名に公開していない環境（095 未適用）は段ごと出さない（ミニ出走表の線と同じ）
  if (result?.state === "forbidden") return null;
  const trend = result ? grandPrixPeriodTrend(result, racers, asOf, k) : null;
  const { up, down } = trend ? countUpDown(trend.racers) : { up: 0, down: 0 };
  return (
    <div className="gp-card gpt">
      <div className="gpt-top">
        <div className="gpt-tabs" role="tablist" aria-label="指標">
          {Object.entries(GP_TREND_METRICS).map(([key, m]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={k === key}
              className="gpt-tab"
              onClick={() => setK(key)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {/* 読み方は「?」の中へ（オーナー 2026-11-28）。特集は ja 専用なので locales の termHints でなくここに書く */}
        <details className="gpt-help">
          <summary aria-label="読み方">?</summary>
          <p>
            全国勝率と2連対率は、公式の期別成績（5月〜10月・11月〜翌4月の半年ごと）の値です。全国勝率は着順の点数の平均、2連対率は2着以内に入った割合です。走は、その期の出走の数です。線の切れ目は、その期の出走が無かったことを表します。
          </p>
        </details>
      </div>
      {!trend ? (
        <p className="gpt-sub">{result ? "記録なし" : "読み込み中…"}</p>
      ) : (
        <>
          <p className="gp-badges">
            <span>
              公式の期別成績 {ymJa(trend.periods[0].calcFrom)}〜
              {ymJa(trend.periods.at(-1).calcTo)}の{trend.periods.length}期
            </span>
            <span>┆ 点線＝18人の平均</span>
            <span>線か一覧の行を押すと1人を太く</span>
          </p>
          <p className="gpt-count">
            {GP_TREND_METRICS[k].label}が前の期（
            {periodLabel(trend.periods.at(-2))}）より高い人 <b>{up}人</b>
            ・低い人 <b>{down}人</b>
          </p>
          <GrandPrixPeriodOverlay
            trend={trend}
            k={k}
            sel={sel}
            onSel={setSel}
          />
          <GrandPrixPeriodRows trend={trend} k={k} sel={sel} onSel={setSel} />
          {trend.pending && (
            <p className="gpt-sub">
              最新の期（{periodLabel(trend.pending)}
              ）は公式の成績をまだ取り込んでいないため、その前の期までを出しています。
            </p>
          )}
        </>
      )}
    </div>
  );
}
