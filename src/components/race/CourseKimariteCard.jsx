// i18n-allow-file: 新しい節は ja だけ（i18n.resolvedLanguage === "ja" のときだけ描く）
/**
 * 6艇のコース別の決まり手を1枚で比べる表（枠別情報タブ、オーナー 2026-12-26 が見本を承認）。
 * 値はレースより前の本人の走（records）から作る。追加の取得は展示の進入と逃がしの全国の値（どちらも同じタブの他の節と共有）だけ。
 * 集計と色の決まりは src/pure/courseKimarite.js。
 */
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import { useNigashiBaseline } from "../../hooks/useNigashiBaseline";
import { buildCourseKimarite, KIMARITE_KEYS, KIMARITE_MIN_RUNS, KIMARITE_PERIODS } from "../../pure/courseKimarite.js";
import { allPeriodRange, termRowRange } from "../../pure/courseGridStats.js";
import { COURSE_TECHNIQUE_NATIONAL } from "../../data/courseTechniqueNational.js";
import { RACE_PAGE_FROM } from "../../utils/analogySimilarDisplay";
import { racerHistoryCutoff } from "../../utils/racerVenueBoatStats.js";
import { getDaysAgoJST } from "../../utils/dateUtils";
import "./CourseKimariteCard.css";

const PERIOD_LABEL = { current: "全期間", term: "今期", prevTerm: "前期" };
const BAND = {
  win: ["逃げ", "2〜6コースの1着率"],
  sashi: ["差され", "2〜6コースの差し"],
  makuri: ["まくられ", "2〜6コースのまくり"],
  makurizashi: ["まくり差され", "2〜6コースのまくり差し"],
};
const STATE_LABEL = { loading: "読み込み中", error: "取得できません", absent: "欠場" };

const slash = (date) => date.replaceAll("-", "/");
// ちょうど0件は「0%」（「0.0%」だと丸めで0に見える少数があるように読める）
const natText = (v) => (v === 0 || v >= 10 ? String(Math.round(v)) : v.toFixed(1)) + "%";

// 選んだ期間で実際に数える日の範囲。表示中のレースの前日まで
function rangeText(period, raceDate) {
  const now = new Date(`${raceDate}T12:00:00+09:00`);
  const range =
    period === "current"
      ? allPeriodRange({ recordFrom: RACE_PAGE_FROM, windowFrom: racerHistoryCutoff() })
      : termRowRange(period, { now, recordFrom: RACE_PAGE_FROM });
  if (!range || range.none) return "当サイトの記録の前の期間です";
  return `各選手 ${slash(range.from)}〜${slash(range.to ?? getDaysAgoJST(1, now))}`;
}

function Cell({ column, cellKey }) {
  const cell = column.cells?.[cellKey];
  if (!cell) return <span className="ckm-box is-muted"><span className="ckm-pct">—</span></span>;
  return (
    <span className={`ckm-box${cell.muted ? " is-muted" : ""}${cell.dir ? ` is-${cell.dir}` : ""}`}>
      <span className="ckm-pct">
        {cell.pct === null ? "—" : <>{cell.pct}<small>%</small></>}
      </span>
      <span className="ckm-sub">
        {cell.n === 0 ? "0走" : <>{cell.n}走中<br className="ckm-sp" />{cell.k}走</>}
      </span>
      {cell.base !== null && (
        <span className="ckm-sub ckm-base">全選手<br className="ckm-sp" />{natText(cell.base)}</span>
      )}
      {cell.dir && (
        <span className="ckm-diff">{cell.diff > 0 ? "+" : "−"}{Math.abs(cell.diff)}pt</span>
      )}
    </span>
  );
}

function HeadCell({ column }) {
  const { player, course, state, n } = column;
  const [family, ...given] = (player.name ?? "").trim().split(/\s+/);
  return (
    <th scope="col">
      <span className="ckm-course">{course === null ? "欠場" : `${course}コース`}</span>
      <BoatBadge n={player.number} />
      <span className="ckm-name" translate="no">
        {family}
        {given.length > 0 && <><br className="ckm-sp" />{given.join("")}</>}
      </span>
      <span className={`ckm-runs${state === "ok" && n < KIMARITE_MIN_RUNS ? " is-muted" : ""}${state === "error" ? " is-error" : ""}`}>
        {state === "ok" ? `${n}走` : state === "absent" ? "" : STATE_LABEL[state]}
      </span>
    </th>
  );
}

function NigashiRow({ column, baseline, span }) {
  if (!column) return null;
  const b = column.nigashi;
  return (
    <tr>
      <td colSpan={span} className="ckm-note">
        2コースの逃がし（1コースに逃げられた走）<br className="ckm-sp" />
        <b className={b?.n < KIMARITE_MIN_RUNS ? "is-muted" : ""}>
          {!b ? STATE_LABEL[column.state] : b.n === 0 ? "0走" : `${b.n}走中${b.count}走・${b.pct}%`}
        </b>
        {baseline?.pct != null && <span>全選手の2コース{baseline.pct}%（{slash(baseline.from)}〜{slash(baseline.to)}）</span>}
        {baseline === null && <span role="alert">全選手の値は取得できません</span>}
      </td>
    </tr>
  );
}

function Legend({ columns, national }) {
  const ok = columns.filter((c) => c.state === "ok");
  if (ok.length === 0) return null;
  // 取れていない艇があるうちは「色が無い」理由を言い切らない（走数が足りる艇が残っているかもしれない）
  const complete = columns.every((c) => c.state === "ok" || c.state === "absent");
  const dirs = new Set(ok.flatMap((c) => Object.values(c.cells).map((cell) => cell.dir)));
  dirs.delete(null);
  if (dirs.size === 0) {
    if (national && !complete) return null;
    let text = `全選手との差がはっきりする所は無く、色は付けていません（${KIMARITE_MIN_RUNS}走未満は判定しません。同じとは限りません）`;
    if (!national) text = "決まり手ごとの全選手の値は準備中のため、色は付けていません";
    else if (ok.every((c) => c.n < KIMARITE_MIN_RUNS)) text = "この期間は走数が少なく、色を付けた所はありません";
    return <p className="ckm-legend">{text}</p>;
  }
  // 1コースの列の「された」側に色があるときだけ、多いほど負けが多いことを添える
  const lossColored = ok.some((c) => c.course === 1 && ["sashi", "makuri", "makurizashi"].some((k) => c.cells[k].dir));
  return (
    <p className="ckm-legend">
      {dirs.has("high") && <span><i className="ckm-swatch is-high" />全選手より多い</span>}
      {dirs.has("low") && <span><i className="ckm-swatch is-low" />全選手より少ない</span>}
      <span>pt は全選手の同じコースとの差</span>
      <span><i className="ckm-swatch is-none" />色なし＝差がはっきりしないか、{KIMARITE_MIN_RUNS}走未満（同じとは限らない）</span>
      {lossColored && <span>「差され・まくられ・まくり差され」は、高いほど1コースの負けが多い</span>}
    </p>
  );
}

function hintText(national, baseline) {
  return [
    "2コースの逃がしは、2コースから走ったときに、1コースの艇に逃げで1着を取られた走の割合です。高いほど、1コースの艇が逃げ切った割合が高かったことを表します。",
    baseline?.to && `2コースの逃がしの全選手の値は${slash(baseline.from)}〜${slash(baseline.to)}の集計です。`,
    national &&
      `色は、全選手の同じコースの率との差が、走数から見て偶然のぶれだけでは説明しにくいマスだけに付けます（${KIMARITE_MIN_RUNS}走以上）。級や相手の差も含みます。外のコースは全選手の率が低いため、低い側の色は付きにくいです。全選手の率は全会場・全グレードの全レースの集計で、条件をそろえた値とは違い、選手の期間とも違います。過去のレースを開いたときは、全選手の値にそのレースより後の走も入ることがあります。`,
    "2コースの逃がしには色を付けていません（選手ごとの差が出にくい数字のため）。実際の進入コースは翌日に入るので、直近の走が入っていないことがあります。",
  ].filter(Boolean).join("");
}

function Table({ columns, baseline }) {
  // 1コースの列の右に区切りの線を引く。欠場の列は右端なので、先頭はいつも1コース
  const second = columns.find((c) => c.course === 2);
  return (
    <table className="ckm-table">
      <thead>
        <tr>{columns.map((c) => <HeadCell key={c.player.number} column={c} />)}</tr>
      </thead>
      <tbody>
        {KIMARITE_KEYS.map((key) => (
          <Fragment key={key}>
            <tr className="ckm-band">
              <th scope="rowgroup">
                {key === "makurizashi" ? <>まくり<br className="ckm-sp" />差され</> : BAND[key][0]}
              </th>
              <th colSpan={columns.length - 1} scope="colgroup">{BAND[key][1]}</th>
            </tr>
            <tr>{columns.map((c) => <td key={c.player.number}><Cell column={c} cellKey={key} /></td>)}</tr>
            {key === "win" && <NigashiRow column={second} baseline={baseline} span={columns.length} />}
          </Fragment>
        ))}
        <tr className="ckm-foot-row">
          {columns.map((c) => <td key={c.player.number}><BoatBadge n={c.player.number} /></td>)}
        </tr>
      </tbody>
    </table>
  );
}

function CourseKimarite({ raceDate, players, recordsByRacer, maintenanceRows }) {
  const [period, setPeriod] = useState(KIMARITE_PERIODS[0]);
  const baseline = useNigashiBaseline();
  const national = COURSE_TECHNIQUE_NATIONAL;
  const { columns, fromExhibition } = buildCourseKimarite({
    players,
    recordsByRacer,
    maintenanceRows,
    period,
    raceDate,
    national,
  });
  // 期間のボタンは全艇の走がそろってから出す。同じタブの選んだ選手の表の「今期」の行より先に出すと、
  // 名前で押す操作（読み込み直後のタップ）がこちらに落ちる（e2e の race-detail-course-1 が落ちた）
  const loading = columns.some((c) => c.state === "loading");
  return (
    <section className="rwit-card ckm" data-testid="course-kimarite">
      <h3 className="rwit-card-title">
        コース別の決まり手
        <TermHintButton termKey="courseKimarite" explanation={hintText(national, baseline)} />
      </h3>
      <p className="ckm-lead">
        各選手の過去の走の記録です（この6艇の対戦成績ではありません）。率は、そのコースを走った回数に対する割合です。
      </p>
      <div className="ckm-periods" role="group" aria-label="集計の期間">
        {!loading && KIMARITE_PERIODS.map((key) => (
          <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>
            {PERIOD_LABEL[key]}
          </button>
        ))}
        <span>{rangeText(period, raceDate)}</span>
      </div>
      {national && (
        <p className="ckm-lead ckm-nat">
          全選手の決まり手の率は{slash(national.from)}〜{slash(national.to)}の集計（ボタンでは変わりません）
        </p>
      )}
      <Legend columns={columns} national={national} />
      {columns.some((c) => c.state === "error") && (
        <InlineFetchError message="一部の選手の走の記録を取得できませんでした" />
      )}
      <Table columns={columns} baseline={baseline} />
      <p className="ckm-note-foot">
        {fromExhibition ? "展示の進入の順に並べています。" : "進入は枠なりと仮定（展示の進入が出たら入れ替わります）。"}
        {KIMARITE_MIN_RUNS}走未満は灰の字。1着率を除き、抜き・恵まれは含みません。上の6艇の表とは期間が違うため、走数は一致しません。
      </p>
    </section>
  );
}

export default function CourseKimariteCard({ raceId, ...props }) {
  const { i18n } = useTranslation();
  if (i18n.resolvedLanguage !== "ja" || !raceId) return null;
  return <CourseKimarite raceDate={raceId.slice(0, 10)} {...props} />;
}
