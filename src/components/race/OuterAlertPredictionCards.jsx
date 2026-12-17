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
import { alertBoatsOf } from "../../pure/outerAlertBands.js";
import { BOAT_COLORS } from "../../utils/colors";
import InlineFetchError from "../InlineFetchError";
import { isBetJudgeable } from "../../utils/raceOutcome";
import { getOuterAlertRace, getRookieDaily } from "../../services/predictionQueries5.js";
import { rookieFactLine } from "../../pure/outerAlertRookie.js";
import {
  firstSecondMatrix,
  rankedTrifecta,
  thirdGiven,
} from "../../pure/outerAlertTrifecta.js";
import "./OuterAlertPredictionCards.css";

const BOATS = [1, 2, 3, 4, 5, 6];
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

// 新人の艇の事実の1行（rookie_daily）。艇番→文。新人がいないレースは読まない
function useRookieFacts(raceId, row) {
  const boats = BOATS.filter((b) => row.p_top3_rookie?.[b - 1] != null);
  const key = boats.map((b) => row.racer_ids[b - 1]).join(",");
  const [state, setState] = useState({ status: "ok", lines: new Map() });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const raceDate = raceId.slice(0, 10);
    getRookieDaily(raceDate, key.split(",").map(Number))
      .then((recs) => {
        if (!alive) return;
        const byId = new Map(recs.map((r) => [r.racer_id, r]));
        const lines = new Map();
        for (const b of BOATS) {
          const rec = byId.get(row.racer_ids[b - 1]);
          if (row.p_top3_rookie?.[b - 1] != null && rec) lines.set(b, rookieFactLine(rec, raceDate));
        }
        setState({ status: "ok", lines });
      })
      .catch((error) => {
        console.error("新人の記録を読み込めませんでした:", error);
        if (alive) setState({ status: "error", lines: new Map() });
      });
    return () => {
      alive = false;
    };
  }, [raceId, key, row]);
  return state;
}

function FinishRows({ raceId, row, players }) {
  const facts = useRookieFacts(raceId, row);
  const alertBoats = new Set(alertBoatsOf(row).map((a) => a.boat));
  // 新人の艇も C1 の値（オーナー 12/10「C1 にそろえる」、研究が確認の期で新人の較正を測り事前の線の内）。新人の印だけ添える
  const rookie = (b) => row.p_top3_rookie?.[b - 1] != null;
  const vals = (b) => [row.p_win[b - 1], row.p_top2[b - 1], row.p_top3[b - 1]];
  // 列ごとにいちばん大きい艇（太字）。同じ値は先の艇
  const bestOf = [0, 1, 2].map((k) =>
    BOATS.reduce((a, b) => (vals(b)[k] > vals(a)[k] ? b : a), 1),
  );
  const best = bestOf[0];
  return (
    <section className="oapc-card oapc-card--finish" data-testid="oapc-finish">
      {/* 「新しい」の札と読み方の「?」（モック版15）。札はタブの最初の見出しに1つだけ。外す時期は公開（機能フラグを有効にする）のときに決める */}
      {/* 見出しは「何が分かるか」の問いの形で、上から細かくなる（艇ごと → 2艇の並び → 3艇の並び）。番号の①②③は艇の札と同じ形で「② 1着と2着の並び」が2号艇の話に読めるので付けない（visual-designer 12/15）。「組み合わせ」は順番を問わない2連複・3連複に読まれるので「並び」（wording-editor 12/15）。小さい字で何の見込みかを添える（オーナー 2026-12-15「違いが分かりづらい」） */}
      <h3>
        各艇は何着に入りそう？
        <small className="oapc-h3-sub">艇ごとの着順の見込み</small>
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
                  {alertBoats.has(b) && <span className="oapc-alert-tag">アラート</span>}
                </small>
              </span>
            </span>
            {[w, t2, t3].map((v, k) => (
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
            ))}
            {/* 読み上げ用に2着以内・3着以内を1文でも持つ（見た目は列の見出しと数字） */}
            <small className="oapc-sub oapc-sr">{`2着以内 ${pctText(t2)}・3着以内 ${pctText(t3)}`}</small>
            {facts.lines.has(b) && (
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
      {alertBoats.size > 0 && (
        <p className="oapc-sum">アラートの割合は、同じくらいの見込みだった過去の実績です。この表の%は、今日の AI の見込みです。</p>
      )}
      {facts.status === "error" && <InlineFetchError message="新人の記録を読み込めませんでした" />}
      {/* 注は新人の1行を出したときだけ（文は wording-editor を通した文。12/10 の承認の文を 12/12 に「前日まで」と「N走中n回」へ改めた、ファン評価の P1・P3）。
          rookie_daily がまだ無い（朝の生成の前）ときに、指す行の無い注を出さない（ファン評価 12/12 の P2） */}
      {facts.lines.size > 0 && (
        <p className="oapc-sum">
          新人の行の走数と3着以内は、前日までの記録にある走だけで出しています。走数には、失格・欠場の走も含みます。見込みには直近の走の結果も入っています。
        </p>
      )}
    </section>
  );
}

function FirstSecond({ p, res }) {
  const m = firstSecondMatrix(p);
  const max = Math.max(...m.flat().filter((x) => x !== null));
  const top = BOATS.flatMap((i) =>
    BOATS.filter((j) => j !== i).map((j) => [i, j]),
  ).reduce((a, c) => (m[c[0] - 1][c[1] - 1] > m[a[0] - 1][a[1] - 1] ? c : a));
  // 確定後は結果の組を選んだ状態で開く（結果から来た人は「AI はどう見ていたか」を見に来る）
  const [sel, setSel] = useState(res ? [res[0], res[1]] : top);
  const [si, sj] = sel;
  const onRes = Boolean(res) && si === res[0] && sj === res[1];
  return (
    <section className="oapc-card oapc-card--fs" data-testid="oapc-first-second">
      <h3>
        1着と2着の並び
        <small className="oapc-h3-sub">2連単の30通り。1着・2着の見込み</small>
        <TermHintButton termKey="outerAlertFirstSecond" />
      </h3>
      <p className="oapc-lead">
        横が1着、縦が2着（2連単の表と同じ向き）。数字は%で、濃いほど見込みが高い。マスを押すと3着の見込み。
        {res && "右上の三角は結果の1着・2着。"}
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
              i === j ? (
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
        {thirdGiven(p, si, sj).map(({ boat, p: q }) => (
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
function TopTrifecta({ ranked, res, rankText }) {
  const top = ranked.slice(0, TOP);
  const sum = top.reduce((s, { p: q }) => s + q, 0);
  const max = top[0].p;
  const resKey = res?.join("-");
  return (
    <div className="oapc-top" data-testid="oapc-top">
      <p className="oapc-lead">
        見込みの高い{TOP}通り。この{TOP}通りのどれかになる見込みは合わせて {pctText(sum)}（120通り全部で100%）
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
          結果 {resKey} はこの{TOP}通りの外（120通りの{rankText}）
        </p>
      )}
    </div>
  );
}

function AllTrifecta({ ranked, res, resRank, rankText, lowFrom }) {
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
  const firstSum = BOATS.map((b) => ranked.reduce((s, { combo, p: q }) => s + (combo[0] === b ? q : 0), 0));
  return (
    <details className="oapc-all" onToggle={onToggle}>
      <summary>
        3連単の全120通りの見込み（高い順）<span className="oapc-by1-note">・列は1着の艇ごと、列の中は高い順（左の数字は120通りの順位）</span>
        {res && <span className="oapc-nw">・結果の組は{rankText}</span>}</summary>
      <div className="oapc-by1" aria-hidden="true">
        {BOATS.map((b, i) => (
          <span key={b}>
            <BoatBadge n={b} size="sm" />
            が1着 <b>{pctText(firstSum[i])}</b>
          </span>
        ))}
      </div>
      <ol ref={list}>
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
      <p className="oapc-sum">
        120通りを足すと100%<span className="oapc-by1-note">。列の頭は、その艇が1着になる20通りの見込みの和</span>
      </p>
    </details>
  );
}

export default function OuterAlertPredictionCards({ raceId, players = [], result = null, inCaution = null }) {
  const state = useRaceRow(raceId);
  if (state.status === "loading") return null;
  if (state.status === "error")
    return <InlineFetchError message="AI予想の見込みを読み込めませんでした" />;
  // 行が無いレース（朝の関門で止めた日・表がまだ空）は何も出さない
  if (!state.row) return null;
  const res = resultCombo(result);
  const ranked = rankedTrifecta(state.row.p_trifecta);
  const resAt = res ? ranked.findIndex(({ combo }) => combo.join("-") === res.join("-")) : -1;
  const resRank = resAt + 1;
  // 「0.1%未満」の組は画面で区別できないので、その中の順位は言い切らず「N位以下」（ファン評価 12/14 の P2、札と実際の範囲を合わせる）
  const lowFrom = ranked.findIndex(({ p: q }) => q < 0.0005) + 1;
  const rankText = lowFrom > 0 && resRank >= lowFrom ? `${lowFrom}位以下` : `${resRank}位`;
  const w1 = state.row.p_win[0];
  return (
    <>
      {/* PC の一番上: 1号艇の1着の AI の見込みと過去の類似レースの割合（B1、1200px 未満は出さない） */}
      <OuterAlertOneWin raceId={raceId} ai={edge(w1)} aiWidth={Math.round(w1 * 100)} inCaution={inCaution} />
      {/* 結論の1行はカードの並び（PC の2列のグリッド）の外に置く */}
      {res && resAt >= 0 && (
        <p className="oapc-res" data-testid="oapc-result">
          <span>
            結果 <b>{res.join("-")}</b>
          </span>
          ・この組の見込み <span className="oapc-nw">{pct1(ranked[resAt].p)}（120通りの{rankText}）</span>
        </p>
      )}
      <OuterAlertBadgeCard row={state.row} players={players} />
      <div className="oapc" id="ai-prediction-finish">
      <FinishRows raceId={raceId} row={state.row} players={players} />
      <FirstSecond p={state.row.p_trifecta} res={resAt >= 0 ? res : null} />
      <section className="oapc-card oapc-card--all">
        <h3>
          1着・2着・3着の並び
          <small className="oapc-h3-sub">3連単の120通り</small>
        </h3>
        <TopTrifecta ranked={ranked} res={resAt >= 0 ? res : null} rankText={rankText} />
        <AllTrifecta ranked={ranked} res={resAt >= 0 ? res : null} resRank={resRank} rankText={rankText} lowFrom={lowFrom} />
        <p className="oapc-disc">
          AI
          の見込みで、舟券の買い目ではありません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。
        </p>
      </section>
      </div>
    </>
  );
}
