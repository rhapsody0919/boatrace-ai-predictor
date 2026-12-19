/**
 * /ai-prediction の「当たった割合」の表。設計: docs/design/ai-prediction-page/db-draft.md、モック mock-redesign-2026-12-17（オーナー承認 12/18）。
 * AI予想タブの朝の見込み（締切の後は書き換えない）が実際にどのくらい当たったかを、外れも含む全レースの件数で出す。
 * 数字の直後に、数字を使わない「つまり、〜」の1文を添える（オーナー 12/18）。回収率はここでは出さない（畳んだ「回収率について」）。
 */
// i18n-allow-file: /ai-prediction は ja 専用のページ
import { useEffect, useState } from "react";
import InlineFetchError from "../InlineFetchError";
import { getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { picksView, pctOf, MIN_N } from "../../pure/aiPredictionPicksView.js";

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
      {v.label}: {pctOf(rate)}
      {v.hit != null && <span className="ai-pred__fine">（{v.hit}回）</span>}
    </div>
  );
}

function PicksBody({ view }) {
  const versions = Object.keys(view.versions);
  const few = view.n < MIN_N;
  return (
    <>
      <p className="ai-pred__lead">
        {mdOf(view.from)}〜{mdOf(view.to)}の{view.days}日分・{view.n}レース。AI予想タブで朝に出した見込みが、実際にどのくらい当たったかです（結果が確定したレースすべて。返還・欠場・中止があったレースは除きます）。
      </p>
      <div className="ai-pred__tablewrap" tabIndex={0} role="region" aria-label="当たった割合の表">
        <table className="ai-pred__table ai-pred__table--picks" data-testid="ai-pred-picks-table">
          <thead>
            <tr><th>見るもの</th><th>当たった回数（{view.n}レース中）</th><th>割合</th><th>比べる相手</th></tr>
          </thead>
          {view.rows.map((r) => (
            <tbody key={r.key} data-testid={`ai-pred-picks-${r.key}`}>
              <tr>
                <td>{r.label}</td>
                <td>{r.hit}回</td>
                <td className={r.grey ? "ai-pred__grey" : undefined}>{pctOf(r.hit / r.n)}</td>
                <td>{r.versus.map((v) => <Versus key={v.label} v={v} />)}</td>
              </tr>
              {!few && <tr className="ai-pred__tsumari"><td colSpan={4} data-testid="ai-pred-picks-tsumari">{r.text}</td></tr>}
            </tbody>
          ))}
        </table>
      </div>
      {few && <p className="ai-pred__tsumari" data-testid="ai-pred-picks-tsumari">{view.rows[0].text}</p>}
      {view.small.length > 0 && (
        <p className="ai-pred__fine">件数の少ない日（{view.small.map((d) => `${mdOf(d.date)}は${d.n}レース`).join("、")}）も含めています。</p>
      )}
      {versions.length > 1 && (
        <p className="ai-pred__fine" data-testid="ai-pred-picks-versions">この期間の途中でモデルを更新しており、版の違う見込みが混ざっています（{versions.map((v) => `${v}: ${view.versions[v]}レース`).join("、")}）。</p>
      )}
      <p className="ai-pred__note" data-testid="ai-pred-picks-note">
        本命は、AI予想タブで1着の見込みが最も高い艇です（同じ値なら艇番の小さい方）。2連単・3連単の「AIの見込み最大」は、AI予想タブの「1着と2着の並び」「1着・2着・3着の並び」で最も見込みが高い1つです。{MIN_N}レースに届かない行は割合を灰色にしています（30は目安で、根拠はありません）。無作為に選んだ場合は、2連単30組・3連単120通りからでたらめに1つ選んだときに当たる割合です。当たった割合は、払戻の金額を見ていないので、お金が増えるかどうかとは別の話です（回収率は測っていません。<a href="#roi">回収率について</a>）。結果を保証するものではありません。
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
