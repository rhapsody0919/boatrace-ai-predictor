/**
 * /ai-prediction の「当たった割合」の表。設計: docs/design/ai-prediction-page/db-draft.md、モック mock-redesign-2026-12-17（オーナー承認 12/18）。
 * AI予想タブの朝の見込み（締切の後は書き換えない）が実際にどのくらい当たったかを、外れも含む全レースの件数で出す。
 * 数字の直後に、数字を使わない「つまり、〜」の1文を添える（オーナー 12/18）。回収率はここでは出さない（畳んだ「回収率について」）。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import { getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { picksView, MIN_N } from "../../pure/aiPredictionPicksView.js";

const pct = (x) => `${Math.round(x * 100)}%`;
const mdOf = (date) => {
  const [, m, d] = date.split("-");
  return `${Number(m)}/${Number(d)}`;
};

function usePicks() {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertRecentDaily()
      .then((rows) => alive && setState({ status: "ok", view: picksView(rows) }))
      .catch((error) => {
        console.error("当たった割合を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

function Versus({ v }) {
  const rate = v.rate ?? v.hit / v.n;
  return (
    <div>
      {v.label}: {pct(rate)}
      {v.hit != null && <span className="ai-pred__fine">（{v.n}レース中{v.hit}回）</span>}
    </div>
  );
}

function PicksBody({ view }) {
  const versions = Object.keys(view.versions);
  return (
    <>
      <p className="ai-pred__lead">
        {mdOf(view.from)}〜{mdOf(view.to)}の{view.days}日分・{view.n}レース（返還の無い、結果が確定したレース）。AI予想タブで朝に出した見込みが、実際にどのくらい当たったかです。
      </p>
      <div className="ai-pred__scroll" tabIndex={0} role="region" aria-label="当たった割合の表">
        <table className="ai-pred__table" data-testid="ai-pred-picks-table">
          <thead>
            <tr><th>見る物</th><th>当たった回数</th><th>割合</th><th>比べる相手</th></tr>
          </thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.key} data-testid={`ai-pred-picks-${r.key}`}>
                <td>{r.label}</td>
                <td>{r.n}レース中{r.hit}回</td>
                <td className={r.grey ? "ai-pred__grey" : undefined}>{pct(r.hit / r.n)}</td>
                <td>{r.versus.map((v) => <Versus key={v.label} v={v} />)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="ai-pred__tsumari" data-testid="ai-pred-picks-tsumari">
        {view.rows.map((r) => <li key={r.key}>{r.text}</li>)}
      </ul>
      {view.small.length > 0 && (
        <p className="ai-pred__fine">件数の少ない日（{view.small.map((d) => `${mdOf(d.date)}は${d.n}レース`).join("、")}）も含めています。</p>
      )}
      {versions.length > 1 && (
        <p className="ai-pred__fine" data-testid="ai-pred-picks-versions">この期間の途中でモデルを更新しており、版の違う見込みが混ざっています（{versions.map((v) => `${v}: ${view.versions[v]}レース`).join("、")}）。</p>
      )}
      <p className="ai-pred__note">
        外れも含む全レースの数です。{MIN_N}レースに届かない行は割合を灰色にしています。当てずっぽうは、2連単30組・3連単120通りからでたらめに1つ選んだ場合の当たる割合です。回収率はここでは出していません（下の「回収率について」）。結果を保証するものではありません。
      </p>
    </>
  );
}

export default function AiPredictionPicks() {
  const state = usePicks();
  return (
    <section className="ai-pred__card" id="picks" data-testid="ai-pred-picks">
      <h2>最近の成績：当たった割合</h2>
      {state.status === "loading" && <div aria-busy="true" style={{ minHeight: "12rem" }} />}
      {state.status === "error" && <InlineFetchError message="当たった割合を読み込めませんでした" />}
      {state.status === "ok" && !state.view && <p className="ai-pred__note">当たった割合の集計はまだ出ていません。</p>}
      {state.status === "ok" && state.view && <PicksBody view={state.view} />}
    </section>
  );
}
