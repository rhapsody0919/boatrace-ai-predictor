import { useEffect, useState } from "react";
import "./RacerSummaryBlock.css";
import { getRacerLatestEntry } from "../../services/racerQueries6.js";
import { latestEntryLine } from "../../pure/racerLatestEntry.js";
import { nextPeriodSummary, periodNameOf } from "../../pure/racerOfficialPeriodStats.js";
import { getTodayJST } from "../../utils/dateUtils";

/**
 * 選手ページの名前の直下の要約（BOA-1688 R1、2026-12-02 オーナー決定「3つの枠」の1本目）。
 * 「級と、それを決めた成績」: 枠1は今の級とそれを決めた期の成績（勝率・2連対率・平均ST・F）、
 * 枠2は公式が発表済みの次の期の級と成績（行があるときだけ）。値は公式の期別成績（buildRacerSummary・nextPeriodSummary）から。
 * 出走表の勝率は大きく出さず、注の中で期間が違うことを断る（6か月の窓で、公式の期とは別物）。
 * summary が undefined の間は取得中（読み終わりと同じ題・今の級の枠を置き、届いた後に下の要素をずらさない）
 */

const dash = "—";
const fixed = (v, d) => (v == null ? dash : v.toFixed(d));

function Stat({ label, value, testId }) {
  return (
    <div className="racer-summary__stat">
      <dt>{label}</dt>
      <dd data-testid={testId}>{value}</dd>
    </div>
  );
}

// 4つの値の並び。testPrefix が付くと testid は `${testPrefix}-win-rate` 等になる
function PeriodStats({ facts, ids }) {
  return (
    <dl className="racer-summary__stats">
      <Stat label="勝率" value={fixed(facts.winRate, 2)} testId={ids.winRate} />
      <Stat label="2連対率" value={facts.top2Rate == null ? dash : `${facts.top2Rate.toFixed(1)}%`} testId={ids.top2Rate} />
      <Stat label="平均ST" value={fixed(facts.avgSt, 2)} testId={ids.avgSt} />
      <Stat label="F" value={facts.fCount ?? dash} testId={ids.f} />
    </dl>
  );
}

const CURRENT_IDS = {
  winRate: "racer-summary-win-rate",
  top2Rate: "racer-summary-top2-rate",
  avgSt: "racer-summary-avg-st",
  f: "racer-summary-f",
};
const NEXT_IDS = {
  winRate: "racer-summary-next-win-rate",
  top2Rate: "racer-summary-next-top2-rate",
  avgSt: "racer-summary-next-avg-st",
  f: "racer-summary-next-f",
};

// 「← 2025年11月〜2026年4月の成績（93走、公式の呼び名「2026年後期」）」
function Basis({ facts, nameLead = "公式の呼び名" }) {
  return (
    <p className="racer-summary__basis">
      ← {facts.rangeJa}の成績（{facts.starts}走、{nameLead}「{facts.label}」。F はこの期間の本数）
    </p>
  );
}

function CurrentBox({ summary, grade, periodName }) {
  const shown = summary?.grade ?? grade;
  return (
    <div className="racer-summary__box racer-summary__box--current" data-testid="racer-summary-current">
      <p className="racer-summary__box-head">
        <b>
          今の級{shown && <> <span data-testid="racer-summary-grade">{shown}</span></>}
        </b>
        <span>{(summary ?? periodName)?.untilLabel}まで</span>
      </p>
      {summary ? (
        <>
          <PeriodStats facts={summary} ids={CURRENT_IDS} />
          <Basis facts={summary} />
        </>
      ) : (
        // 新人・長期休みで今日の期の行が無い・出走0。空だと壊れて見えるので理由を一言（ファン評価 #4078 の P2）
        <p className="racer-summary__basis" data-testid="racer-summary-current-empty">
          {periodName?.rangeJa}（公式の呼び名「{periodName?.label}」）は出走なし
        </p>
      )}
    </div>
  );
}

function SummaryTitle({ name }) {
  return (
    <h2 className="racer-summary__title">
      {name}の級と、それを決めた成績<span>公式</span>
    </h2>
  );
}

// 読み込み中の枠（今の級だけ。次の級の枠は次の期の行がある時期にしか出ないので、置かない＝届いて伸びる向きだけにする）。
// ラベルは本物と同じで、値は薄い帯（届くまで「—」の値に見せない）
const LOADING_LABELS = ["勝率", "2連対率", "平均ST", "F"];
function LoadingBox({ grade }) {
  return (
    <div className="racer-summary__box racer-summary__box--current" aria-hidden="true">
      <p className="racer-summary__box-head">
        <b>今の級{grade && <> {grade}</>}</b>
      </p>
      <dl className="racer-summary__stats">
        {LOADING_LABELS.map((l) => (
          <Stat key={l} label={l} value={<span className="racer-summary__loading-bar" />} />
        ))}
      </dl>
      <p className="racer-summary__basis">{"\u00a0"}</p>
    </div>
  );
}

function NextBox({ next }) {
  return (
    <div className="racer-summary__box" data-testid="racer-summary-next">
      <p className="racer-summary__box-head">
        <b>{next.fromLabel}から{next.grade && ` ${next.grade}`}</b>
        <span>公式発表</span>
      </p>
      <PeriodStats facts={next} ids={NEXT_IDS} />
      <Basis facts={next} nameLead="" />
    </div>
  );
}

// 級の決まり方（既定は閉じる）。公式の期の定義は official-data-spec（前期 5〜10月の成績、後期 11〜翌4月の成績）
function HowGradeIsDecided() {
  return (
    <details className="racer-summary__how" data-testid="racer-summary-how">
      <summary>級はいつ決まる？（前期・後期のしくみ）</summary>
      <p>級（A1・A2・B1・B2）は半年ごとに見直されます。半年分の成績で決まり、2か月後から半年間使われます</p>
      <ul>
        <li>5月〜10月の成績 → 前期の級（翌年1月〜6月）</li>
        <li>11月〜翌年4月の成績 → 後期の級（その4月と同じ年の7月〜12月。呼び名の年は級を使う年）</li>
      </ul>
    </details>
  );
}

// 最新の出走表の行（#3258 の #2）。失敗はページを失敗にせず、この1行だけ出さない（今日の出走 BOA-1691 と同じ扱い）。
// ページの基本の取得と同じ1走の読み（withCache）。そちらが取り直して開催日が届いたら読み直し、「再読み込み」1回で注も戻す
function useLatestEntry(racerId, latestRaceDate) {
  const [load, setLoad] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getRacerLatestEntry(racerId)
      .then((row) => {
        if (!cancelled) setLoad({ racerId, line: latestEntryLine(row, getTodayJST()) });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("最新の出走表の取得エラー:", err?.message);
        setLoad({ racerId, line: null });
      });
    return () => {
      cancelled = true;
    };
  }, [racerId, latestRaceDate]);
  return load?.racerId === racerId ? load.line : null;
}

function FrontLine({ front }) {
  // 前付けの走が0の選手では出さない（DOM に置かない）
  if (!front || !(front.taken > 0) || front.rate == null) return null;
  return (
    <p className="racer-summary__line" data-testid="racer-summary-front">
      前付け {front.rate.toFixed(0)}%（{front.runs}走中{front.taken}走）
    </p>
  );
}

// 出走表の勝率は大きく出さず、この注の中で期間が違うことを断る（出走表の月を含む6か月の窓。公式の期とは別物）
function ScopeNote({ line }) {
  const entry = line ? `出走表の勝率（${line.dateLabel.slice(5)} は ${line.winRate.toFixed(2)}）` : "出走表の勝率";
  return (
    <p className="racer-summary__note" data-testid="racer-summary-note">
      勝率は着順点（一般戦は1着10点〜6着1点）の平均で、1着の割合ではありません。{entry}は、その出走表の月を含む6か月の成績で、期間が違います
    </p>
  );
}

export default function RacerSummaryBlock({ racerId, name, grade, summary, periodRows, front, latestRaceDate }) {
  const latest = useLatestEntry(racerId, latestRaceDate);
  if (summary === undefined) {
    // 読み込み中も、読み終わりと同じ題・同じ枠（今の級・級の決まり方・注）を値だけ空で置く。高さは中身で決まる
    return (
      <section className="racer-summary racer-summary--loading" aria-busy="true" aria-label="成績の要約">
        <SummaryTitle name={name} />
        <LoadingBox grade={grade} />
        <HowGradeIsDecided />
        <ScopeNote line={latest} />
      </section>
    );
  }
  const today = getTodayJST();
  const next = nextPeriodSummary(periodRows, today);
  return (
    <section className="racer-summary" data-testid="racer-summary" aria-label="成績の要約">
      <SummaryTitle name={name} />
      <CurrentBox summary={summary} grade={grade} periodName={periodNameOf(today)} />
      {next && <NextBox next={next} />}
      <HowGradeIsDecided />
      <ScopeNote line={latest} />
      {summary && (
        <p className="racer-summary__line" data-testid="racer-summary-finals">
          優出 {summary.finals}・優勝 {summary.wins}（{summary.sinceLabel}からの和）
        </p>
      )}
      <FrontLine front={front} />
    </section>
  );
}
