import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import InlineFetchError from "../InlineFetchError";
import { getRacersFinalWinRows } from "../../services/racerQueries9.js";
import { grandPrixWinsOf, winsPeriodOf } from "../../pure/grandPrixWins.js";
import { VENUE_NAMES } from "../../config/venueRules.js";
import "./GrandPrixWins.css";

// グランプリの特集の「出場18人のこの1年の優勝」（オーナー 2026-12-04、X の機能紹介の題材）。
// 18人は獲得賞金の順のまま。優勝の無い選手も「なし」で行を出す。計算は src/pure/grandPrixWins.js

const slash = (d) => d.replaceAll("-", "/");
// 格の札の色（SG〜G3 は格の色、一般と不明は地の色）
const GRADE_CLASS = { SG: "sg", G1: "g1", G2: "g2", G3: "g3" };

function useWins(racers, today) {
  const [attempt, setAttempt] = useState(0);
  const { from, to } = winsPeriodOf(today);
  const ids = racers.map((r) => r.toban).join(",");
  const key = `${ids}|${from}|${to}|${attempt}`;
  const [state, setState] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    getRacersFinalWinRows(ids.split(",").map(Number), from, to).then(
      (rows) => alive && setState({ key, rows }),
      (err) => {
        console.error("出場選手の優勝の取得に失敗", err?.message ?? String(err));
        if (alive) setState({ key, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [ids, from, to, key]);
  const current = state.key === key ? state : {};
  return { ...current, from, to, retry: () => setAttempt((a) => a + 1) };
}

/** @param {{racers: Array<{toban: number, name: string}>, today: string}} props today は JST の YYYY-MM-DD */
export default function GrandPrixWins({ racers, today }) {
  const { rows, failed, from, to, retry } = useWins(racers, today);
  if (failed) return <InlineFetchError onRetry={retry} />;
  const list = rows ? grandPrixWinsOf({ racers, ...rows }) : null;
  const winners = list?.filter((r) => r.wins.length > 0).length ?? 0;
  return (
    <div className="gp-card gpw">
      <p className="gp-badges">
        <span>期間 {slash(from)}〜{slash(to)}（優勝戦の日）</span>
        <span>並びは獲得賞金の順</span>
      </p>
      {!list ? (
        <p className="gpw-sub">読み込み中…</p>
      ) : (
        <>
          <p className="gpw-count">
            この1年に優勝した人 <b>{winners}人</b>（18人のうち）
          </p>
          <ol className="gpw-list">
            {list.map((r, i) => (
              <li key={r.toban} data-toban={r.toban} className="gpw-racer">
                <div className="gpw-head">
                  <span className="gpw-rank">{i + 1}</span>
                  <Link to={`/racer/${r.toban}`} translate="no" className="gpw-name">
                    {r.name}
                  </Link>
                  <span className="gpw-num">{r.wins.length > 0 ? `優勝 ${r.wins.length}回` : "なし"}</span>
                </div>
                {r.wins.length > 0 && (
                  <ul className="gpw-wins">
                    {r.wins.map((w) => (
                      <li key={w.raceId} data-race-id={w.raceId}>
                        <span className="gpw-date">{slash(w.date)}</span>
                        <span className="gpw-venue">{VENUE_NAMES[String(w.venueCode).padStart(2, "0")] ?? "—"}</span>
                        <span className={`gpw-grade gpw-grade--${GRADE_CLASS[w.grade] ?? "plain"}`}>{w.grade ?? "—"}</span>
                        <span className="gpw-title">{w.title ?? "—"}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
