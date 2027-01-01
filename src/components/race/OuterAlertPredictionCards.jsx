/**
 * レース詳細の AI予想タブの「着順の見込み」「1着・2着の見込み」「3連単の全120通り」（spec FR-4、モック版15、オーナー承認 2026-12-10・
 * docs/design/outer-boats-alert/mock/approved.md）。値は outer_alert_predictions の1行（C1 の v2）で、新しく推定しない。
 * - 着順の見込み: 艇番の順の6行。1本の棒に1着・2着以内・3着以内を重ね、右に1着%（オーナー決定「質問2は1着%」）。
 *   新人の艇も C1 の値で、名前の下に新人の印（オーナー 2026-12-10「C1 にそろえる」。spec FR-4 の「成長モデルの3着以内だけ」を改めた）
 * - 1着・2着の見込み: 公式の2連単の表と同じ横＝1着・縦＝2着の6×6（p_trifecta の3着の和、オーナー 2026-12-11）。押すと i-j のときの3着
 * - 新人の艇の組も C1 の値をそのまま出す（研究が確認の期で新人の較正を測り事前の線の内、依頼元 12/10）
 * - 確定後は実際の着順（a-b-c）に形と文字の印（表の角の三角・3着の札・120通りの枠と順位）。中止・返還・失格で欠けたら出さない（visual-designer 12/14）
 * 読みの材料として出し、買い目・回収率は出さない。公開は isOuterAlertEnabled（呼び出し側）。
 */
// i18n-allow-file: 新しい節は ja だけ（呼び出し側が i18n.resolvedLanguage === "ja" のときだけ描く）
import { useEffect, useRef, useState } from "react";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import OuterAlertOneWin from "./OuterAlertOneWin";
import OuterAlertBadgeCard from "./OuterAlertBadgeCard";
import OuterAlertLiveCard from "./OuterAlertLiveCard";
import { ValueTag } from "./OuterAlertMarks";
import { liveMarks } from "../../pure/outerAlertLiveView.js";
import { useOuterAlertLive } from "../../hooks/useOuterAlertLive.js";
import { useExhibitionCardData } from "../../hooks/useExhibitionCardData.js";
import { alertBoatsOf } from "../../pure/outerAlertBands.js";
import { BOAT_COLORS } from "../../utils/colors";
import InlineFetchError from "../InlineFetchError";
import { isBetJudgeable } from "../../utils/raceOutcome";
import { getOuterAlertRace } from "../../services/predictionQueries5.js";
import { useRookieFacts } from "../../hooks/useRookieFacts.js";
import {
  argmaxBoat,
  firstSecondMatrix,
  rankedTrifecta,
  thirdGiven,
  topExacta,
} from "../../pure/outerAlertTrifecta.js";
import "./OuterAlertPredictionCards.css";

const BOATS = [1, 2, 3, 4, 5, 6];
const NONE = new Set();
const pct = (x) => `${Math.round(x * 100)}`;
// 着順の見込みの%。四捨五入で0・100になる値は「0%」「100%」でなく「1%未満」「99%超」（「0%」は「ありえない」、「100%」は「必ず」と読まれる、ファン評価 12/13・12/14）
const LT1 = 0.005;
const GT99 = 0.995;
const edge = (x) => (x < LT1 ? ["1", "%未満"] : x >= GT99 ? ["99", "%超"] : [pct(x), "%"]);
const pctText = (x) => edge(x).join("");
function Pct({ x }) {
  const [n, unit] = edge(x);
  return (
    <>
      {n}
      <small>{unit}</small>
    </>
  );
}
const COLS = ["1着", "2着以内", "3着以内"];
const pct1 = (x) => (x < 0.0005 ? "0.1%未満" : `${(x * 100).toFixed(1)}%`);

// 確定した3連単の組 [a, b, c]。結果が無い・中止・返還・失格で欠けた艇があるときは null（印を出さない）
function resultCombo(result) {
  const c = [result?.rank1, result?.rank2, result?.rank3].map(Number);
  if (!c.every((b) => BOATS.includes(b)) || new Set(c).size !== 3) return null;
  return isBetJudgeable(result, c) ? c : null;
}

function useRaceRow(raceId) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let alive = true;
    getOuterAlertRace(raceId)
      .then((row) => alive && setState({ status: "ok", row }))
      .catch((error) => {
        console.error("AI予想の見込みを読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [raceId]);
  return state;
}

/**
 * after は値の印（null は旗が切れていて印なし）。liveBoats は展示後の判定で付く艇。absent は欠場の艇（値を出さない）。
 * alertLabel は朝の判定の艇に付ける札の字
 */
export function FinishRows({ raceId, row, players, after = null, liveBoats = null, absent = NONE, alertLabel = "アラート" }) {
  const facts = useRookieFacts(raceId, row);
  const alertBoats = new Set(liveBoats ?? alertBoatsOf(row).map((a) => a.boat));
  // 新人の艇も C1 の値（オーナー 12/10「C1 にそろえる」、研究が確認の期で新人の較正を測り事前の線の内）。新人の印だけ添える
  const rookie = (b) => row.p_top3_rookie?.[b - 1] != null;
  const vals = (b) => [row.p_win[b - 1], row.p_top2[b - 1], row.p_top3[b - 1]];
  // 列ごとにいちばん大きい艇（太字）。同じ値は先の艇
  const bestOf = [row.p_win, row.p_top2, row.p_top3].map((v) => argmaxBoat(v.map((x, i) => (absent.has(i + 1) ? -1 : x))));
  const best = bestOf[0];
  return (
    <section className="oapc-card oapc-card--finish" data-testid="oapc-finish">
      {/* 「新しい」の札と読み方の「?」（モック版15）。札はタブの最初の見出しに1つだけ。外す時期は公開（機能フラグを有効にする）のときに決める */}
      {/* 見出しは「何が分かるか」の問いの形で、上から細かくなる（艇ごと → 2艇の並び → 3艇の並び）。番号の①②③は艇の札と同じ形で「② 1着と2着の並び」が2号艇の話に読めるので付けない（visual-designer 12/15）。「組み合わせ」は順番を問わない2連複・3連複に読まれるので「並び」（wording-editor 12/15）。小さい字で何の見込みかを添える（オーナー 2026-12-15「違いが分かりづらい」） */}
      <h3>
        着順の見込み（AI）
        <ValueTag after={after} absent={absent.size > 0} />
        <span className="oapc-new">新しい</span>
        <TermHintButton termKey="outerAlertFinish" />
      </h3>
      {/* 2着以内・3着以内も1着と同じ大きさの数字の列（流しの相手を6艇の並びで見比べる、ファン評価 12/13・visual-designer 12/14）。
          重ねた棒をやめ、列ごとに値の長さの細い棒（1色）。何の値かは列の見出しで分かるので色の凡例は置かない */}
      <div className="oapc-head" aria-hidden="true">
        <span />
        {COLS.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      {BOATS.map((b) => {
        const p = players.find((x) => x.number === b);
        const r = rookie(b);
        const [w, t2, t3] = vals(b);
        return (
          <div key={b} className={`oapc-row${b === best ? " top" : ""}`}>
            <span className="oapc-nm">
              <BoatBadge n={b} size="sm" />
              <span>
                <span translate="no">{p?.name ?? `${b}号艇`}</span>
                <small>
                  {[p?.grade, r && "新人"].filter(Boolean).join("・")}
                  {alertBoats.has(b) && !absent.has(b) && <span className="oapc-alert-tag">{alertLabel}</span>}
                </small>
              </span>
            </span>
            {absent.has(b) ? (
              <span className="oapc-absent">欠場</span>
            ) : (
              [w, t2, t3].map((v, k) => (
              <span
                key={COLS[k]}
                className={`oapc-v${bestOf[k] === b ? " best" : ""}`}
              >
                <b className={k === 0 ? "oapc-win" : undefined}>
                  <Pct x={v} />
                </b>
                <span className="oapc-vb">
                  <i style={{ width: `${pct(v)}%` }} />
                </span>
              </span>
              ))
            )}
            {/* 読み上げ用に2着以内・3着以内を1文でも持つ（見た目は列の見出しと数字） */}
            {!absent.has(b) && <small className="oapc-sub oapc-sr">{`2着以内 ${pctText(t2)}・3着以内 ${pctText(t3)}`}</small>}
            {facts.lines.has(b) && !absent.has(b) && (
              <small className="oapc-rk">
                {/* 「・」の区切りの1組ずつは折り返さない（「31走中」と「17回」の間で切れない、ファン評価 12/12 の P3） */}
                {facts.lines.get(b).split("・").map((part, i) => (
                  <span key={part}>
                    {i > 0 && "・"}
                    <span className="oapc-nw">{part}</span>
                  </span>
                ))}
              </small>
            )}
          </div>
        );
      })}
      {facts.status === "error" && <InlineFetchError message="新人の記録を読み込めませんでした" />}
      {/* 新人の1行を出したときだけ添える（rookie_daily がまだ無いときに指す行の無い注を出さない、ファン評価 12/12 の P2） */}
      {facts.lines.size > 0 && <p className="oapc-sum">新人の走数と3着以内：前日までの走（失格・欠場を含む）</p>}
    </section>
  );
}

export function FirstSecond({ p, res, after = null, absent = NONE }) {
  const m = firstSecondMatrix(p);
  const max = Math.max(...m.flat().filter((x) => x !== null));
  const top = topExacta(p, absent);
  // 確定後は結果の組を選んだ状態で開く（結果から来た人は「AI はどう見ていたか」を見に来る）
  const [sel, setSel] = useState(res ? [res[0], res[1]] : top);
  const [si, sj] = sel;
  const onRes = Boolean(res) && si === res[0] && sj === res[1];
  return (
    <section className="oapc-card oapc-card--fs" data-testid="oapc-first-second">
      <h3>
        1着と2着の並び
        <small className="oapc-h3-sub">2連単の30通り。1着・2着の見込み</small>
        <ValueTag after={after} absent={absent.size > 0} />
        <TermHintButton termKey="outerAlertFirstSecond" />
      </h3>
      <p className="oapc-lead">
        横: 1着／縦: 2着（%）。マスを押すと3着の見込み
        {res && "。右上の三角は結果の1着・2着"}
      </p>
      <div className="oapc-grid">
        {/* 軸の名前は艇番の丸の上の1行に分ける（隅の札は丸と同じ行だと「2着 ①②…」と横に読める、ファン評価 12/11。矢印は順序の記号なので付けない、wording-editor） */}
        <div className="oapc-r oapc-axes">
          <span>2着</span>
          <span>1着</span>
        </div>
        <div className="oapc-r">
          <span className="oapc-h" />
          {BOATS.map((i) => (
            <span key={`h${i}`} className="oapc-h">
              <BoatBadge n={i} size="sm" />
            </span>
          ))}
        </div>
        {/* 公式の2連単のオッズの表と同じく、列（横）が1着・行（縦）が2着（オーナー 2026-12-11「公式に合わせた方が良い」） */}
        {BOATS.map((j) => (
          <div key={`r${j}`} className="oapc-r">
            <span className="oapc-h">
              <BoatBadge n={j} size="sm" />
            </span>
            {BOATS.map((i) =>
              i === j || absent.has(i) || absent.has(j) ? (
                <span key={`${i}-${j}`} className="oapc-x" />
              ) : (
                <button
                  key={`${i}-${j}`}
                  type="button"
                  className={`oapc-c${si === i && sj === j ? " on" : ""}${res?.[0] === i && res?.[1] === j ? " res" : ""}`}
                  style={{
                    "--a": `${Math.round(8 + (72 * m[i - 1][j - 1]) / max)}%`,
                  }}
                  aria-pressed={si === i && sj === j}
                  aria-label={`1着${i}号艇・2着${j}号艇 ${pct1(m[i - 1][j - 1])}${res?.[0] === i && res?.[1] === j ? "（結果の組）" : ""}`}
                  onClick={() => setSel([i, j])}
                >
                  {m[i - 1][j - 1] < 0.0005
                    ? "<0.1"
                    : (m[i - 1][j - 1] * 100).toFixed(1)}
                </button>
              ),
            )}
          </div>
        ))}
      </div>
      <div className="oapc-third" data-testid="oapc-third">
        <p>
          <b>
            {si}-{sj}
          </b>{" "}
          のとき3着（{pct1(m[si - 1][sj - 1])}）
          {/* 印は結果の組を選んだときだけ（条件の違う組の中の印は誤読を招く） */}
          {onRes && <span className="oapc-tag">結果</span>}
        </p>
        {thirdGiven(p, si, sj).filter(({ boat }) => !absent.has(boat)).map(({ boat, p: q }) => (
          <div key={boat} className={`oapc-t${res ? " oapc-t--res" : ""}`}>
            <BoatBadge n={boat} size="sm" />
            <span className="oapc-tb">
              <i
                style={{
                  width: `${q === null ? 0 : pct(q)}%`,
                  background: BOAT_COLORS[boat].bg,
                }}
              />
            </span>
            <b>{q === null ? "—" : `${pct(q)}%`}</b>
            {onRes && boat === res[2] && <span className="oapc-tag">3着</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

// 3連単は見込みの高い10通りを先に出し、全120通りは畳んだ中に置く（120通りの半分以上が「0.1%未満」で上位が埋もれた、オーナー 2026-12-15）
const TOP = 10;
function TopTrifecta({ ranked, res, rankText, partial }) {
  const top = ranked.slice(0, TOP);
  const sum = top.reduce((s, { p: q }) => s + q, 0);
  const max = top[0].p;
  const resKey = res?.join("-");
  return (
    <div className="oapc-top" data-testid="oapc-top">
      <p className="oapc-lead">
        見込みの高い{TOP}通り{!partial && `（合計${pctText(sum)}）`}
      </p>
      <ol>
        {top.map(({ combo, p: q }, n) => {
          const isRes = combo.join("-") === resKey;
          return (
            <li key={combo.join("-")} className={isRes ? "res" : undefined}>
              {/* 順位は畳んだ120通りの左の数字と同じ（目で照らせる） */}
              <span className="n">{n + 1}</span>
              <span className="c">{combo.join("-")}</span>
              <span className="oapc-vb">
                <i style={{ width: `${Math.round((q / max) * 100)}%` }} />
              </span>
              <b>{pct1(q)}</b>
              {isRes && <span className="oapc-tag">結果</span>}
            </li>
          );
        })}
      </ol>
      {/* 結果の組が10通りの外なら、印が無い理由を1行（結論の1行はページの上で、スマホでは遠い。ファン評価 12/15） */}
      {res && !top.some(({ combo }) => combo.join("-") === resKey) && (
        <p className="oapc-lead">
          結果 {resKey} はこの{TOP}通りの外（{ranked.length}通りの{rankText}）
        </p>
      )}
    </div>
  );
}

function AllTrifecta({ ranked, res, resRank, rankText, lowFrom, absent }) {
  const list = useRef(null);
  // スマホの箱（中のスクロール）では、開いたときに結果の行を箱の中だけ送って見せる（ページは動かさない）
  const onToggle = (e) => {
    const ol = list.current;
    const li = ol?.querySelector("li.res");
    if (!e.currentTarget.open || !li || ol.scrollHeight <= ol.clientHeight) return;
    ol.scrollTop = li.offsetTop - ol.offsetTop - ol.clientHeight / 2;
  };
  // PC（1024px 以上、6列の出る幅）は1着の艇ごとの6列（B2、オーナー承認 2026-12-14）。DOM は高い順のまま（スマホ・読み上げの順）で、
  // CSS の order で「1着の艇 × 艇の中の高い順」に並べ替える。列の頭はその艇が1着の20通りの和
  const seen = BOATS.map(() => 0);
  const order = ranked.map(({ combo }) => (combo[0] - 1) * 20 + seen[combo[0] - 1]++);
  // 欠場の艇がある時は、列の和も全部の和も出さない（残りの組を足しても100%にならない）
  const partial = absent.size > 0;
  const boats = BOATS.filter((b) => !absent.has(b));
  const firstSum = (b) => ranked.reduce((s, { combo, p: q }) => s + (combo[0] === b ? q : 0), 0);
  return (
    <details className="oapc-all" onToggle={onToggle}>
      <summary>
        3連単の全{ranked.length}通りの見込み（高い順）<span className="oapc-by1-note">・列は1着の艇ごと、列の中は高い順（左の数字は{ranked.length}通りの順位）</span>
        {res && <span className="oapc-nw">・結果の組は{rankText}</span>}</summary>
      <div className="oapc-by1" aria-hidden="true">
        {boats.map((b) => (
          <span key={b}>
            <BoatBadge n={b} size="sm" />
            が1着 {!partial && <b>{pctText(firstSum(b))}</b>}
          </span>
        ))}
      </div>
      <ol ref={list} style={partial ? { "--oapc-rows": ranked.length / boats.length } : undefined}>
        {ranked.map(({ combo, p: q }, n) => {
          const isRes = n + 1 === resRank;
          return (
            <li key={combo.join("-")} style={{ "--oapc-o": order[n] }} className={[q < 0.0005 && "lo", isRes && "res"].filter(Boolean).join(" ") || undefined}>
              {/* 結果の組が「0.1%未満」なら順位を言い切らず見出しと同じ「N〜」（ファン評価 12/14、6列で最下段の太字が目立った） */}
              <span className="n">{isRes && lowFrom > 0 && n + 1 >= lowFrom ? `${lowFrom}〜` : n + 1}</span>
              {combo.join("-")}
              <b>{pct1(q)}</b>
              {/* 120通りの1行は狭く札が入らない（768px 以上ではみ出た）。見た目は枠と太字の順位、札の語は読み上げだけ。順位は summary と結論の行にも出す */}
              {isRes && <span className="oapc-sr">（結果）</span>}
            </li>
          );
        })}
      </ol>
      {!partial && (
        <p className="oapc-sum">
          120通りを足すと100%<span className="oapc-by1-note">。列の頭は、その艇が1着になる20通りの見込みの和</span>
        </p>
      )}
    </details>
  );
}

/** 展示後の予想を出さない時（旗が切れている時）だけ、今の位置に出す */
const WhenOff = ({ status, children }) => (status === "off" ? children : null);

/** 1号艇の1着の見込み（1号艇が欠場なら出さない）と、欠場の読みの失敗（展示後の形ではカードの中の枠にまとめる） */
function TopNotes({ raceId, w1, inCaution, absent, absentFailed, applied, status }) {
  return (
    <>
      {!absent.has(1) && <OuterAlertOneWin raceId={raceId} ai={edge(w1)} aiWidth={Math.round(w1 * 100)} inCaution={inCaution} live={applied} />}
      {status === "off" && absentFailed && <InlineFetchError message="欠場の情報を読み込めませんでした" />}
    </>
  );
}

// 確定後の結論の1行。結果が無い・組が見つからないときは出さない
function ResultLine({ res, hit, rankText, total }) {
  if (!res || !hit) return null;
  return (
    <p className="oapc-res" data-testid="oapc-result">
      <span>
        結果 <b>{res.join("-")}</b>
      </span>
      ・この組の見込み <span className="oapc-nw">{pct1(hit.p)}（{total}通りの{rankText}）</span>
    </p>
  );
}

/**
 * 画面に出す展示後の状態と、展示の表の材料。展示の値が入った直後は、表を読み終えるまで展示の前の形（朝の見込み）のまま返し、
 * 表・アラート・1着の見込み・着順の見込みを同じ時に差し替える。欠場は先に反映する
 */
function useShownLive(raceId, players, morning, got) {
  const data = useExhibitionCardData(raceId, players, got.status === "after", got.basics, got.status !== "off" && !got.loading);
  if (!data.hold) return { ...got, data };
  // 直前情報が読めなかった形から戻る時は、その形（1つの枠）のまま待つ
  const status = got.status === "error" || !data.basics ? "error" : "waiting";
  return { ...got, data, status, closed: false, live: null, applied: false, row: morning };
}

export default function OuterAlertPredictionCards({ raceId, raceStartTime = null, players = [], result = null, inCaution = null, weather }) {
  const state = useRaceRow(raceId);
  const got = useOuterAlertLive({ raceId, raceStartTime, morning: state.row, result });
  const { row, applied, status, closed, live, basics, absent, absentFailed, loading, stage, retry, data } = useShownLive(raceId, players, state.row, got);
  // 欠場の読みを待ってから出す（先に出すと、欠場の艇のアラートと数字が出てから消える）
  if (state.status === "loading" || loading) return null;
  if (state.status === "error")
    return <InlineFetchError message="AI予想の見込みを読み込めませんでした" />;
  // 行が無いレース（朝の関門で止めた日・表がまだ空）は何も出さない
  if (!state.row) return null;
  const res = resultCombo(result);
  const ranked = rankedTrifecta(row.p_trifecta, absent);
  const resAt = res ? ranked.findIndex(({ combo }) => combo.join("-") === res.join("-")) : -1;
  const resRank = resAt + 1;
  const marked = resAt >= 0 ? res : null;
  // 「0.1%未満」の組は画面で区別できないので、その中の順位は言い切らず「N位以下」（ファン評価 12/14 の P2、札と実際の範囲を合わせる）
  const lowFrom = ranked.findIndex(({ p: q }) => q < 0.0005) + 1;
  const rankText = lowFrom > 0 && resRank >= lowFrom ? `${lowFrom}位以下` : `${resRank}位`;
  const w1 = row.p_win[0];
  const { after, liveBoats } = liveMarks(status, applied, state.row, live);
  // 展示後の予想を出す時は、アラートを展示の表のすぐ下（カードの中）に置く
  const alertProps = { row, players, live: applied ? live : null, absent };
  const badge = <OuterAlertBadgeCard {...alertProps} />;
  return (
    <>
      <OuterAlertLiveCard {...{ raceId, status, closed, live, absent, players, weather, stage, retry, data }} basics={data.status === "loading" ? basics : data.basics} morning={state.row} alert={<OuterAlertBadgeCard {...alertProps} inCard />} />
      {/* PC の一番上: 1号艇の1着の AI の見込みと過去の類似レースの割合（B1、1200px 未満は出さない） */}
      <TopNotes {...{ raceId, w1, inCaution, absent, absentFailed, applied, status }} />
      {/* 結論の1行はカードの並び（PC の2列のグリッド）の外に置く */}
      <ResultLine res={res} hit={ranked[resAt]} rankText={rankText} total={ranked.length} />
      <WhenOff status={status}>{badge}</WhenOff>
      <div className="oapc" id="ai-prediction-finish">
      <FinishRows raceId={raceId} row={row} players={players} after={after} liveBoats={liveBoats} absent={absent} />
      {/* key: 値が朝から展示後に替わったら、選んでいたマスを選び直す */}
      <FirstSecond key={status} p={row.p_trifecta} res={marked} after={after} absent={absent} />
      <section className="oapc-card oapc-card--all">
        <h3>
          1着・2着・3着の並び
          <small className="oapc-h3-sub">3連単の{ranked.length}通り</small>
          <ValueTag after={after} absent={absent.size > 0} />
        </h3>
        <TopTrifecta ranked={ranked} res={marked} rankText={rankText} partial={absent.size > 0} />
        <AllTrifecta ranked={ranked} res={marked} resRank={resRank} rankText={rankText} lowFrom={lowFrom} absent={absent} />
        <p className="oapc-disc">
          AI
          の見込みで、舟券の買い目ではありません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。
        </p>
      </section>
      </div>
    </>
  );
}
