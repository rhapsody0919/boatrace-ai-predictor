import { useMemo } from "react";
import { useParams } from "react-router-dom";
import {
  buildPeriodRows,
  buildCourseRows,
  COURSE_SUM_PERIODS,
} from "../../pure/racerOfficialPeriodStats.js";
import { buildChartData, chartRates, RACER_COURSE_SECTION_ID } from "./RacerOfficialStatsLogic";
import { useHashLanding } from "../../hooks/useHashLanding.js";
import { courseRowDir } from "../../pure/sixBoatCourseStats.js";
import { toneOf } from "../../pure/compareBaseline.js";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "../race/TermHintButton";
import MyAddPartButton from "../my/MyAddPartButton.jsx";
import "./RacerOfficialStats.css";

/**
 * 選手ページの公式の成績（期別成績の推移・進入コース別成績）（GS00、2026-10-28）。
 *
 * 出してよい範囲は data-scientist の確認（docs/design/racer-period-stats/analysis/display-scope.md）:
 * 推移に「調子」や上下の矢印を付けない、「通算」「年別」と言わない、進入10未満の率は出さない・
 * 10〜29は「参考」、どのセルにも進入数を出す、級の中で順位を付けない。
 * 見せ方はファン4人の議論（docs/design/racer-period-stats/fan-panel.md）。
 */

const DEFAULT_VISIBLE_PERIODS = 4;

// 率は小数1桁で切り捨てる。公式の2連対率（fan）は切り捨てで、同じ行の中で丸め方をそろえる（data-accuracy-verifier）
const pct = (v) =>
  v === null ? "-" : `${(Math.floor(v * 10 + 1e-9) / 10).toFixed(1)}%`;
const st = (v) => (v === null ? "-" : v.toFixed(2));

// 狭い幅では表が横に長い。送れることが分からず、端で切れた数字（116 が「11」）を読み違えた（ファン評価 #2051 2周目）
function ScrollHint() {
  return (
    <p className="racer-official-scroll-hint" aria-hidden="true">
      ← 表は横にスクロールできます →
    </p>
  );
}

function PeriodTable({ rows }) {
  return (
    <>
    <ScrollHint />
    <div className="racer-official-table-wrap">
      <table className="racer-official-table">
        <thead>
          <tr>
            <th scope="col">期（集計期間）</th>
            <th scope="col">勝率</th>
            <th scope="col">2連対率</th>
            <th scope="col">3連対率</th>
            <th scope="col">出走</th>
            <th scope="col">1着</th>
            <th scope="col">優出</th>
            <th scope="col">優勝</th>
            <th scope="col">平均ST</th>
            <th scope="col">この期で決まった級</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {r.label}
                <span className="racer-official-sub">{r.range}</span>
              </th>
              {r.starts === 0 ? (
                <td colSpan={8} className="racer-official-empty">
                  出走なし
                </td>
              ) : (
                <>
                  <td>{r.winRate === null ? "-" : r.winRate.toFixed(2)}</td>
                  <td>{pct(r.top2Rate)}</td>
                  <td>{pct(r.top3Rate)}</td>
                  <td>{r.starts}</td>
                  <td>{r.firsts}</td>
                  <td>{r.finals}</td>
                  <td>{r.wins}</td>
                  <td>{st(r.avgSt)}</td>
                </>
              )}
              <td>
                {r.grade ?? "-"}
                {r.grade && (
                  <span className="racer-official-sub">適用 {r.applied}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function CourseRateCell({ value, reliability }) {
  if (reliability === "none")
    return <td className="racer-official-empty">-</td>;
  return (
    <td>
      {pct(value)}
      {reliability === "reference" && (
        <span className="racer-official-sub">参考</span>
      )}
    </td>
  );
}

// 全選手の同じコース（直近3期）と比べる（意味づけ 2026-11-26）。判定は出走表・枠別情報の6艇の表と同じ（courseRowDir）。
// 緑・赤（棒の色）は偶然のぶれを超えたときだけ。「参考」（10〜29走）と基準の無いコースは色なし。
// 「▲全選手より高い」等の文字と ▲▼ は外した（plan.md §14、オーナー 2026-11-28）。比べる相手は「全選手 Y%」の値で出す
function compareOf(c, national) {
  const avg = national?.[c.course]?.winRate ?? null;
  if (c.reliability === "none" || c.winRate === null || avg === null) return null;
  const dir = courseRowDir({
    reliability: c.reliability === "firm" ? "ok" : "warn",
    winRate: c.winRate, avg, entries: c.entries, course: c.course,
  });
  return { avg, dir, tone: toneOf(dir, "high"), diff: c.winRate - avg };
}

// 1着率の棒（0〜100%）に全選手の位置の縦線（型1・値の尺度。オーナー 2026-11-27 が「+28.6pt」の文字より選んだ）。値と全選手の値を並べる
function CourseWinBars({ summary, national }) {
  return (
    <ul className="racer-official-winbars" aria-label="進入コース別の1着率と全選手">
      {summary.courses.map((c) => {
        const cmp = compareOf(c, national);
        return (
          <li key={c.course} className="racer-official-bar-row" data-tone={cmp?.tone ?? "plain"}>
            <span className="racer-official-bar-label">{c.course}コース</span>
            <span className="racer-official-bar-track racer-official-winbar-track">
              {c.winRate !== null && (
                <span
                  className={`racer-official-bar-fill racer-official-winbar-fill${cmp?.tone ? ` racer-official-winbar-fill--${cmp.tone}` : ""}`}
                  style={{ width: `${c.winRate}%` }}
                />
              )}
              {cmp && (
                <span className="racer-official-winbar-base" style={{ left: `${cmp.avg}%` }} />
              )}
            </span>
            <span className="racer-official-bar-value">
              {c.winRate === null
                ? c.entries === 0 ? "進入なし" : `進入${c.entries}走`
                : `1着率 ${pct(c.winRate)}${c.reliability === "reference" ? "（参考）" : ""}`}
              {cmp && `・全選手 ${cmp.avg.toFixed(1)}%`}
              {/* 色の意味（偶然のぶれを超えた差）は見た目では「?」の中。読み上げでは色が伝わらないので文で補う（visual-designer 11/29、WCAG 1.4.1） */}
              {cmp?.tone && (
                <span className="racer-official-winbar-sr">
                  （全選手との差は偶然のぶれを超える）
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// 進入コース別の表（コース・進入・1着率・2連対率・3連対率・平均ST）
function CourseTable({ summary }) {
  return (
    <div className="racer-official-table-wrap">
      <table className="racer-official-table">
        <thead>
          <tr>
            <th scope="col">コース</th>
            <th scope="col">進入</th>
            <th scope="col">1着率</th>
            <th scope="col">2連対率</th>
            <th scope="col">3連対率</th>
            <th scope="col">平均ST</th>
          </tr>
        </thead>
        <tbody>
          {summary.courses.map((c) => (
            <tr key={c.course}>
              <th scope="row">{c.course}</th>
              <td>{c.entries === 0 ? "進入なし" : c.entries}</td>
              <CourseRateCell value={c.winRate} reliability={c.reliability} />
              <CourseRateCell
                value={c.top2Rate}
                reliability={c.reliability}
              />
              <CourseRateCell
                value={c.top3Rate}
                reliability={c.reliability}
              />
              <td>{c.reliability === "none" ? "-" : st(c.avgSt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// /my の「選手の進入コース別成績」の部品でも使う（docs/design/my-dashboard/ plan §3。選手ページと同じ値・母数・期間の札）。
// anchorId は選手ページだけで渡す（/my に同じ id を2つ置かない）。#<anchorId> で開くとここへ動く
// action: 見出しの直下のボタン（選手ページの「＋マイボードに足す」。/my の部品の中では渡さない）
export function CourseSection({ summary, courseBaseline, anchorId, action = null }) {
  useHashLanding(anchorId, Boolean(anchorId));
  const national = courseBaseline?.status === "ready" ? courseBaseline.national : null;
  const first = summary.periods.at(-1);
  const last = summary.periods[0];
  const rangeText = `${first.range.split("〜")[0]}〜${last.range.split("〜")[1]}`;
  return (
    <div id={anchorId} className="racer-official-block racer-official-block--bars">
      {/* 集計期間の案B（plan.md §14、オーナー 2026-11-30）: 見出しには期の数だけ。日付の範囲・元の期・除いた期と、
          集計の決め方（進入コースで分ける・10走未満・公式サイトと合わない理由・平均ST）は「?」の中 */}
      <h3>
        {/* 期を飛ばした選手は、比べる相手（全選手の直近3期）と窓がずれるので見出しで断る（ファン評価 11/30 P2） */}
        進入コース別成績（公式・{summary.periods.length}期
        {summary.contiguous ? "" : "、出走のない期を除く"}）
        <TermHintButton
          termKey="racerCourseSection"
          values={{ n: summary.periods.length }}
          period={`${rangeText}（${[...summary.periods].reverse().map((p) => p.label).join("・")}）`}
        />
      </h3>
      {action}
      <ul className="racer-official-bars" aria-label="進入コース別の2連対率">
        {summary.courses.map((c) => (
          <li key={c.course} className="racer-official-bar-row">
            <span className="racer-official-bar-label">{c.course}コース</span>
            <span className="racer-official-bar-track">
              {c.top2Rate !== null && (
                <span
                  className="racer-official-bar-fill"
                  style={{ width: `${c.top2Rate}%` }}
                />
              )}
            </span>
            <span className="racer-official-bar-value">
              {c.entries === 0
                ? "進入なし"
                : c.top2Rate === null
                  ? `進入${c.entries}走`
                  : `2連対率 ${pct(c.top2Rate)}${c.reliability === "reference" ? "（参考）" : ""}・進入${c.entries}走`}
            </span>
          </li>
        ))}
      </ul>
      <CourseTable summary={summary} />
      {/* 1着率の段は表の後ろ。PC は「2連対率の棒｜表」を左右に並べ行をそろえるので、その間に入れない */}
      {national && (
        <>
          <h4 className="racer-official-winbars-title">
            1着率（
            <span className="racer-official-winbar-sample" aria-hidden="true" />
            は全選手の同じコース・直近3期）
            {/* 色の付け方の説明は「?」の中（plan.md §14） */}
            <TermHintButton termKey="racerCourseWinVsAll" />
          </h4>
          <CourseWinBars summary={summary} national={national} />
        </>
      )}
      {courseBaseline?.status === "error" && (
        <InlineFetchError message="比べる値（同じコースの全選手の1着率）を読み込めませんでした。" onRetry={courseBaseline.reload} />
      )}
    </div>
  );
}

// 節の題。読み込み中の枠（RacerOfficialStatsLoading）も同じ題を出す
export function OfficialHeading({ id, racerName }) {
  return (
    <h2 id={id}>
      {racerName ? (
        <>
          <span translate="no">{racerName}</span>
          の公式成績（期別・進入コース別）
        </>
      ) : (
        "公式成績（期別・進入コース別）"
      )}
    </h2>
  );
}

export default function RacerOfficialStats({ rows, racerName, courseBaseline }) {
  // 選手ページ（/racer/:racerId）の「＋マイボードに足す」（/my の spec §4、T5b）。公開までと ja 以外は描かない
  const racerId = Number(useParams().racerId);
  const addAction = Number.isInteger(racerId) && racerId > 0
    ? <MyAddPartButton card="racer.courseStats" params={{ racerId }} entry="racer_page" />
    : null;
  const periodRows = useMemo(() => buildPeriodRows(rows), [rows]);
  const courseSummary = useMemo(
    () => buildCourseRows(rows, COURSE_SUM_PERIODS),
    [rows],
  );
  // 0行（新人・出走なし）も節の題と1行を残す。待ちの枠（RacerOfficialStatsLoading）が消えて下の節が跳ねるのを小さくする
  if (periodRows.length === 0) {
    return (
      <section className="racer-official-stats" aria-labelledby="racer-official-h2">
        <OfficialHeading id="racer-official-h2" racerName={racerName} />
        <div className="racer-official-block">
          <h3>期別成績（公式）</h3>
          <p className="racer-official-note">公式の期別成績はまだありません</p>
        </div>
      </section>
    );
  }

  const latest = periodRows[0];
  const oldest = periodRows.at(-1);
  // 出走のある期があるか（全期出走なしなら、その旨を書く）
  const rates = chartRates(buildChartData(periodRows));
  const visible = periodRows.slice(0, DEFAULT_VISIBLE_PERIODS);
  const rest = periodRows.slice(DEFAULT_VISIBLE_PERIODS);

  return (
    <section
      className="racer-official-stats"
      aria-labelledby="racer-official-h2"
    >
      <OfficialHeading id="racer-official-h2" racerName={racerName} />

      <div className="racer-official-block">
        {/* 集計期間の案B（plan.md §14、オーナー 2026-11-30）: 見出しには期の数だけ。日付の範囲（最も古い期の始まり〜最新の期の終わり）と、
            公開の時期・全国勝率と合わない理由・「この期で決まった級」・推移の図の場所は「?」の中 */}
        <h3>
          期別成績（公式・{periodRows.length}期）
          <TermHintButton
            termKey="racerPeriodSection"
            period={`${oldest.range.split("〜")[0]}〜${latest.range.split("〜")[1]}`}
          />
        </h3>
        {rates.length === 0 && (
          <p className="racer-official-note">
            この{periodRows.length}期に出走はありません。
            {latest.range.split("〜")[1]}
            より後の走は、その期が終わって公式の期別成績が公開されると載ります。
          </p>
        )}
        {/* 期ごとの勝率の段は、成績・調子の欄の「勝率の推移（公式の期ごと）」に1つにまとめた（オーナー 2026-11-27）。その案内は「?」の中 */}
        <PeriodTable rows={visible} />
        {rest.length > 0 && (
          <details className="racer-official-more">
            <summary>それより前の{rest.length}期を見る</summary>
            <PeriodTable rows={rest} />
          </details>
        )}
      </div>

      {courseSummary && (
        <CourseSection summary={courseSummary} courseBaseline={courseBaseline} anchorId={RACER_COURSE_SECTION_ID} action={addAction} />
      )}
    </section>
  );
}
