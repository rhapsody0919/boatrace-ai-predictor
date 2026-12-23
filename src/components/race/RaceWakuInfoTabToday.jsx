import { SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import { useTranslation } from "react-i18next";
import { Fragment } from "react";
import { TODAY_METRICS, compactCount } from "../../pure/courseGridStats.js";
import { slashDate } from "../../utils/formatters.js";
import TermHintButton from "./TermHintButton.jsx";
import { compareWakuNari } from "../../pure/wakuNariBaseline.js";
import RecentRunsBar from "./RecentRunsBar";

// 1艇ずつの表の先頭の「直近3期」の行（BOA-1295）。値は6艇の表の同じ艇の行（公式の期別成績）。
// 当社データの行と違い直近の走が無いので押せない。件数の線は6艇の表と同じ（warn・none は ⚠、none は率を出さない）
export function Recent3Row({ stats, boat, t }) {
  // 走数が全期間より多くなりうるのは、記録の始まりより前まで遡る公式の期別の値だから。
  // 期間（6艇の表の切り替えの横と同じ baseline.terms）と出どころを添え、食い違いと読ませない。
  // 終わりの日で今期を含まないことも読める（ファン評価 P2）
  const terms = stats.baseline?.terms ?? [];
  const span =
    terms.length > 0
      ? t("wakuInfo.rowRange.span", {
          from: rangeDate(terms[0].calc_from, true),
          to: rangeDate(terms.at(-1).calc_to, true),
        })
      : null;
  // 見出しのセルは「直近3期」の字だけに保ち、期間と出どころは直下の行に出す（見出しの字で行を照らす試験と読み上げを変えない）
  const label = (
    <th className="rwit-today-label-th" scope="row">
      <span className="rwit-today-label-static">
        {t("wakuInfo.gridRows.recent3")}
      </span>
    </th>
  );
  const source = (
    <tr className="rwit-today-recent3-source">
      <td colSpan={TODAY_METRICS.length + 2}>
        {span && <span className="rwit-today-label-range">{span}</span>}
        <span className="rwit-today-label-range">
          {t("wakuInfo.rowRange.official")}
        </span>
      </td>
    </tr>
  );
  if (stats.status !== "ready") {
    return (
      <Fragment>
        <tr className="rwit-today-row rwit-today-row-recent3">
          {label}
          <td colSpan={TODAY_METRICS.length + 1} className="rwit-today-metric-td">
            {stats.status === "loading" ? (
              <span className="rwit-loading">{t("wakuInfo.loading")}</span>
            ) : (
              <span className="rwit-today-empty">
                — {t("wakuInfo.sixBoat.fetchError")}
              </span>
            )}
          </td>
        </tr>
        {source}
      </Fragment>
    );
  }
  const row = stats.rows.find((r) => r.boat === boat);
  if (!row) return null;
  const small = row.reliability !== "ok";
  return (
    <Fragment>
      <tr className="rwit-today-row rwit-today-row-recent3">
        {label}
        {TODAY_METRICS.map((m) => {
          const value = row.reliability === "none" ? null : row[m];
          return (
            <td key={m} className="rwit-today-metric-td">
              {value == null ? (
                <span className="rwit-today-empty">—</span>
              ) : (
                <span
                  className={`rwit-today-value${small ? " is-small-sample" : ""}`}
                >
                  {value.toFixed(1)}
                </span>
              )}
            </td>
          );
        })}
        <td className={`rwit-today-n-td${small ? " is-small-sample" : ""}`}>
          {small && (
            <span
              className="rwit-grid-warn"
              title={t("wakuInfo.smallSampleTitle")}
            >
              ⚠
            </span>
          )}
          {row.entries}
        </td>
      </tr>
      {source}
    </Fragment>
  );
}

// 比べる相手の行: 全選手の同じコースの1着率・2連対率・3連対率と母数。本人の「全期間」の行と同じ当社データの窓
// （get_course_rate_baseline、マイグレーション 233。docs/design/waku-national-window/db-draft.md §8-1・§11）。
// 「全国」は本人の全国成績に読まれるので「全選手」と書き、背景を変えて本人の行と分ける（ファン評価 12/07 G1-1）。
// national: undefined＝取得中（出さない）、null＝取得の失敗、値＝RPC の返り値
function NationalRow({ national, course, t }) {
  const { i18n } = useTranslation();
  // 取得中（undefined）も行を出して高さを取る（値は「—」）。終わってから差し込むと下の押せる札がずれる（visual-designer 12/12）。
  // 「?」は札の span の中に置く（外だと札が3行に折れ、この行だけ高くなる）
  const label = (
    <th className="rwit-today-label-th" scope="row">
      <span className="rwit-today-national-label">
        {t("wakuInfo.nationalRowAll", { course })}
        {national?.from && (
          <TermHintButton
            termKey="wakuNationalRow"
            period={t("wakuInfo.nationalRowPeriod", { from: slashDate(national.from), to: slashDate(national.to) })}
          />
        )}
      </span>
    </th>
  );
  if (national === null) {
    return (
      <tr className="rwit-today-national">
        {label}
        <td colSpan={TODAY_METRICS.length + 1} className="rwit-today-metric-td">
          <span className="rwit-today-empty">— {t("wakuInfo.nationalRowError")}</span>
        </td>
      </tr>
    );
  }
  const row = national?.national?.[String(course)];
  return (
    <tr className="rwit-today-national">
      {label}
      {TODAY_METRICS.map((m) => (
        <td key={m} className="rwit-today-metric-td">
          {typeof row?.[m] === "number" ? (
            <span className="rwit-today-national-value">{row[m].toFixed(1)}</span>
          ) : (
            <span className="rwit-today-empty">—</span>
          )}
        </td>
      ))}
      <td className="rwit-today-n-td rwit-today-national-value">{compactCount(row?.entries ?? 0, i18n.language)}</td>
    </tr>
  );
}

function TodayHead({ t }) {
  return (
    <thead>
      <tr>
        <th className="rwit-today-label-th" scope="col">
          {t("wakuInfo.periodHeader")}
        </th>
        {TODAY_METRICS.map((m) => (
          <th key={m} className="rwit-today-metric-th" scope="col">
            {t(`wakuInfo.metrics.${m}`)}
          </th>
        ))}
        <th className="rwit-today-n-th" scope="col">
          {t("wakuInfo.nHeader")}
        </th>
      </tr>
    </thead>
  );
}

// 期の範囲の日付。期どおりなら月日だけ（半年の期の中で年は取り違えない）。
// 記録の始まりで切れたときは年をまたぐ範囲なので、2桁の年を付ける（ファン評価 P3、number-wording.md「終了年を省略しない」）
const rangeDate = (iso, withYear) => {
  const [y, m, d] = iso.split("-").map(Number);
  return withYear ? `${y % 100}/${m}/${d}` : `${m}/${d}`;
};

// 今期・前の期の行の見出しの下に添える、集計した期間（termRowRange の戻り値）。
// 記録の始まりで切れたら、切れた理由を次の行に言い切る（「記録」の2字では伝わらない、ファン評価 P2）
function RowRange({ range, t }) {
  if (!range) return null;
  if (range.none) {
    return (
      <span className="rwit-today-label-range">
        {t("wakuInfo.rowRange.none")}
      </span>
    );
  }
  // 全期間は期をまたぐので、切れていなくても年を付ける（withYear）
  const withYear = range.clipped || range.withYear === true;
  const span = t("wakuInfo.rowRange.span", {
    from: rangeDate(range.from, withYear),
    to: range.to ? rangeDate(range.to, withYear) : "",
  });
  return (
    <>
      <span className="rwit-today-label-range">{span}</span>
      {range.clipped && (
        <span className="rwit-today-label-range">
          {t("wakuInfo.rowRange.recorded")}
        </span>
      )}
    </>
  );
}

function TodayRow({ row, shownCell, toggleCell, todayCourse, t }) {
  const isSmallSample = row.n > 0 && row.n < SMALL_SAMPLE_THRESHOLD;
  const open = shownCell?.from === "today" && shownCell?.rowKey === row.key;
  return (
    <tr className={`rwit-today-row${open ? " is-open" : ""}`}>
      <th className="rwit-today-label-th" scope="row">
        {row.n === 0 ? (
          <span
            className={`rwit-today-label-static${row.range ? " has-range" : ""}`}
          >
            <span className="rwit-today-label-name">
              {t(`wakuInfo.gridRows.${row.key}`)}
            </span>
            <RowRange range={row.range} t={t} />
          </span>
        ) : (
          <button
            type="button"
            className="rwit-today-label-button"
            onClick={() => toggleCell(row.key, todayCourse, "today")}
            aria-expanded={open}
          >
            <span className="rwit-today-label-name">
              {t(`wakuInfo.gridRows.${row.key}`)}
            </span>
            <RowRange range={row.range} t={t} />
          </button>
        )}
      </th>
      {TODAY_METRICS.map((m) => (
        <td key={m} className="rwit-today-metric-td">
          {row.metrics[m] === null ? (
            <span className="rwit-today-empty">—</span>
          ) : (
            <span
              className={`rwit-today-value${isSmallSample ? " is-small-sample" : ""}`}
            >
              {row.metrics[m].toFixed(1)}
            </span>
          )}
        </td>
      ))}
      {/* 参考値マークは走数のセルに1つだけ出す。行の3指標は同じ母数を
          共有するので、セルごとに⚠を繰り返すと記号だけが目立つ */}
      <td
        className={`rwit-today-n-td${isSmallSample ? " is-small-sample" : ""}`}
      >
        {isSmallSample && (
          <span
            className="rwit-grid-warn"
            title={t("wakuInfo.smallSampleTitle")}
          >
            ⚠
          </span>
        )}
        {row.n}
      </td>
    </tr>
  );
}

// 今日の想定コースの表。当社データが無いときは todayRows が空で、「直近3期」の行だけが残る
export function TodayTable({
  t,
  sixBoatStats,
  boat,
  todayRows,
  shownCell,
  toggleCell,
  todayCourse,
  national,
}) {
  return (
    <table className="rwit-today-table">
      <TodayHead t={t} />
      <tbody>
        <Recent3Row stats={sixBoatStats} boat={boat} t={t} />
        {todayRows.map((row) => (
          <Fragment key={row.key}>
            <TodayRow
              row={row}
              shownCell={shownCell}
              toggleCell={toggleCell}
              todayCourse={todayCourse}
              t={t}
            />
            {/* 同じ期間（全期間）の本人の行の直下に、比べる相手の行。行のクラスは本人の行（.rwit-today-row）と分ける */}
            {row.key === "current" && (
              <NationalRow national={national} course={todayCourse ?? boat} t={t} />
            )}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

// 押した行の直近走の帯（既定ビュー・全コース表で共通）
export function ExpandedRuns({ t, recentHeading, recentRuns, openCell }) {
  return (
    <div className="rwit-expanded">
      <p className="rwit-expanded-note">{recentHeading}</p>
      {recentRuns.length === 0 ? (
        <p className="rwit-expanded-empty">{t("wakuInfo.noRecentFinishes")}</p>
      ) : (
        <RecentRunsBar
          // 押した行・コースが変わったら作り直す。作り直さないと、
          // 件数と最新の走が同じ期間に切り替えたとき、右端（最新）へ
          // 送り直されない（BOA-601 ファン評価2周目）
          key={openCell ? `${openCell.rowKey}-${openCell.course}` : "none"}
          runs={recentRuns}
        />
      )}
    </div>
  );
}

// 当社データが取得中・失敗・0走のときの一言
export function TodayEmptyMessage({ t, scopedRecords }) {
  if (scopedRecords === undefined) {
    return <p className="rwit-loading">{t("wakuInfo.loading")}</p>;
  }
  if (scopedRecords === null) {
    return <p className="rwit-empty">{t("wakuInfo.fetchError")}</p>;
  }
  return <p className="rwit-empty">{t("wakuInfo.noData")}</p>;
}

// 既定ビューは「今日その選手が入る想定コース」1本に絞る（2026-09-24再設計）。
// 6コース×1指標の表はモバイル390pxで横スクロールが要るうえ、読み手が
// 本当に見たいのは今日のコースだった。列を1本にすると横幅が余るので
// 1着率・2連対率・3連対率を同時に出せる＝最も見られる部分の情報は増える
// 枠なり進入率の比べる相手（全選手の枠ごとの率を、この選手の枠の出方で重みを付けた値。db-draft.md §8-3）。
// 色は付けず、偶然の幅を超えたときだけ「多い・少ない」を文で足す。30走未満は判定しない（値だけ出す）
function WakuNariBase({ t, scopedRecords, wakuNariAll }) {
  if (wakuNariAll === undefined) return null;
  if (wakuNariAll === null) {
    return <span className="rwit-waku-nari-base"> — {t("wakuInfo.wakuNariBaseError")}</span>;
  }
  const cmp = compareWakuNari(scopedRecords, wakuNariAll.byBoat);
  if (!cmp) return null;
  return (
    <span className="rwit-waku-nari-base">
      {t("wakuInfo.wakuNariBase", { base: cmp.baseline.toFixed(0) })}
      {(cmp.dir === "high" || cmp.dir === "low") && (
        <strong>{t(cmp.dir === "high" ? "wakuInfo.wakuNariBaseHigh" : "wakuInfo.wakuNariBaseLow")}</strong>
      )}
      {wakuNariAll.from && (
        <TermHintButton
          termKey="wakuNariBaseline"
          period={t("wakuInfo.nationalRowPeriod", { from: slashDate(wakuNariAll.from), to: slashDate(wakuNariAll.to) })}
        />
      )}
    </span>
  );
}

export function TodayLines({ t, todayCourse, courseFromExhibition, wakuNari, scopedRecords, wakuNariAll }) {
  return (
    <>
      <p className="rwit-today-line">
        <strong className="rwit-today-course">
          {t("wakuInfo.todayCourseHeading", { course: todayCourse })}
        </strong>
        <span className="rwit-today-assumption">
          {t(
            courseFromExhibition
              ? "wakuInfo.todayCourseFromExhibition"
              : "wakuInfo.wakuNariAssumption",
          )}
        </span>
      </p>
      {wakuNari.rate !== null && (
        <p className="rwit-waku-nari">
          {t("wakuInfo.wakuNariRate", {
            rate: wakuNari.rate.toFixed(0),
            n: wakuNari.n,
          })}
          <WakuNariBase t={t} scopedRecords={scopedRecords} wakuNariAll={wakuNariAll} />
        </p>
      )}
    </>
  );
}
