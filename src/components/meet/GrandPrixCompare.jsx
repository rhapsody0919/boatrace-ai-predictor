import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import { getRacerAllPeriodStats } from "../../services/racerQueries.js";
import { periodsBefore } from "../../pure/sixBoatCourseStats.js";
import { GP_COMPARE_METRICS, grandPrixCompare } from "../../pure/grandPrixCompare.js";
import "./GrandPrixCompare.css";

// グランプリの特集の「出場18人の比べ」（オーナー 2026-12-04）。値は src/pure/grandPrixCompare.js。
// 行か ?racer=<登番> で1人を太くする（X の投稿で「出場18人の中の◯◯」を撮るため）

// 取得は選手のページの公式の期別成績と同じ（選手ごとの全期、コース別の列を含む）。開幕の日より前に終わった期だけを使う
async function fetchPeriodRows(ids, asOf) {
  const lists = await Promise.all(
    ids.map((id) => getRacerAllPeriodStats(id).then((rows) => rows.map((r) => ({ ...r, racer_id: id })))),
  );
  return periodsBefore(lists.flat(), asOf);
}

function usePeriodRows(ids, asOf) {
  const [attempt, setAttempt] = useState(0);
  const key = `${ids}|${asOf}|${attempt}`;
  const [state, setState] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    fetchPeriodRows(ids.split(",").map(Number), asOf).then(
      (rows) => alive && setState({ key, rows }),
      (err) => {
        console.error("出場18人の期別成績の取得に失敗", err?.message ?? String(err));
        if (alive) setState({ key, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [ids, asOf, key]);
  const current = state.key === key ? state : {};
  return { ...current, retry: () => setAttempt((a) => a + 1) };
}

const fmt = (v, k) => {
  const s = v.toFixed(GP_COMPARE_METRICS[k].digits);
  return (k === "st" ? s.replace(/^0/, "") : s) + GP_COMPARE_METRICS[k].unit;
};
// 平均は丸める前の値の位置に点線を引くので、札は1桁多く出す（2桁の値と同じ所に見えて食い違わないように）
const fmtAvg = (v, k) => {
  const s = v.toFixed(GP_COMPARE_METRICS[k].digits + 1);
  return (k === "st" ? s.replace(/^0/, "") : s) + GP_COMPARE_METRICS[k].unit;
};
const ENDS = { st: ["早い", "遅い"], c1: ["低い", "高い"] };

function Row({ r, k, pos, avgPos, on, onSel }) {
  return (
    <li
      data-toban={r.toban}
      className={`gpc-row${on ? " gpc-row--on" : ""}${r.value == null || !r.firm ? " gpc-row--weak" : ""}`}
      onClick={(e) => !e.target.closest("a") && onSel(on ? null : r.toban)}
    >
      <span className="gpc-rank">{r.rank ? `${r.tie ? "同率" : ""}${r.rank}位` : ""}</span>
      <Link to={`/racer/${r.toban}`} translate="no" className="gpc-name">
        {r.name}
      </Link>
      <span className="gpc-track">
        <span className="gpc-avg" style={{ left: `${avgPos}%` }} />
        {r.value != null && <span className="gpc-dot" style={{ left: `${pos(r.value)}%` }} />}
      </span>
      <span className="gpc-val">
        {r.value != null ? <b>{fmt(r.value, k)}</b> : "—"}
        <span className="gpc-n">{r.value != null ? `${r.n}走${k === "c1" ? "中" : ""}` : r.n > 0 ? "10走未満" : "記録なし"}</span>
      </span>
    </li>
  );
}

/** @param {{racers: Array<{toban: number, name: string}>, asOf: string}} props asOf はこの日より前に終わった期を使う（開幕の日） */
export default function GrandPrixCompare({ racers, asOf }) {
  const [k, setK] = useState("st");
  const [params, setParams] = useSearchParams();
  const sel = Number(params.get("racer")) || null;
  const onSel = (toban) => setParams(toban ? { racer: String(toban) } : {}, { replace: true, preventScrollReset: true });
  const { rows, failed, retry } = usePeriodRows(racers.map((r) => r.toban).join(","), asOf);
  if (failed) return <InlineFetchError onRetry={retry} />;
  const cmp = rows ? grandPrixCompare(rows, racers, k) : null;
  const vals = cmp?.rows.filter((r) => r.value != null).map((r) => r.value) ?? [];
  const [lo, hi] = [Math.min(...vals), Math.max(...vals)];
  const pad = (hi - lo) * 0.08 || 1;
  // 早い（小さい）値・低い値を左に
  const pos = (v) => ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100;
  return (
    <div className="gp-card gpc">
      <div className="gpc-tabs" role="tablist" aria-label="比べる値">
        {Object.entries(GP_COMPARE_METRICS).map(([key, m]) => (
          <button key={key} type="button" role="tab" aria-selected={k === key} className="gpc-tab" onClick={() => setK(key)}>
            {m.label}
          </button>
        ))}
      </div>
      {!cmp ? (
        <p className="gpc-sub">読み込み中…</p>
      ) : cmp.count === 0 ? (
        <p className="gpc-sub">記録なし</p>
      ) : (
        <>
          <p className="gp-badges">
            <span>
              集計 {cmp.range.from}〜{cmp.range.to}（公式の期別成績 {cmp.periods[0]}〜{cmp.periods.at(-1)}の合算）
            </span>
            <span>┆ 点線＝出場18人の平均 {fmtAvg(cmp.avg, k)}</span>
          </p>
          <p className="gpc-sub">
            {k === "st"
              ? `全コースの平均ST。早い順に並べ、出場${cmp.count}人の中の順位を添えます。`
              : "進入1コースの1着率。高い順に並べます。1着率は走数が少なく、18人の順位は偶然で入れ替わりやすいため、順位は付けません。"}
          </p>
          <ol className="gpc-list">
            <li className="gpc-row gpc-ends" aria-hidden="true">
              <span />
              <span />
              <span className="gpc-track">
                <span>← {ENDS[k][0]}</span>
                <span>{ENDS[k][1]} →</span>
              </span>
              <span />
            </li>
            {cmp.rows.map((r) => (
              <Row key={r.toban} r={r} k={k} pos={pos} avgPos={pos(cmp.avg)} on={sel === r.toban} onSel={onSel} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
