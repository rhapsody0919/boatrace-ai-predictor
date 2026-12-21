import { Link } from "react-router-dom";
import Header from "../components/Header";
import Breadcrumb from "../components/Breadcrumb";
import { useSocialMeta } from "../hooks/useSocialMeta";
import {
  AI_PREDICTION_TITLE,
  AI_PREDICTION_DESCRIPTION,
  AI_PREDICTION_LINES,
  AI_PREDICTION_BASE_TOP3,
  AI_PREDICTION_ROI,
  backtestRows,
  backtestPeriod,
} from "../pure/aiPredictionPage.js";
import AiPredictionTodayFocus from "../components/aiPrediction/AiPredictionTodayFocus.jsx";
import { TodayAlerts, YesterdayAlerts } from "../components/aiPrediction/AiPredictionAlertDays.jsx";
import AiPredictionPicks from "../components/aiPrediction/AiPredictionPicks.jsx";
import AiPredictionLive from "../components/aiPrediction/AiPredictionLive.jsx";
import "./AiPrediction.css";

const DISCLAIMER = "結果を保証するものではありません。";
const AGE_NOTICE = "舟券の投票は、日本国内に住む20歳以上の方だけができます。";
const p1 = (x) => `${(x * 100).toFixed(1)}%`;
const lineText = (b) => {
  const { line, edges } = AI_PREDICTION_LINES[b];
  return `線 ${p1(line)}、見込みの区分は、低 〜${p1(edges[0])}、中 〜${p1(edges[1])}、高 ${p1(edges[1])}〜`;
};

function Notice({ children }) {
  return <p className="ai-pred__notice">{children}</p>;
}

/** 畳む節。閉じていても中の文は DOM にある（検索・読み上げ・ボット向けは同じ）。見出しはそのまま h2 */
function Fold({ id, title, hint, children }) {
  return (
    <details className="ai-pred__card ai-pred__fold" id={id}>
      <summary><h2>{title}</h2><small>{hint}</small></summary>
      {children}
    </details>
  );
}

function WhatSection() {
  return (
    <section className="ai-pred__card" id="what">
      <h2>出している AI予想は2つ</h2>
      <div className="ai-pred__two">
        <div className="ai-pred__box">
          <h3>外枠が絡みやすいレース</h3>
          <p>5号艇・6号艇が3着以内に入る見込みが高いレースに、艇ごとに「5号艇アラート」「6号艇アラート」を付けます。</p>
          <Link to="/today">今日のアラートの一覧を見る</Link>
        </div>
        <div className="ai-pred__box">
          <h3>レースの AI予想タブ</h3>
          <p>6艇それぞれの1着・2着以内・3着以内の見込みと、3連単120通りの見込み。</p>
          <Link to="/">トップで今日の AI予想を見る</Link>
        </div>
      </div>
    </section>
  );
}

function HowSection() {
  return (
    <section className="ai-pred__card" id="how">
      <h2>仕組み</h2>
      <ol className="ai-pred__steps">
        <li>出走表の値（級・勝率・モーター2連率など）と、前日までの過去の走の記録を材料にします。</li>
        <li>艇ごとの「1着」「2着以内」「3着以内」の見込みを計算します。</li>
        <li>5号艇・6号艇の3着以内の見込みが上位5%の線を超えたとき、その艇にアラートを付けます。1日に約16件です。</li>
        <li>毎朝1回作り、締切の後は書き換えません。結果を見てから直すことはしません。</li>
      </ol>
      <p className="ai-pred__note">アラートは「3着以内に入りやすいかの目安」で、舟券の買い目ではありません。</p>
    </section>
  );
}

function BacktestSection() {
  const { from, to } = backtestPeriod();
  return (
    <Fold id="backtest" title="公開前の検証（過去のデータ）" hint="アラートの区分ごとの件数と割合の表">
      <p className="ai-pred__lead">
        {from}〜{to} の過去のレースで、アラートが付いた艇が実際に3着以内に入った件数。アラートの中を、見込みの低・中・高の3つの区分に分けています。公開後の実績とは別の表です。
      </p>
      <table className="ai-pred__table">
        <thead>
          <tr><th>艇・見込みの区分</th><th>件数</th><th>3着以内</th><th>割合</th></tr>
        </thead>
        <tbody>
          {backtestRows().map((r) => (
            <tr key={r.label} className={r.total ? "is-total" : undefined}>
              <td>{r.label}</td>
              <td>{r.n.toLocaleString("ja-JP")}</td>
              <td>{r.hit.toLocaleString("ja-JP")}</td>
              <td>{r.rate}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ai-pred__note">
        比べる相手（同じ期間、新人の艇を除く全レース）: 5号艇 {p1(AI_PREDICTION_BASE_TOP3[5])}、6号艇 {p1(AI_PREDICTION_BASE_TOP3[6])}。
        3着以内の見込みの範囲は、5号艇が {lineText(5)}、6号艇が {lineText(6)}。
        アラートを付ける線と区分の境目は2023年までのデータで決めました。どの作りのモデルを使うかは、この期の成績も比べて決めました。そのため、公開後の実績と同じ重さの証拠ではありません。
      </p>
      <p className="ai-pred__note">
        この検証は、登録番号5070以上の選手を全員除きました。今のアラートは、5070以上でデビューから730日（約2年）以内の選手だけを除くので、約2年を過ぎた選手は今のアラートに入り、この検証には入っていません。
      </p>
      <Notice>{DISCLAIMER}</Notice>
    </Fold>
  );
}

function RoiSection() {
  const r = AI_PREDICTION_ROI;
  return (
    <Fold id="roi" title="回収率について" hint="全レースを機械的に買った場合の回収の表（AI予想に従った回収は測っていません）">
      <Notice>この AI予想に従った場合の回収率は、測っていません。</Notice>
      <p>
        測ったのは、同じ買い方を全レースに機械的に続けた場合の回収です（{r.period}、{r.races.toLocaleString("ja-JP")}レース）。AI予想の使い方ではありません。
      </p>
      <table className="ai-pred__table">
        <thead><tr><th>全レースを全部買った場合</th><th>回収</th></tr></thead>
        <tbody>
          {r.win.map((v, i) => (
            <tr key={i}><td>単勝 {i + 1}号艇</td><td>{v.toFixed(1)}%</td></tr>
          ))}
          <tr><td>3連単 5・6号艇を含む組</td><td>{r.trifectaWith56.toFixed(1)}%</td></tr>
          <tr><td>3連単 含まない組</td><td>{r.trifectaWithout56.toFixed(1)}%</td></tr>
        </tbody>
      </table>
      <p className="ai-pred__note">どれも100%に届きません。5号艇・6号艇が3着以内に入りやすいことと、舟券で得をすることは別です。</p>
    </Fold>
  );
}

function LimitsSection() {
  return (
    <Fold id="limits" title="できないこと" hint="外れること・保証しないこと">
      <ul className="ai-pred__list">
        <li>外れます。アラートのレースでも、3着以内に入らない艇が3割前後あります。</li>
        <li>1着になる艇の見込みは、1号艇を選び続けた場合と比べて、少し上回る程度です。</li>
        <li>{DISCLAIMER}</li>
      </ul>
      <Notice>{AGE_NOTICE}</Notice>
    </Fold>
  );
}

export default function AiPrediction() {
  useSocialMeta({
    title: AI_PREDICTION_TITLE,
    description: AI_PREDICTION_DESCRIPTION,
    url: "https://www.boat-ai.jp/ai-prediction",
  });
  return (
    <>
      <title>{AI_PREDICTION_TITLE}</title>
      <meta name="description" content={AI_PREDICTION_DESCRIPTION} />
      <link rel="canonical" href="https://www.boat-ai.jp/ai-prediction" />
      <Header />
      <main className="ai-pred">
        <Breadcrumb items={[{ name: "ホーム", url: "/" }, { name: "AI予想の仕組みと成績", url: "/ai-prediction" }]} />
        <h1>AI予想の仕組みと成績</h1>
        <p className="ai-pred__lead">
          龍神レーダーの AI予想が何を出していて、どう作り、これまでどうだったかを、外れも含めて全件で示します。
        </p>
        <Notice>AI予想は{DISCLAIMER}{AGE_NOTICE}</Notice>
        <AiPredictionTodayFocus />
        <div className="ai-pred__pair">
          <TodayAlerts />
          <YesterdayAlerts />
        </div>
        <AiPredictionPicks />
        <div className="ai-pred__pair">
          <AiPredictionLive />
          <div className="ai-pred__stack">
            <WhatSection />
            <HowSection />
          </div>
        </div>
        <div className="ai-pred__pair">
          <BacktestSection />
          <div className="ai-pred__stack">
            <RoiSection />
            <LimitsSection />
          </div>
        </div>
        <section className="ai-pred__card ai-pred__links">
          <h2>あわせて見る</h2>
          <Link to="/accuracy">イン崩れ注意度の実績</Link>
          <Link to="/today">本日のデータ一覧</Link>
          <Link to="/">トップ</Link>
          <Link to="/how-to-use">使い方</Link>
        </section>
      </main>
    </>
  );
}
