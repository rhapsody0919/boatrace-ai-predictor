import { Link } from "react-router-dom";
import TermHintButton from "../race/TermHintButton";
import { summarizeStartMetrics } from "../../pure/racerStartMetrics.js";
import "./RacerStartSpeedCard.css";

// 選手ページ「成績・調子」の「スタートの速さ」の札（オーナー承認 2026-12-10 のモック v5）。
// 直近30走の、同じレースの6艇の ST の順位から出す3つ（トップST の率・ST順位の平均・相手5艇の平均との差）と、
// 比べる相手「同じコースの全艇の平均」。絞り込みには連動しない（平均ST の札と同じく全会場・全条件）。
// 棒は右ほど速い。白の丸が本人、縦線が比べる相手。金は使わない（金はトップST の印だけ、STの推移の図）

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const pct = (v) => `${(v * 100).toFixed(1)}%`;
// ST の差は符号でなく言葉で向きを出す（「+」が遅いと読まれる、wording-editor・visual-designer 12/10）
const secDiff = (v) => {
  const abs = Math.abs(v).toFixed(3);
  if (abs === "0.000") return "0.000秒";
  return `${abs}秒 ${v > 0 ? "速い" : "遅い"}`;
};

function Metric({ name, value, sub, cmp, me, base, ends, testId }) {
  return (
    <div className="racer-start-speed-metric" data-testid={testId}>
      <div className="racer-start-speed-name">{name}</div>
      <div className="racer-start-speed-value-row">
        <span className="racer-start-speed-value">{value}</span>
        <span className="racer-start-speed-sub">{sub}</span>
      </div>
      <div className="racer-start-speed-bar" aria-hidden="true">
        {base != null && (
          <span
            className="racer-start-speed-base"
            style={{ left: `${clamp01(base) * 100}%` }}
          />
        )}
        <span
          className="racer-start-speed-me"
          style={{ left: `${clamp01(me) * 100}%` }}
        />
      </div>
      <div className="racer-start-speed-ends" aria-hidden="true">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
      {cmp && <div className="racer-start-speed-cmp">{cmp}</div>}
    </div>
  );
}

// 棒の位置（0〜1、右ほど速い）。トップST の率は 0〜60%（A1 の上位は5割を超える）、順位は6位〜1位、差は 0.05秒遅い〜0.05秒速い
const topPos = (v) => v / 0.6;
const rankPos = (v) => (6 - v) / 5;
const relPos = (v) => (v + 0.05) / 0.1;

/**
 * @param {{history: Array|null}} props getRacerRaceHistory() の行（絞る前）。読み込み中・失敗は null で、札を出さない
 */
export default function RacerStartSpeedCard({ history }) {
  if (!history) return null;
  const m = summarizeStartMetrics(history);
  if (m.n === 0) return null;
  const { base } = m;
  return (
    <div className="racer-start-speed" data-testid="racer-start-speed">
      <h3>
        スタートの速さ
        <TermHintButton termKey="racerStartSpeed" />
      </h3>
      <p className="racer-start-speed-scope">
        直近{m.runs}走・同じレースの6艇の ST の順位から
      </p>
      <Metric
        testId="racer-start-speed-top"
        name="トップスタート率"
        value={pct(m.topRate)}
        sub={`${m.n}走中${m.topCount}回`}
        me={topPos(m.topRate)}
        base={base.top != null ? topPos(base.top) : null}
        ends={["0%", "60%"]}
        cmp={base.top != null && `同じコースの全艇なら ${pct(base.top)}`}
      />
      <Metric
        testId="racer-start-speed-rank"
        name="ST順位の平均"
        value={`${m.rankAvg.toFixed(2)}位`}
        sub="6艇の中"
        me={rankPos(m.rankAvg)}
        base={base.rank != null ? rankPos(base.rank) : null}
        ends={["6位", "1位"]}
        cmp={
          base.rank != null &&
          `同じコースの全艇なら ${base.rank.toFixed(2)}位`
        }
      />
      {m.relAvg != null && (
        <Metric
          testId="racer-start-speed-rel"
          name="相手との ST の差"
          value={secDiff(m.relAvg)}
          sub="相手5艇の平均より"
          me={relPos(m.relAvg)}
          base={base.rel != null ? relPos(base.rel) : null}
          ends={["遅い", "速い"]}
          cmp={
            base.rel != null && `同じコースの全艇なら ${secDiff(base.rel)}`
          }
        />
      )}
      <Link to="/racers/st-ranking" className="racer-start-speed-foot racer-start-speed-link">
        全選手のスタートの速さランキングを見る ›
      </Link>
      {m.n < m.runs && (
        <p className="racer-start-speed-foot">
          {m.runs}走のうち、F・L 等で ST の順位が付かない
          {m.runs - m.n}走を除いた{m.n}走
        </p>
      )}
    </div>
  );
}
