/**
 * RaceStConsiderationCard - ST考察（phase a FR-1）
 *
 * 設計: docs/design/analysis-visualization-upgrade/screens.md §3.1.2
 *       モック: https://claude.ai/artifact/N3e6TSHmoPXzLNX1SSSLZK （Version 8）
 *
 * 6艇 × 指標のグリッド。安定率・出遅率には**同じコース・同じ級別の平均との差**を
 * 併記する。生の値だけでは評価が逆転するため（実データの例: 守屋美穂 A1・5コース
 * 出遅率25.9% は平均より+12.1pt「悪い」、吉原快誓 B2・6コース 26.0% は
 * 平均より−10.6pt「良い」。生の値はほぼ同じなのに評価は正反対）。
 *
 * ## 抜出は率ではなく実回数
 *
 * 5・6コースは30走あたりの期待回数が0.2〜0.4回しかなく、率にすると
 * 「0.0%が並ぶ」か「1回の出来事が3.3%に見える」のどちらかになる。
 * 実回数を主表示にし、同コース・同級別の期待回数を添える（率は画面に出さない）。
 *
 * ## Fの扱い
 *
 * Fの走は母数に入れない（ST順1位の基準からも外す。符号反転はしない）。
 * 代わりに級別セルの中にFバッジを出す。艇番ヘッダは枠色で塗られており、
 * 金・赤のバッジを重ねるとコントラストが確保できないため。
 * F1は金、F2は赤で色を分ける（F2は合計90日のあっせん停止で意味が違う）。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BOAT_COLORS } from "../../utils/colors";
import { SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import { computeStConsideration } from "../../utils/stConsideration";
import {
  METRIC_DIRECTION,
  indexBaseline,
  getBaselineCell,
  diffFromBaseline,
  expectedBreakoutCount,
} from "../../utils/courseBaseline";
import TermHintButton from "./TermHintButton";
import FlyingBadge from "./FlyingBadge";
import RaceStConsiderationCardFolds from "./RaceStConsiderationCardFolds";
import "./RaceStConsiderationCard.css";

/** 差の段の語の鍵（読み上げの訳が安定率・出遅率は pt、抜出は回の単位を持つ）。[平均より上, 平均より下] */
const DIFF_WORDS = { stable: ["High", "Low"], late: ["High", "Low"], breakout: ["More", "Less"] };

/**
 * 差の段の文と読み上げ。ja も符号つきの数字だけ（+32.9・−0.6）。単位（pt・回）は説明の行に1回だけ書き、読み上げには付ける（オーナー決定 12/15 案B。320px でセルに単位を入れると1行に収まらず案D）。
 * 表示の桁（1桁）で 0 になる差には字・符号を付けない（読み上げも付けない）。差が無いときは null
 */
function diffView(t, diff, kind) {
  if (diff === null || diff === undefined) return null;
  const n = Math.abs(diff).toFixed(1);
  if (Number(n) === 0) return { text: n, label: undefined };
  const word = DIFF_WORDS[kind][diff > 0 ? 0 : 1];
  return { text: t(`stConsideration.diff${word}`, { n }), label: t(`stConsideration.diffAria${word}`, { n }) };
}

/** 差の段の1つ。読み上げは「平均より18.6pt低い」のように全部書く（見た目の「−18.6」だけだと何と比べた量か分からない） */
function DiffSpan({ view }) {
  return (
    <span className="rsc-diff"
      role={view.label ? "img" : undefined} aria-label={view.label}>
      {view.text}
    </span>
  );
}

/** 表示と同じ1桁に丸める。差は丸めた値どうしで出す（BOA-711: 「32.1 −0.7 平均32.9」と
 * 画面の数字の引き算と食い違った） */
const round1 = (v) =>
  v === null || v === undefined ? null : Number(Number(v).toFixed(1));

const isSmallSample = (stats) =>
  (stats?.n ?? 0) > 0 && (stats?.n ?? 0) < SMALL_SAMPLE_THRESHOLD;

/** 艇ごとに「想定コース × 級別」で指標とベースラインとの差を組み立てる */
function buildColumns(sorted, scopedByRacer, baselineIndex, entryCourseOf) {
  return sorted.map((p) => {
    const records = p.racerId ? scopedByRacer[p.racerId] : null;
    const course = entryCourseOf(p);
    // 級別は表示中のレースの出走表の値を使う。選手の記録の最後の1件（＝今日に最も近い走）
    // だと、過去のレースを開いたときに別の期の級別が出て、同じセルの F 数（出走表の値）と
    // 時点が食い違っていた（BOA-589。基本情報タブのデータ出走表とも違っていた）。
    // 平均と比べる基準（ベースライン）も同じ級別で引く
    const grade =
      p.grade ??
      (Array.isArray(records)
        ? (records[records.length - 1]?.grade ?? null)
        : null);
    const stats = Array.isArray(records)
      ? computeStConsideration(records, { course })
      : null;
    const cell = getBaselineCell(baselineIndex, course, grade);
    return { player: p, course, grade, stats, cell };
  });
}

/** 安定率の「同コース同級別の平均との差」（表示と同じ1桁どうしで引く）。出せなければ null */
function stableDiffOf({ stats, cell }) {
  const { diff } = diffFromBaseline(
    round1(stats?.stableRate ?? null),
    round1(cell?.stable_rate),
    METRIC_DIRECTION.stableRate,
  );
  return diff === null ? null : round1(diff);
}

function GridHead({ columns }) {
  return (
    <thead>
      <tr>
        <th className="rsc-label-th" scope="col"></th>
        {columns.map(({ player }) => {
          const color = BOAT_COLORS[player.number] || {};
          return (
            <th
              key={player.number}
              className="rsc-boat-th"
              scope="col"
              style={{ background: color.bg, color: color.text }}
            >
              {player.number}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

/** 級別（＋Fバッジ）。どのベースラインと比べているかを読めるようにする */
function GradeRow({ columns, flyingRowByBoat, currentMeetFlyingBoats, aside }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th className="rsc-label-th rsc-label-sub" scope="row">
        {t("stConsideration.gradeRow")}
        {/* Fバッジはこの行にしか出ない。6セルに「?」を並べると
            うるさいので行ラベル側に1つだけ置く */}
        <TermHintButton termKey="flyingCount" />
        {aside}
      </th>
      {columns.map(({ player, grade }) => (
        <td key={player.number} className="rsc-cell rsc-cell-meta">
          <span className="rsc-grade">{grade ?? "—"}</span>
          {/* 出所は race_entries.f_count。以前は stats.flyingCount
              （is_flying を窓×コースで数えた回数）を出しており、
              「今期のF」という説明と数字が食い違っていた（T5-3） */}
          <FlyingBadge
            count={flyingRowByBoat?.get(player.number)?.f_count}
            currentMeet={currentMeetFlyingBoats?.has(player.number)}
            lateCount={flyingRowByBoat?.get(player.number)?.l_count}
          />
        </td>
      ))}
    </tr>
  );
}

/** 走数（母数。Fの走は入っていない） */
function RunsRow({ columns }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th className="rsc-label-th rsc-label-sub" scope="row">
        {t("stConsideration.runsRow")}
      </th>
      {columns.map(({ player, stats }) => (
        <td key={player.number} className="rsc-cell rsc-cell-meta">
          <span
            className={`rsc-runs${
              (stats?.n ?? 0) > 0 && stats.n < SMALL_SAMPLE_THRESHOLD
                ? " is-small-sample"
                : ""
            }`}
          >
            {/* 走数が少ない艇（⚠）は金の札の対象にしない。「?」の「⚠の艇」が
                表のどこか分かるよう、走数に⚠を付ける
                （PR #1187 ファン評価3周目。コース別成績の走数と同じ印） */}
            {(stats?.n ?? 0) > 0 && stats.n < SMALL_SAMPLE_THRESHOLD && (
              <span title={t("wakuInfo.smallSampleTitle")}>⚠</span>
            )}
            {stats?.n ?? "—"}
          </span>
        </td>
      ))}
    </tr>
  );
}

function StableCell({ stats, cell }) {
  const { t } = useTranslation();
  const value = stats?.stableRate ?? null;
  const view = diffView(t, stableDiffOf({ stats, cell }), "stable");
  const small = isSmallSample(stats);
  return (
    <td className="rsc-cell">
      <span className={`rsc-value${small ? " is-small-sample" : ""}`}>
        {value === null ? "—" : value.toFixed(1)}
      </span>
      {view !== null && <DiffSpan view={view} />}
      {/* 選手側の値が「—」のとき（その条件での走が無い）は平均も
          出さない。「— 平均5.2」だけが並ぶと比較対象の無い数字が
          独り歩きする（レビュー指摘、2026-09-24） */}
      {value !== null &&
        cell?.stable_rate !== null &&
        cell?.stable_rate !== undefined && (
          <span className="rsc-baseline">
            {t("stConsideration.average", {
              value: Number(cell.stable_rate).toFixed(1),
            })}
          </span>
        )}
    </td>
  );
}

/** 安定率（高いほど良い） */
function StableRow({ columns }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th className="rsc-label-th" scope="row">
        <span>{t("stConsideration.stable")}</span>
        <TermHintButton termKey="stStable" />
        <span className="rsc-dir">{t("stConsideration.dirHigher")}</span>
      </th>
      {columns.map(({ player, stats, cell }) => (
        <StableCell
          key={player.number}
          stats={stats}
          cell={cell}
        />
      ))}
    </tr>
  );
}

function InnerBoatBreakoutCell() {
  const { t } = useTranslation();
  return (
    <td className="rsc-cell">
      <span className="rsc-value rsc-muted">—</span>
      <span className="rsc-note-small">{t("stConsideration.noInnerBoat")}</span>
    </td>
  );
}

/** 抜出の回数・期待回数・差 */
function breakoutMetrics(stats, cell) {
  const count = stats?.breakoutCount ?? null;
  const expected = expectedBreakoutCount(
    cell?.breakout_rate ?? null,
    stats?.n ?? 0,
  );
  // 平均（期待回数）との差。表示と同じ1桁の期待回数との差
  const breakoutDiff =
    count === null || expected === null ? null : count - round1(expected);
  return { count, expected, breakoutDiff };
}

function BreakoutCell({ course, stats, cell }) {
  const { t } = useTranslation();
  if (course === 1) return <InnerBoatBreakoutCell />;
  const { count, expected, breakoutDiff } = breakoutMetrics(stats, cell);
  const breakoutView = diffView(t, breakoutDiff, "breakout");
  return (
    <td className="rsc-cell">
      <span className="rsc-value">
        {count === null ? "—" : t("stConsideration.times", { n: count })}
      </span>
      {breakoutView !== null && <DiffSpan view={breakoutView} />}
      {expected !== null && (
        <span className="rsc-note-small">
          {t("stConsideration.expectedTimes", { n: expected.toFixed(1) })}
        </span>
      )}
    </td>
  );
}

/** 抜出（実回数。率は出さない） */
function BreakoutRow({ columns }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th className="rsc-label-th" scope="row">
        <span>{t("stConsideration.breakout")}</span>
        <TermHintButton termKey="stBreakout" />
        <span className="rsc-dir">{t("stConsideration.dirMore")}</span>
      </th>
      {columns.map(({ player, course, stats, cell }) => (
        <BreakoutCell
          key={player.number}
          course={course}
          stats={stats}
          cell={cell}
        />
      ))}
    </tr>
  );
}

function LateCell({ stats, cell }) {
  const { t } = useTranslation();
  const value = stats?.lateRate ?? null;
  const { diff } = diffFromBaseline(
    round1(value),
    round1(cell?.late_rate),
    METRIC_DIRECTION.lateRate,
  );
  const view = diffView(t, diff, "late");
  const small = isSmallSample(stats);
  return (
    <td className="rsc-cell">
      <span className={`rsc-value${small ? " is-small-sample" : ""}`}>
        {value === null ? "—" : value.toFixed(1)}
      </span>
      {view !== null && <DiffSpan view={view} />}
      {/* 選手側の値が「—」のとき（その条件での走が無い）は平均も
          出さない。「— 平均5.2」だけが並ぶと比較対象の無い数字が
          独り歩きする（レビュー指摘、2026-09-24） */}
      {value !== null &&
        cell?.late_rate !== null &&
        cell?.late_rate !== undefined && (
          <span className="rsc-baseline">
            {t("stConsideration.average", {
              value: Number(cell.late_rate).toFixed(1),
            })}
          </span>
        )}
    </td>
  );
}

/** 出遅率（低いほど良い） */
function LateRow({ columns }) {
  const { t } = useTranslation();
  return (
    <tr>
      <th className="rsc-label-th" scope="row">
        <span>{t("stConsideration.late")}</span>
        <TermHintButton termKey="stLate" />
        <span className="rsc-dir">{t("stConsideration.dirLower")}</span>
      </th>
      {columns.map(({ player, stats, cell }) => (
        <LateCell key={player.number} stats={stats} cell={cell} />
      ))}
    </tr>
  );
}

/** 094未適用（権限なし）・空ならセクションごと出さない（ピットレポートと同じ扱い）ため null */
function usableBaselineRows(baseline) {
  if (baseline && !Array.isArray(baseline) && baseline.state === "forbidden") {
    return null;
  }
  const rows = Array.isArray(baseline) ? baseline : null;
  return !rows || rows.length === 0 ? null : rows;
}

function RaceStConsiderationCard({
  players,
  scopedByRacer,
  baseline,
  entryCourseOf,
  flyingRowByBoat,
  currentMeetFlyingBoats,
  titleAside, // 見出しの横に置く物（F・L の読みの失敗の印）
  gradeAside, // 級別の行の見出しに添える物（F・L が読めていない時の字）
}) {
  const { t } = useTranslation();
  // 折りたたみ（ST分布・ST履歴）。どちらも1艇ずつしか描けないため、
  // カード上部のグリッド（6艇横並び）とは別に「どの艇を見るか」を持つ。
  // 開いた最初は ST履歴（6艇の ST の推移の図）を開く（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」）
  const [openSection, setOpenSection] = useState("history");
  const [detailBoat, setDetailBoat] = useState(null);

  const sorted = [...(players ?? [])].sort((a, b) => a.number - b.number);
  const baselineRows = usableBaselineRows(baseline);
  if (sorted.length === 0 || baselineRows === null) return null;

  const baselineIndex = indexBaseline(baselineRows);
  const windowStart = baselineRows[0]?.window_start ?? null;
  const windowEnd = baselineRows[0]?.window_end ?? null;
  // 比べる平均の集計期間は、見出しの「?」の頭の「集計期間」に出す
  const period =
    windowStart && windowEnd
      ? t("stConsideration.periodLine", { start: windowStart, end: windowEnd })
      : undefined;
  const columns = buildColumns(
    sorted,
    scopedByRacer,
    baselineIndex,
    entryCourseOf,
  );
  const loading = columns.every((c) => c.stats === null);

  // 金の札は付けない。前は安定率の「平均との差」の最良の1艇に付けていた（束12、オーナー承認 2026-12-02）が、金の艇の1着が
  // 艇番からの期待を上回る差の 95% 区間が前半・後半とも 0 を含むか負だった（M 規則2、オーナー 2026-12-09、
  // docs/design/gold-best-of-six/in-db-result.md）。生の値の最良も付けない（内側の艇にほぼ毎回付く、PR #1187）。差の緑・赤も付けない

  return (
    <div className="rsc-card">
      <div className="rsc-head">
        <h3 className="rsc-title">
          {t("stConsideration.title")}
          <TermHintButton termKey="stConsideration" period={period} />
        </h3>
        {titleAside}
      </div>
      <p className="rsc-sub">{t("stConsideration.subtitleDiff")}</p>

      {loading ? (
        <p className="rsc-loading">{t("wakuInfo.loading")}</p>
      ) : (
        <div className="rsc-grid-wrapper">
          <table className="rsc-grid">
            <GridHead columns={columns} />
            <tbody>
              <GradeRow
                columns={columns}
                flyingRowByBoat={flyingRowByBoat}
                currentMeetFlyingBoats={currentMeetFlyingBoats}
                aside={gradeAside}
              />
              <RunsRow columns={columns} />
              <StableRow columns={columns} />
              <BreakoutRow columns={columns} />
              <LateRow columns={columns} />
            </tbody>
          </table>
        </div>
      )}

      {/* 折りたたみ: ST分布 / ST履歴（T3-3、2026-09-24ユーザー判断で案1を採用）。
          どちらも1艇ずつしか描けないため、上のグリッド（6艇横並び）とは別に
          「どの艇を見るか」のチップを持つ。既定は1号艇 */}
      {!loading && (
        <RaceStConsiderationCardFolds
          columns={columns}
          scopedByRacer={scopedByRacer}
          openSection={openSection}
          setOpenSection={setOpenSection}
          detailBoat={detailBoat}
          setDetailBoat={setDetailBoat}
        />
      )}
    </div>
  );
}

export default RaceStConsiderationCard;
