/**
 * 展開の材料カード（案A）。設計: docs/design/race-tenkai-materials/spec.md
 * 想定コースごとに、本人がそのコースで走った走の事実（N走中n走・決まり手の内訳）を出す。STは同じタブのST考察にある。展示タイム・STの数字の行は、数字の羅列になるのでオーナーの指摘（2026-12-21）で外した。
 * 判定の名前・順位・良し悪しの色は付けない。縦線は同じ条件のまくり（1コースは逃げ）の期待で、まくりの区間と比べる。
 */
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import InlineFetchError from "../InlineFetchError";
import { buildTenkaiRows } from "../../pure/tenkaiMaterials.js";
import { buildRaceRow, raceRowKey } from "../../pure/tenkaiRaceRow.js";
import raceCells from "../../data/tenkaiRaceCells.json";
import { todayCourseOf } from "../../pure/exhibitionCourse.js";
import { OFFICIAL_TECHNIQUE_ORDER, techniqueColor } from "../../utils/techniqueColors.js";
import { useTenkaiInputs } from "../../hooks/useTenkaiInputs.js";
import "./TenkaiMaterialsCard.css";

const LEGEND = OFFICIAL_TECHNIQUE_ORDER.slice(0, 4);
const GROUP_SCALE = 30;
// 率の目盛りは2〜6コースで1つ。既定 30%、超える行があれば10%刻みで広げる（見出しに書く）
const groupScale = (rows) =>
  Math.max(GROUP_SCALE, Math.ceil(Math.max(0, ...rows.map((r) => Math.max(r.pct ?? 0, r.expected?.pct ?? 0))) / 10) * 10);

// レース単位の1段の目盛りは表で1つ（N が下限以上のセルの最大の率を10%刻みで切り上げる。レースごとに変えると棒の長さが比べられない）
const RACE_SCALE =
  Math.ceil(Math.max(...Object.values(raceCells.cells).filter((c) => c[0] >= raceCells.minN).map((c) => (c[1] / c[0]) * 100)) / 10) * 10;
const classesOf = (players) => [1, 2, 3, 4, 5, 6].map((n) => players.find((p) => Number(p.number) === n)?.grade);

const clampPct = (v) => Math.min(100, Math.max(0, v));

// 縦線の値の字は縦線の真下に置く（端ではみ出さないよう中心を 22〜78% に収める）
function TickLabel({ row, scale, t }) {
  const at = clampPct((row.expected.pct / scale) * 100);
  return (
    <span className="tenkai-ticklabel" style={{ left: `${Math.min(78, Math.max(22, at))}%` }}>
      {t("wakuInfo.tenkai.expected", { technique: row.expected.technique, pct: Math.round(row.expected.pct) })}
    </span>
  );
}

function Segments({ row, scale }) {
  let left = 0;
  return row.wins.map(({ technique, count }) => {
    const width = (count / row.n) * 100 * (100 / scale);
    const style = { left: `${left}%`, width: `${width}%`, background: techniqueColor(technique) };
    left += width;
    return count > 0 ? <span key={technique} className="tenkai-seg" style={style} /> : null;
  });
}

// 1コースは逃げ1種なので棒に縦線を重ねる。2〜6コースは合計の棒と読み違えないよう、まくりだけの細い帯に縦線を限る
function Bar({ row, scale, t }) {
  const tick = row.expected && (
    <span className="tenkai-tick" style={{ left: `${clampPct((row.expected.pct / scale) * 100)}%` }} data-testid={`tenkai-tick-${row.boat}`} />
  );
  if (row.course === 1) {
    return (
      <>
        <div className="tenkai-track" role="img" aria-label={t("wakuInfo.tenkai.runs", { n: row.n, count: row.total })}>
          <Segments row={row} scale={scale} />
          {tick}
        </div>
        {row.expected && <div className="tenkai-tickrow"><TickLabel row={row} scale={scale} t={t} /></div>}
      </>
    );
  }
  const makuri = row.wins.find((w) => w.technique === "まくり");
  return (
    <>
      {/* 0走でも主の棒は空の溝で出す（消すと下の細い棒が主に見える） */}
      <div className="tenkai-track" role="img" aria-label={t("wakuInfo.tenkai.runs", { n: row.n, count: row.total })}>
        <Segments row={row} scale={scale} />
      </div>
      <div className="tenkai-mrow">
        <span className="tenkai-mlabel">{makuri.technique}</span>
        <div className="tenkai-mtrack">
          {makuri.count > 0 && (
            <span className="tenkai-seg" style={{ left: 0, width: `${(makuri.count / row.n) * 100 * (100 / scale)}%`, background: techniqueColor("まくり") }} />
          )}
          {tick}
        </div>
      </div>
      {row.expected && <div className="tenkai-tickrow tenkai-tickrow--m"><TickLabel row={row} scale={scale} t={t} /></div>}
    </>
  );
}

// 全体の率の縦線とその札（札は線の真下。端ではみ出さないよう中心を 22〜78% に収める）
function RaceBar({ rate, base, cls, ariaLabel, t }) {
  const at = clampPct((base / RACE_SCALE) * 100);
  return (
    <>
      <div className={cls} role="img" aria-label={ariaLabel}>
        <span className="tenkai-seg tenkai-seg--neutral" style={{ left: 0, width: `${clampPct((rate / RACE_SCALE) * 100)}%` }} />
        <span className="tenkai-tick" style={{ left: `${at}%` }} />
      </div>
      <div className="tenkai-tickrow">
        <span className="tenkai-ticklabel" style={{ left: `${Math.min(78, Math.max(22, at))}%` }}>
          {t("wakuInfo.tenkai.raceBase", { pct: Math.round(base) })}
        </span>
      </div>
    </>
  );
}

// 枠番ごとの級の組み合わせが同じだった過去のレースで、外の艇がまくり・まくり差しで1着になった回数（事実の k/n。縦線は同じ表の全体の率）
function RaceRow({ race, reordered, t }) {
  const [c2, c1, a] = race.key.split("|");
  const runs = (count) => t("wakuInfo.tenkai.raceRuns", { n: race.n.toLocaleString("en-US"), count: count.toLocaleString("en-US") });
  return (
    <li className="tenkai-row tenkai-race" data-testid="tenkai-race-row">
      <div className="tenkai-r1">
        <span className="tenkai-name">
          {t("wakuInfo.tenkai.raceCondition", { c1, c2, outside: t(`wakuInfo.tenkai.raceOutside${a}`) })}
        </span>
      </div>
      <p className="tenkai-sub tenkai-race-sub">{t("wakuInfo.tenkai.raceSub")}</p>
      <p className="tenkai-sub tenkai-race-sub">{t("wakuInfo.tenkai.raceMain")}</p>
      <p className="tenkai-value">
        <b>{runs(race.k2)}</b>
        <small>{t("wakuInfo.tenkai.pct", { pct: Math.round(race.rate2 * 100) })}</small>
      </p>
      <RaceBar rate={race.rate2 * 100} base={race.base2 * 100} cls="tenkai-track" ariaLabel={runs(race.k2)} t={t} />
      <div className="tenkai-mrow tenkai-inner">
        <span className="tenkai-mlabel">{t("wakuInfo.tenkai.raceInner", { n: race.n.toLocaleString("en-US"), count: race.k3.toLocaleString("en-US"), pct: Math.round(race.rate3 * 100) })}</span>
        <RaceBar rate={race.rate3 * 100} base={race.base3 * 100} cls="tenkai-mtrack" ariaLabel={runs(race.k3)} t={t} />
      </div>
      {reordered && <p className="tenkai-sub tenkai-race-sub">{t("wakuInfo.tenkai.raceAssumed")}</p>}
    </li>
  );
}

function Row({ row, scale, expectedStatus, t }) {
  const name = row.name?.replace(/\s+/g, "");
  const head = (
    <div className="tenkai-r1">
      <BoatBadge n={row.boat} size="sm" />
      <span className="tenkai-name" translate="no">{name}</span>
      <span className="tenkai-course">{t("wakuInfo.tenkai.course", { course: row.course })}</span>
    </div>
  );
  if (row.records === "loading") return <li className="tenkai-row">{head}<p className="tenkai-note">{t("wakuInfo.loading")}</p></li>;
  if (row.records === "failed") return <li className="tenkai-row">{head}<InlineFetchError message={t("wakuInfo.tenkai.fetchError")} /></li>;
  const total = row.wins.map((w) => w.count).reduce((a, b) => a + b, 0);
  return (
    <li className={`tenkai-row${row.reliable ? "" : " is-muted"}`} data-testid={`tenkai-row-${row.boat}`}>
      {head}
      {row.n === 0 ? (
        <p className="tenkai-note">{t("wakuInfo.tenkai.empty", { course: row.course })}</p>
      ) : (
        <>
          <p className="tenkai-value">
            <b>{t("wakuInfo.tenkai.runs", { n: row.n, count: total })}</b>
            <small>{t("wakuInfo.tenkai.pct", { pct: Math.round(row.pct) })}{row.reliable ? "" : t("wakuInfo.tenkai.under30")}</small>
          </p>
          <Bar row={row} scale={row.course === 1 ? 100 : scale} t={t} />
          <p className="tenkai-r2">
            <span className="tenkai-breakdown">
              {row.wins.filter((w) => w.count > 0).map((w) => (
                <span key={w.technique}>
                  <i className="tenkai-dot" style={{ background: techniqueColor(w.technique) }} />
                  {w.technique} {w.count}
                </span>
              ))}
            </span>
          </p>
          {expectedStatus === "failed" && <p className="tenkai-note">{t("wakuInfo.tenkai.expectedError")}</p>}
        </>
      )}
    </li>
  );
}

export default function TenkaiMaterialsCard({ raceId, players, scopedBefore }) {
  const { t } = useTranslation();
  const racers = players.filter((p) => p.racerId != null);
  const { exhibition, expected } = useTenkaiInputs(raceId, racers.map((p) => p.racerId));
  if (racers.length === 0) return null;
  const exRows = exhibition.status === "ready" ? exhibition.value : null;
  const rows = buildTenkaiRows({
    players: racers,
    scopedBefore,
    courseOf: (boat) => todayCourseOf(exRows, boat).course,
    exhibitionRows: exRows,
    expectedByRacer: expected.status === "ready" ? expected.value : null,
    techniqueOrder: OFFICIAL_TECHNIQUE_ORDER,
  });
  const fromExhibition = racers.some((p) => !todayCourseOf(exRows, p.number).assumed);
  // 欠場の艇がいるレースは段ごと出さない（表は6艇立ての回数で、艇の行は欠場を除くので、同じカードの中で食い違う）
  const anyAbsent = Array.isArray(exRows) && exRows.some((r) => r.is_absent === true);
  const race = anyAbsent ? null : buildRaceRow(classesOf(players), raceCells);
  // 6艇の級がそろい欠場も無いのに N<300 で数字が出ないときは、段ごと消さず理由を1行で出す
  const raceFew = !anyAbsent && !race && raceRowKey(classesOf(players)) != null;
  // 展示の進入が枠なりでないときも、この段は枠番どおりの級の組み合わせ（艇の行のコースとは別の見方）
  const entryReordered = exRows != null && racers.some((p) => todayCourseOf(exRows, p.number).course !== Number(p.number));
  const scale = groupScale(rows.filter((r) => r.course > 1 && r.records === "ready"));
  return (
    <section className="rwit-card tenkai-card" data-testid="tenkai-materials">
      <h3 className="rwit-card-title">
        {t("wakuInfo.tenkai.title")}
        <TermHintButton termKey="tenkaiMaterials" explanation={t("wakuInfo.tenkai.hint")} />
      </h3>
      <p className="tenkai-sub">
        {exhibition.status === "failed"
          ? t("wakuInfo.tenkai.exhibitionError")
          : t(fromExhibition ? "wakuInfo.tenkai.courseFromExhibition" : "wakuInfo.tenkai.courseAssumed")}
      </p>
      <p className="tenkai-legend">
        {LEGEND.map((name) => (
          <span key={name}><i className="tenkai-dot" style={{ background: techniqueColor(name) }} />{name}</span>
        ))}
        <span><i className="tenkai-tick-legend" />{t("wakuInfo.tenkai.tickLegend")}</span>
      </p>
      <ul className="tenkai-rows">
        {rows.map((row, i) => (
          <Fragment key={row.boat}>
            {row.course > 1 && (i === 0 || rows[i - 1].course === 1) && raceFew && (
              <>
                <li className="tenkai-group"><span>{t("wakuInfo.tenkai.raceGroup")}</span></li>
                <li className="tenkai-row tenkai-race" data-testid="tenkai-race-few"><p className="tenkai-note">{t("wakuInfo.tenkai.raceFew", { min: raceCells.minN })}</p></li>
              </>
            )}
            {row.course > 1 && (i === 0 || rows[i - 1].course === 1) && race && (
              <>
                <li className="tenkai-group"><span>{t("wakuInfo.tenkai.raceGroup")}<span className="tenkai-nowrap">{t("wakuInfo.tenkai.groupScale", { scale: RACE_SCALE })}</span></span></li>
                <RaceRow race={race} reordered={entryReordered} t={t} />
              </>
            )}
            {row.course > 1 && (i === 0 || rows[i - 1].course === 1) && (
              <li className="tenkai-group"><span>{t("wakuInfo.tenkai.groupAttack")}<span className="tenkai-nowrap">{t("wakuInfo.tenkai.groupScale", { scale })}</span></span></li>
            )}
            {row.course === 1 && i === 0 && <li className="tenkai-group">{t("wakuInfo.tenkai.groupNige")}</li>}
            <Row row={row} scale={scale} expectedStatus={expected.status} t={t} />
          </Fragment>
        ))}
      </ul>
      <p className="tenkai-foot">{t("wakuInfo.tenkai.foot")}</p>
      {race && <p className="tenkai-foot">{t("wakuInfo.tenkai.raceFoot", { from: race.from, asOf: race.asOf, min: raceCells.minN })}</p>}
    </section>
  );
}
