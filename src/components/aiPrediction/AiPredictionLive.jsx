/**
 * /ai-prediction の「公開後の実績（外れも含む全件）」。設計: docs/design/ai-prediction-page/spec.md §3・§4、案B（オーナー 12/16）。
 * 件数が少ないうちは「n件中m件」を主にし、率は小さい灰字で Wilson の95%の幅を添える。大きく出すのは30日たち艇ごとに約250件を超えてから。
 * 比べる相手は同じ線の公開前の率。全日を出し、良い日だけを抜き出さない。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton.jsx";
import BoatBadge from "../race/BoatBadge";
import { getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { bandsUnsure, liveBands, liveSummary, pastPeriodText, pastRates } from "../../pure/aiPredictionLive.js";
import AiPredictionLiveBands from "./AiPredictionLiveBands.jsx";
import { AI_PREDICTION_BASE_TOP3 } from "../../pure/aiPredictionPage.js";

// 公開前の検証は登録番号5070以上の新人を全員除いて数え、本番のアラートはデビューから730日以内だけを除く（定義のずれ。測り直しまでの注記、2026-12-21）
const POPULATION_NOTE =
  "公開後のアラートには、登録番号5070以上でデビューから730日（約2年）を過ぎた選手が入ります。公開前の検証は5070以上の選手を全員除いたので、この選手たちは「比べる相手」の率に入っていません。";

const pct = (x) => `${Math.round(x * 100)}%`;
// 幅は保守的に（下限は切り捨て・上限は切り上げ）
const lo = (x) => `${Math.floor(x * 100)}%`;
const hi = (x) => `${Math.ceil(x * 100)}%`;
const mdOf = (date) => {
  const [, m, d] = date.split("-");
  return `${Number(m)}/${Number(d)}`;
};

function useLive() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertRecentDaily()
      .then((rows) => alive && setState({ status: "ok", live: liveSummary(rows), bands: liveBands(rows) }))
      .catch((error) => {
        console.error("公開後の実績を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function BoatCard({ boat, b, past, dayCount }) {
  const rate = b.rate === null ? null : pct(b.rate);
  return (
    <div className="ai-pred__box" data-testid={`ai-pred-live-${boat}`}>
      <h3>
        <BoatBadge n={boat} size="sm" /> {boat}号艇のアラート
      </h3>
      <p className={b.reliable ? "ai-pred__big" : "ai-pred__big ai-pred__big--small"}>
        {b.n}件中{b.hit}件<span> が3着以内（アラートを出した艇のうち）</span>
      </p>
      {b.n > 0 && (
        <p className="ai-pred__fine">
          {rate}（{dayCount}日分
          {b.ci && `・ありえる範囲 ${lo(b.ci.lo)}〜${hi(b.ci.hi)}（95%）`}）
        </p>
      )}
      <p className="ai-pred__fine">
        比べる相手 公開前の検証の率（{pastPeriodText()}）: {pct(past)} <TermHintButton termKey="aiLivePopulation" explanation={POPULATION_NOTE} />
      </p>
      <p className="ai-pred__fine">{boat}号艇全体の3着以内率（参考）: {(AI_PREDICTION_BASE_TOP3[boat] * 100).toFixed(1)}%</p>
    </div>
  );
}

export default function AiPredictionLive() {
  const state = useLive();
  const past = pastRates();
  return (
    <section className="ai-pred__card" id="live" data-testid="ai-pred-live">
      <h2>公開後の実績（外れも含む全件）</h2>
      {state.status === "loading" && <div aria-busy="true" style={{ minHeight: "12rem" }} />}
      {state.status === "error" && <InlineFetchError message="公開後の実績を読み込めませんでした" />}
      {state.status === "ok" && state.live.dayCount === 0 && <p className="ai-pred__note">公開後の実績の集計はまだ出ていません。</p>}
      {state.status === "ok" && state.live.dayCount > 0 && <LiveBody live={state.live} past={past} bands={state.bands} />}
    </section>
  );
}

function LiveBody({ live, past, bands }) {
  const reliable = live.boats[5].reliable && live.boats[6].reliable;
  return (
    <>
      <p className="ai-pred__lead">
        {mdOf(live.from)}〜{mdOf(live.to)}の確定した{live.dayCount}日分（昨日まで）。
        {live.full ? "直近30日です。" : "30日たつまでは日数を添えて出します。"}
      </p>
      <div className="ai-pred__two">
        <BoatCard boat={5} b={live.boats[5]} past={past[5]} dayCount={live.dayCount} />
        <BoatCard boat={6} b={live.boats[6]} past={past[6]} dayCount={live.dayCount} />
      </div>
      {!reliable && (
        <p className="ai-pred__note ai-pred__note--lead" data-testid="ai-pred-live-unsure">
          <b>まだ言えません。</b>件数が少なく、公開前の検証の率と同じとも下がったとも判断できません。割合を大きく出すのは、30日たち、艇ごとに約250件を超えてからです。
        </p>
      )}
      <AiPredictionLiveBands bands={bands} unsure={bands ? bandsUnsure(bands, live.dayCount) : false} />
      <div className="ai-pred__scroll" tabIndex={0} role="region" aria-label="日ごとの実績の表">
      <table className="ai-pred__table" data-testid="ai-pred-live-days">
        <thead>
          <tr><th>日</th><th>5号艇</th><th>6号艇</th></tr>
        </thead>
        <tbody>
          {live.days.map((d) => (
            <tr key={d.date}>
              <td>{mdOf(d.date)}</td>
              <td>{d[5].n}件中{d[5].hit}件</td>
              <td>{d[6].n}件中{d[6].hit}件</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="ai-pred__fine ai-pred__scrollhint">{live.days.length}日分の全日です。表の中を縦にスクロールすると{mdOf(live.days[live.days.length - 1].date)}まで見られます。</p>
      <p className="ai-pred__note">
        全日を出します。良い日だけを抜き出すことはしません。欠場・中止などで結果が出なかったレースは件数に入れていません。公開前の検証（下の表）とは別の数字で、同じ重さの証拠ではありません。
      </p>
      <p className="ai-pred__notice">結果を保証するものではありません。</p>
    </>
  );
}
