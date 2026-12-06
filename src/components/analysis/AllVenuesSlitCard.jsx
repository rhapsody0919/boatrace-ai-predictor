/**
 * 全国・全場の表の「スリット隊形×コース」（候補④ 段3、承認の見本 zz-c4-cmp-5-slit-icon.jpg）。行は形を問わない＋龍神の7形（1段目）、
 * 列は1〜6コース。期間（直近90日・365日・全期間）・1号艇の級（全て・A1・A2・B級）・率（1着・2着以内・3着以内）で切り替える。
 * 色はその形でないレースと偶然の幅を超えた所だけ緑・赤の薄い地と、形を問わないとの差（pt）。30R 未満は灰、0R は「—」。
 * 行の見出しに隊形の絵（龍神ソナーの SlitShapeIcon と同じ描き方・見本の値）。表の形は src/pure/slitCourseBoard.js
 */
import { useCallback, useState } from "react";
import { getSlitCourseBoard } from "../../services/venueQueries3.js";
import { SLIT_BOARD_CLASSES, SLIT_BOARD_DAYS, SLIT_BOARD_METRICS, buildSlitCourseBoard } from "../../pure/slitCourseBoard.js";
import { PAST_RATE_SLIT_EXAMPLE } from "../../utils/analogyScenario.js";
import SlitShapeIcon from "../race/analogy/SlitShapeIcon";
import InlineFetchError from "../InlineFetchError";
import { Card } from "./AllVenuesBoardParts";
import { md, p1, useAllVenuesBoard } from "../../hooks/useAllVenuesBoard.js";

const FORM_KEY = "aiPredictionTab.analogy.scenario.forms";
const jstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const signed = (d) => `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`;

function Toggle({ label, options, value, onChange, name }) {
  return (
    <div className="avb-slit-toggle" role="group" aria-label={label}>
      <span className="avb-slit-toggle-label" aria-hidden="true">
        {label}
      </span>
      {options.map((o) => (
        <button key={String(o)} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {name(o)}
        </button>
      ))}
    </div>
  );
}

function SlitRow({ row, t, s }) {
  const all = row.form === "all";
  return (
    <tr className={all ? "avb-national" : undefined}>
      <th scope="row" className="avb-venue avb-slit-form">
        {!all && (
          <span className="avb-slit-icon">
            <SlitShapeIcon st={PAST_RATE_SLIT_EXAMPLE[1][row.form]} height={84} compact />
          </span>
        )}
        <b>{all ? s("anyForm") : t(`${FORM_KEY}.${row.form}.name`)}</b>
        <small>{row.races === 0 ? s("none") : s("races", { n: row.races.toLocaleString() })}</small>
      </th>
      {row.cells.map((c, i) => (
        <td key={i} className={[c.few && "avb-slit-few", c.mark && `avb-slit-${c.mark.dir}`].filter(Boolean).join(" ") || undefined}>
          {c.rate == null ? "—" : p1(c.rate)}
          {c.mark && <small className="avb-slit-diff">{signed(c.mark.diff)}</small>}
        </td>
      ))}
    </tr>
  );
}

/** 事実の一言と、更新中・止まっている・欠けの日数の行 */
function SlitBoardStatus({ board, metric, t, s }) {
  const h = board.headline;
  const notes = [board.updating && s("updating"), board.stale && s("stale", { date: md(board.windowTo) }), board.missingDays > 0 && s("missing", { n: board.missingDays })].filter(Boolean);
  return (
    <>
      {h && (
        <p className="avb-slit-headline">
          {s("headline", { form: t(`${FORM_KEY}.${h.form}.name`), course: h.course, metric: s(`metric.${metric}`), rate: p1(h.rate), base: p1(h.base), diff: s("pt", { d: signed(h.diff) }) })}
        </p>
      )}
      {notes.length > 0 && <p className="avb-caption">{notes.join("")}</p>}
    </>
  );
}

export default function AllVenuesSlitCard({ t }) {
  const [days, setDays] = useState(90);
  const [cls, setCls] = useState("all");
  const [metric, setMetric] = useState("first");
  const s = (k, o) => t(`analysisPage.allVenues.slit.${k}`, o);
  const load = useCallback(() => getSlitCourseBoard(cls, days), [cls, days]);
  const { board: raw, error, retry } = useAllVenuesBoard(load);
  const board = raw && buildSlitCourseBoard(raw, { metric, today: jstToday() });
  const cond = s("cond", { period: s(`period.${days ?? "all"}`), cls: s(`cls.${cls}`) });
  return (
    <Card id="avb-slit" title={s("title")} cond={cond} caption={s("caption")} note={s("note")} t={t}>
      <div className="avb-slit-controls">
        <Toggle label={s("periodLabel")} options={SLIT_BOARD_DAYS} value={days} onChange={setDays} name={(o) => s(`period.${o ?? "all"}`)} />
        <Toggle label={s("clsLabel")} options={SLIT_BOARD_CLASSES} value={cls} onChange={setCls} name={(o) => s(`cls.${o}`)} />
        <Toggle label={s("metricLabel")} options={SLIT_BOARD_METRICS} value={metric} onChange={setMetric} name={(o) => s(`metric.${o}`)} />
      </div>
      {error && <InlineFetchError message={t("analysis.dataLoadError")} onRetry={retry} />}
      {board?.empty && <p className="avb-caption">{s("empty")}</p>}
      {board && !board.empty && (
        <>
          <SlitBoardStatus board={board} metric={metric} t={t} s={s} />
          <p className="avb-caption">{s("window", { from: board.windowFrom, to: board.windowTo })}</p>
          <table className="avb-table avb-slit">
            <thead>
              <tr>
                <th scope="col" className="avb-venue">{s("formHead")}</th>
                {[1, 2, 3, 4, 5, 6].map((c) => (
                  <th scope="col" key={c}>
                    {c}
                    <small>{s("course")}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.rows.map((row) => (
                <SlitRow key={row.form} row={row} t={t} s={s} />
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}
