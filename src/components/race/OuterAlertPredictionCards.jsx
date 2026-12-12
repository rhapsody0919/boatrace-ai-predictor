/**
 * レース詳細の AI予想タブの「着順の見込み」「1着・2着の見込み」「3連単の全120通り」（spec FR-4、モック版15、オーナー承認 2026-12-10・
 * docs/design/outer-boats-alert/mock/approved.md）。値は outer_alert_predictions の1行（C1 の v2）で、新しく推定しない。
 * - 着順の見込み: 艇番の順の6行。1本の棒に1着・2着以内・3着以内を重ね、右に1着%（オーナー決定「質問2は1着%」）。
 *   新人の艇も C1 の値で、名前の下に新人の印（オーナー 2026-12-10「C1 にそろえる」。spec FR-4 の「成長モデルの3着以内だけ」を改めた）
 * - 1着・2着の見込み: 公式の2連単の表と同じ横＝1着・縦＝2着の6×6（p_trifecta の3着の和、オーナー 2026-12-11）。押すと i-j のときの3着
 * - 新人の艇の組も C1 の値をそのまま出す（研究が確認の期で新人の較正を測り事前の線の内、依頼元 12/10）
 * 読みの材料として出し、買い目・回収率は出さない。公開は isOuterAlertEnabled（呼び出し側）。
 */
// i18n-allow-file: 新しい節は ja だけ（呼び出し側が i18n.resolvedLanguage === "ja" のときだけ描く）
import { useEffect, useState } from "react";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import { BOAT_COLORS } from "../../utils/colors";
import InlineFetchError from "../InlineFetchError";
import { getOuterAlertRace } from "../../services/predictionQueries5.js";
import {
  firstSecondMatrix,
  rankedTrifecta,
  thirdGiven,
} from "../../pure/outerAlertTrifecta.js";
import "./OuterAlertPredictionCards.css";

const BOATS = [1, 2, 3, 4, 5, 6];
const pct = (x) => `${Math.round(x * 100)}`;
const pct1 = (x) => (x < 0.0005 ? "0.1%未満" : `${(x * 100).toFixed(1)}%`);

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

function FinishRows({ row, players }) {
  // 新人の艇も C1 の値（オーナー 12/10「C1 にそろえる」、研究が確認の期で新人の較正を測り事前の線の内）。新人の印だけ添える
  const rookie = (b) => row.p_top3_rookie?.[b - 1] != null;
  const best = BOATS.reduce(
    (a, b) => (row.p_win[b - 1] > row.p_win[a - 1] ? b : a),
    1,
  );
  return (
    <section className="oapc-card" data-testid="oapc-finish">
      {/* 「新しい」の札と読み方の「?」（モック版15）。札はタブの最初の見出しに1つだけ。外す時期は公開（機能フラグを有効にする）のときに決める */}
      <h3>
        着順の見込み
        <span className="oapc-new">新しい</span>
        <TermHintButton termKey="outerAlertFinish" />
      </h3>
      <p className="oapc-lg">
        <i className="w" />
        1着
        <i className="t2" />
        2着以内
        <i className="t3" />
        3着以内{"　"}右の数は1着
      </p>
      {BOATS.map((b) => {
        const p = players.find((x) => x.number === b);
        const r = rookie(b);
        const [w, t2, t3] = [
          row.p_win[b - 1],
          row.p_top2[b - 1],
          row.p_top3[b - 1],
        ];
        return (
          <div key={b} className={`oapc-row${b === best ? " top" : ""}`}>
            <span className="oapc-nm">
              <BoatBadge n={b} size="sm" />
              <span>
                <span translate="no">{p?.name ?? `${b}号艇`}</span>
                <small>
                  {[p?.grade, r && "新人"].filter(Boolean).join("・")}
                </small>
              </span>
            </span>
            <span className="oapc-bar">
              <i className="t3" style={{ width: `${pct(t3)}%` }} />
              <i className="t2" style={{ width: `${pct(t2)}%` }} />
              <i className="w" style={{ width: `${pct(w)}%` }} />
            </span>
            <b className="oapc-win">
              {pct(w)}
              <small>%</small>
            </b>
            <small className="oapc-sub">{`2着以内 ${pct(t2)}%・3着以内 ${pct(t3)}%`}</small>
          </div>
        );
      })}
    </section>
  );
}

function FirstSecond({ p }) {
  const m = firstSecondMatrix(p);
  const max = Math.max(...m.flat().filter((x) => x !== null));
  const top = BOATS.flatMap((i) =>
    BOATS.filter((j) => j !== i).map((j) => [i, j]),
  ).reduce((a, c) => (m[c[0] - 1][c[1] - 1] > m[a[0] - 1][a[1] - 1] ? c : a));
  const [sel, setSel] = useState(top);
  const [si, sj] = sel;
  return (
    <section className="oapc-card" data-testid="oapc-first-second">
      <h3>
        1着・2着の見込み
        <TermHintButton termKey="outerAlertFirstSecond" />
      </h3>
      <p className="oapc-lead">
        横が1着、縦が2着（2連単の表と同じ向き）。数字は%で、濃いほど見込みが高い。マスを押すと3着の見込み。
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
                  className={`oapc-c${si === i && sj === j ? " on" : ""}`}
                  style={{
                    "--a": `${Math.round(8 + (72 * m[i - 1][j - 1]) / max)}%`,
                  }}
                  aria-pressed={si === i && sj === j}
                  aria-label={`1着${i}号艇・2着${j}号艇 ${pct1(m[i - 1][j - 1])}`}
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
        </p>
        {thirdGiven(p, si, sj).map(({ boat, p: q }) => (
          <div key={boat} className="oapc-t">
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
          </div>
        ))}
      </div>
    </section>
  );
}

function AllTrifecta({ p }) {
  return (
    <details className="oapc-all">
      <summary>3連単の全120通りの見込み（高い順）</summary>
      <ol>
        {rankedTrifecta(p).map(({ combo, p: q }, n) => (
          <li key={combo.join("-")}>
            <span className="n">{n + 1}</span>
            {combo.join("-")}
            <b>{pct1(q)}</b>
          </li>
        ))}
      </ol>
      <p className="oapc-sum">120通りを足すと100%</p>
    </details>
  );
}

export default function OuterAlertPredictionCards({ raceId, players = [] }) {
  const state = useRaceRow(raceId);
  if (state.status === "loading") return null;
  if (state.status === "error")
    return <InlineFetchError message="AI予想の見込みを読み込めませんでした" />;
  // 行が無いレース（朝の関門で止めた日・表がまだ空）は何も出さない
  if (!state.row) return null;
  return (
    <div className="oapc" id="ai-prediction-finish">
      <FinishRows row={state.row} players={players} />
      <FirstSecond p={state.row.p_trifecta} />
      <section className="oapc-card">
        <AllTrifecta p={state.row.p_trifecta} />
        <p className="oapc-disc">
          AI
          の見込みで、舟券の買い目ではありません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。
        </p>
      </section>
    </div>
  );
}
