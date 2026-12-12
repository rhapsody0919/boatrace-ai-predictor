import { useContext, useRef } from "react";
import { Link } from "react-router-dom";
import BoatBadge from "../BoatBadge";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { TermButton } from "./SheetButtons";
import { AssistSheetContext } from "./assistSheetContext";

const pct = (k, n) => Math.round((k / n) * 100);

/** よく出た組の並び。組と件数は改行で分けない（ファン評価 1周目 指摘6） */
export function ComboList({ rows }) {
  return rows.map(([x, k], i) => (
    <span key={x.join("-")}>
      {i > 0 && "　"}
      <span className="ta-nowrap">{C.trifectaCount(x.join("-"), k)}</span>
    </span>
  ));
}

/**
 * 軸の艇を選ぶ1本の帯（BOA-845、承認モック v3）。「軸（1着）」の札＋6つ（丸と「軸」の2段）。選んだ艇は塗り。
 * 図の艇の丸（押すと深掘り）と見た目を分ける。radiogroup なので左右の矢印でも選べる
 */
function AxisPicker({ axis, onAxis }) {
  const refs = useRef([]);
  const move = (e, b) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = ((b - 1 + step + 6) % 6) + 1;
    onAxis(next);
    refs.current[next - 1]?.focus();
  };
  return (
    <div className="ta-axis-pick-row">
      <span className="ta-axis-pick-lbl">{C.followAxisLabel}</span>
      <div
        className="ta-axis-pick"
        role="radiogroup"
        aria-label={C.followAxisGroup}
      >
        {[1, 2, 3, 4, 5, 6].map((b) => (
          <button
            key={b}
            ref={(el) => (refs.current[b - 1] = el)}
            type="button"
            role="radio"
            aria-checked={b === axis}
            aria-label={`${b}号艇を${C.followAxisBtn}`}
            tabIndex={b === axis ? 0 : -1}
            onClick={() => b !== axis && onAxis(b)}
            onKeyDown={(e) => move(e, b)}
          >
            <BoatBadge n={b} size="sm" />
            <span aria-hidden="true">{C.followAxisBtn}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 軸のボタンの帯・見出し・結論の1行（「相手」の上の段）。WinFollowers と撮影用の頁（src/snsCapture、完全版 f01 の撮影）が同じ部品を描く
 * @param {{f: object|null, axis: number, onAxis: (boat: number) => void, auto: boolean}} props
 */
export function FollowTop({ f, axis, onAxis, auto }) {
  // SNS の撮影の頁はシートの仕組み（AssistSheetContext）が無いので「?」を出さない（撮影の props の契約は変えない）
  const hint = useContext(AssistSheetContext) !== null;
  const others = [1, 2, 3, 4, 5, 6].filter((b) => b !== axis);
  const topBoat =
    f && !f.few
      ? others.reduce((a, b) => (f.second[b - 1] > f.second[a - 1] ? b : a))
      : null;
  const concl = topBoat
    ? C.followConcl(axis, topBoat, pct(f.second[topBoat - 1], f.n))
    : null;
  return (
    <>
      <AxisPicker axis={axis} onAxis={onAxis} />
      {/* 見出しの丸は艇番の数字なので、読み上げは「{X}号艇を軸にしたときの2着」の1つにまとめる */}
      <h3 className="ta-follow-h" aria-label={C.followHeading(axis)}>
        <BoatBadge n={axis} size="sm" />
        {C.followHeading(axis).replace(/^\d+/, "")}
        {/* 意味・期間・読み方は「?」のシートへ（M2） */}
        {hint && <TermButton term="軸にしたときの2着" />}
      </h3>
      {auto && <p className="ta-note">{C.followAuto(axis)}</p>}
      {concl && (
        <p className="ta-follow-concl ta-num">
          {concl[0]}
          <b>{concl[1]}</b>
        </p>
      )}
    </>
  );
}

/**
 * 6艇の2着の棒の表（軸の艇は「軸（1着）」）。WinFollowers と撮影用の頁が同じ部品を描く
 * @param {{f: object, axis: number, marks?: ReturnType<typeof import("../../../utils/assistSummary").axisMarks>|null}} props
 */
export function FollowTable({ f, axis, marks = null }) {
  return (
    <table className="ta-follow ta-num">
      <tbody>
        {[1, 2, 3, 4, 5, 6].map((b) => (
          <tr key={b}>
            <th scope="row">
              {/* 読み上げは「{n}号艇」の1回だけ（丸の数字と重ねない） */}
              <span aria-hidden="true">
                <BoatBadge n={b} size="sm" />
              </span>
              <span className="ta-sr">{`${b}号艇`}</span>
            </th>
            {b === axis ? (
              <td colSpan={3} className="ta-follow-axis">
                {C.followAxisLabel}
              </td>
            ) : f.few ? (
              <td colSpan={3}>{C.followCount(f.second[b - 1])}</td>
            ) : (
              <>
                <td className="ta-follow-bar">
                  <span className="ta-follow-track" aria-hidden="true">
                    <span
                      className="ta-follow-fill"
                      style={{
                        width: `${(f.second[b - 1] / f.n) * 100}%`,
                      }}
                    />
                  </span>
                </td>
                <td className="ta-follow-p">
                  <b>{pct(f.second[b - 1], f.n)}%</b>
                </td>
                <td
                  className={`ta-follow-u${marks?.[b - 1] ? ` ta-follow-m-${marks[b - 1].mark}` : ""}`}
                >
                  {marks?.[b - 1] ? C.followDiff(marks[b - 1].d) : ""}
                </td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 「{X}号艇を軸にしたときの2着」（BOA-845、spec D-48、承認モック v3）。範囲は全艇とも会場の全レース（scenario の VA）。
 * 6行固定（軸の艇は「軸（1着）」）。棒と割合は軸のときの2着。差のある行に符号つきの差（axisMarks。G1 束5d）。
 * 3着は軸の艇で変わらない（boa845-axis-place.md）ので出さない。30件未満は割合を出さず件数だけ
 * @param {{f: ReturnType<typeof import("../../../utils/assistSummary").winFollowers>|null,
 *   marks: （assistSummary.axisMarks）, axis: number, venue: string|null,
 *   onAxis: (boat: number) => void, auto: boolean, raceId: string}} props auto は1着の候補に合わせて選んだとき
 */
export default function WinFollowers({
  f,
  marks = null,
  axis,
  venue,
  onAxis,
  auto,
  raceId,
}) {
  return (
    <section className="ta-box">
      <FollowTop f={f} axis={axis} onAxis={onAxis} auto={auto} />
      <p className="ta-note">{C.followNoThird}</p>
      {f ? (
        <>
          <span className="ta-scopechip ta-num">
            {C.followScope(C.followVenueAll(venue), axis, f.n)}
          </span>
          {f.few ? (
            <p className="ta-note">{C.flowFew}</p>
          ) : (
            <div className="ta-follow-legend" aria-hidden="true">
              <span>
                <i className="ta-follow-lf" />
                {C.followLegendAxis(axis)}
              </span>
            </div>
          )}
          <FollowTable f={f} axis={axis} marks={marks} />
          {marks?.some(Boolean) && (
            <p className="ta-note">{C.followMarkNote(axis)}</p>
          )}
          {f.topTrifecta.length > 0 && (
            <p className="ta-note ta-num">
              {C.flowTopTrifecta}: <ComboList rows={f.topTrifecta} />
            </p>
          )}
        </>
      ) : (
        <p className="ta-note">{C.followNone(axis)}</p>
      )}
      {/* 龍神ソナーの着順の流れ（サンキー図）へ。軸を1着に選んだ状態で開く（BOA-847） */}
      <Link
        className="ta-follow-sonar"
        to={`/race/${raceId}?tab=sonar&sonar=scenario&first=${axis}`}
      >
        <span>
          <b>{C.followSonar}</b>
          <span className="ta-follow-sonar-sub">{C.followSonarSub(axis)}</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </section>
  );
}
