/**
 * 選手ページ「成績・調子」の平均STの下の札「人気と実際の勝ち数」（オーナー承認 2027-01-01）。
 * 実際と人気どおりなら、の2本の棒。旗が切の間は何も読まず何も出さない。差の数字・▲▼・良し悪しの色は付けない。日本語の画面だけ
 */
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import { useRacerPopularityRecord } from "../../hooks/useRacerPopularityRecord.js";
import { POPULARITY_CARD_HINT, longPeriod } from "../../pure/racerPopularityView.js";
import { getTodayJST } from "../../utils/dateUtils";
import "./RacerPopularityRecordCard.css";

function Bar({ name, value, text, max, kind }) {
  return (
    <div className={`popularity-card-bar popularity-card-bar--${kind}`}>
      <span className="popularity-card-bar-name">{name}</span>
      <span className="popularity-card-bar-track" aria-hidden="true">
        {max > 0 && <span className={`popularity-card-bar-fill popularity-card-bar-fill--${kind}`} style={{ width: `${(value / max) * 100}%` }} />}
      </span>
      <span className="popularity-card-bar-value">{text}</span>
    </div>
  );
}

function Block({ title, unit, actual, expected, max }) {
  return (
    <div className="popularity-card-block">
      <div className="popularity-card-block-title">{title}</div>
      <Bar kind="actual" name="実際" value={actual} max={max} text={`${actual}${unit}`} />
      <Bar kind="expected" name="人気どおりなら" value={expected} max={max} text={`${expected.toFixed(1)}${unit}`} />
    </div>
  );
}

const NO_RUNS = { runs: 0, wins: 0, winExp: 0, top3: 0, top3Exp: 0 };

// 1着と3着以内は同じ目盛り（4つの値の最大）。別々だと26勝と50回が同じ長さに見える
function Blocks({ r }) {
  const max = Math.max(r.wins, r.winExp, r.top3, r.top3Exp);
  return (
    <>
      <Block title="1着" unit="勝" actual={r.wins} expected={r.winExp} max={max} />
      <Block title="3着以内" unit="回" actual={r.top3} expected={r.top3Exp} max={max} />
    </>
  );
}

export default function RacerPopularityRecordCard({ racerId }) {
  const { i18n } = useTranslation();
  const { view, loading, failed, reload } = useRacerPopularityRecord(i18n.language === "ja" ? [racerId] : [], getTodayJST());
  if (failed) {
    return (
      <div className="popularity-card-error">
        <InlineFetchError message="人気と実際の勝ち数を読み込めませんでした。" onRetry={reload} />
      </div>
    );
  }
  // 読み込み中は同じ中身を見えない形で置き、下の札を押し下げない
  if (loading) {
    return (
      <div className="popularity-card popularity-card--loading" aria-hidden="true">
        <h3>人気と実際の勝ち数</h3>
        <p className="popularity-card-scope">読み込み中</p>
        <Blocks r={NO_RUNS} />
      </div>
    );
  }
  // 旗が切
  if (!view) return null;
  if (!view.counted) {
    return (
      <div className="popularity-card" data-testid="racer-popularity-record">
        <h3>人気と実際の勝ち数</h3>
        <p className="popularity-card-empty">集計がそろっていないため、出せません</p>
      </div>
    );
  }
  const r = view.byRacer.get(Number(racerId)) ?? NO_RUNS;
  return (
    <div className="popularity-card" data-testid="racer-popularity-record">
      <h3>
        人気と実際の勝ち数
        <TermHintButton termKey="racerPopularityRecord" explanation={POPULARITY_CARD_HINT} />
      </h3>
      <p className="popularity-card-scope">
        {longPeriod(view)}
        {r.runs > 0 && `・${r.runs}走`}
      </p>
      {r.runs > 0 ? <Blocks r={r} /> : <p className="popularity-card-empty">この期間に対象の走はありません</p>}
    </div>
  );
}
