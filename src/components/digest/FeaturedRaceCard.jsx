/**
 * FeaturedRaceCard - 「今日の注目レース」（BOA-402、screens.md C-5 / spec FR-6）
 *
 * 競合（ボートレース日和）のページは表が並ぶだけで優先順位が無い。
 * 1日1レースだけを根拠つきで先頭に出すことが、このページの中核の差別化
 * （handoff-memo §5「文脈・解釈の付加」）。
 *
 * 選定は早朝バッチ側（generate-morning-digest.js）で決定的に行い、
 * 理由の文も `detail.reason` に保存済み。ここでは表示しかしない。
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../../hooks/useLocalizedPath";
import RacerLink from "../race/assist/RacerLink";
import InCautionBadge from "../race/InCautionBadge";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import {
  useTodayCaution,
  useTodayCautionVisible,
} from "../../hooks/useTodayCaution";
import "./FeaturedRaceCard.css";

/** 何を分母に何を数えた割合か、文で書く（RateWithBaseline と同じ方針） */
const SECTION_LABEL = {
  nige: (course) => `${course}コースに入ったときに逃げ切った割合`,
  makuri: (course) => `${course}コースに入ったときにまくりで1着になった割合`,
  // 新規の注目レースには入らない（2026-11-04）。過去日の保存済み行（detail.from=nigashi）の表示用に残す
  nigashi: (course) => `${course}コースに入ったときに1号艇に逃げ切られた割合`,
};

/** venue_course_technique_baseline.race_grade の表示名 */
const BASELINE_GRADE_LABEL = {
  ALL: "全グレード",
  ippan: "一般戦",
  SG: "SG",
  G1: "G1",
  G2: "G2",
  G3: "G3",
};

/** 注意度の欄（BOA-822 task 35、フラグの側）。欄が画面に入ったら caution_visible */
function FeaturedCautionStat({ row, storm }) {
  const visibleRef = useTodayCautionVisible(row);
  return (
    <div ref={visibleRef} className="featured-race__stat featured-race__stat--caution">
      <span className="featured-race__stat-label">イン崩れ注意度</span>
      <span className="featured-race__stat-value featured-race__stat-value--plain">
        {row.in_caution_pct}
        <span className="featured-race__stat-unit">%</span>
      </span>
      {storm ? (
        <span className="featured-race__stat-badge">
          <InCautionBadge level={row.in_caution_level} /> 同じくらいの勝率差の全国の過去{row.in_caution_n.toLocaleString("ja-JP")}件で、1号艇が1着を逃した割合{row.in_caution_base_pct != null && `（全レースでは${row.in_caution_base_pct}%）`}
        </span>
      ) : (
        <span className="featured-race__stat-sub">
          <InCautionBadge level={row.in_caution_level} />{" "}
          1号艇と、他の艇で一番高い全国勝率の差が同じくらいの全国の過去レース
          {row.in_caution_n.toLocaleString("ja-JP")}件で、1号艇が1着を逃した割合
        </span>
      )}
    </div>
  );
}

/**
 * 理由の文は朝の生成で保存した文。注意度の画面で、旧のイン崩れ指数で書いた文（公開の日の朝の行、
 * 注意度が全部欠けて旧の指数で選んだ日）を出すと、隣の注意度の値と食い違うので出さない（BOA-822 公開のファン評価 P1）
 */
function showFeaturedReason(row, caution) {
  const reason = row.detail?.reason;
  if (!reason) return false;
  return !(caution.enabled && reason.includes("イン崩れ指数"));
}

/** 当日の値の欄。フラグの側は注意度（無い行は出さない）、外は旧のイン崩れ指数 */
function FeaturedSignalStat({ row, caution, storm }) {
  if (caution.enabled) return <FeaturedCautionStat row={row} storm={storm} />;
  if (!caution.showLegacy || row.volatility_percentile === null) return null;
  return (
    <div className="featured-race__stat">
      <span className="featured-race__stat-label">イン崩れ指数</span>
      <span className="featured-race__stat-value featured-race__stat-value--plain">
        {Math.round(Number(row.volatility_percentile))}
        <span className="featured-race__stat-unit">%</span>
      </span>
      <span className="featured-race__stat-sub">
        {Number(row.volatility_percentile) >= 50
          ? "高い（荒れやすい）"
          : "低い（堅い）"}
      </span>
    </div>
  );
}

function FeaturedRacer({ row }) {
  return (
    <div className="featured-race__racer">
      <span className="featured-race__racer-id" translate="no">
        {row.racer_id}
      </span>
      <span className="featured-race__racer-name" translate="no">
        <RacerLink racerId={row.racer_id}>{row.racer_name}</RacerLink>
      </span>
      <RacerGradeBadge grade={row.grade} />
      {row.boat_number && <span className="featured-race__boat">枠{row.boat_number}</span>}
    </div>
  );
}

function FeaturedRacerStat({ row, venueName, gradeLabel }) {
  const metricLabel = (SECTION_LABEL[row.detail?.from] ?? (() => "指標"))(row.course);
  const venueAvg = row.metric_venue_baseline === null ? null : Number(row.metric_venue_baseline).toFixed(1);
  const grade = gradeLabel ? `（${gradeLabel}）` : "";
  return (
    <div className="featured-race__stat">
      {/* 出すのは集計した事実だけ。「この会場での見込み」は計算で作った推定値
          なので載せない（2026-09-24、RateWithBaseline と同じ改訂）。
          対象範囲（全国／この会場）は必ずラベルに書く */}
      <span className="featured-race__stat-label featured-race__stat-label--long">{metricLabel}</span>
      <span className="featured-race__stat-label featured-race__stat-label--short" translate="no">
        {row.racer_name}の全国の{row.course}コース{row.detail?.from === "makuri" ? "まくり" : "逃げ"}1着率
      </span>
      <span className="featured-race__stat-value">
        {Number(row.metric_value).toFixed(1)}
        <span className="featured-race__stat-unit">%</span>
      </span>
      <span className="featured-race__stat-short">
        全国{row.sample_size}走
        {venueAvg !== null && <span className="featured-race__nowrap">／{venueName}{grade}平均 {venueAvg}%</span>}
      </span>
      <span className="featured-race__stat-sub">
        全国{row.sample_size}走ぶん
        {venueAvg !== null && `／${venueName}の平均${grade} ${venueAvg}%`}
      </span>
    </div>
  );
}

function FeaturedRaceCard({ row, resultLine = null }) {
  const { t } = useTranslation();
  const localize = useLocalizedPath();
  const venueName = t(`venues.${row.venue_code}`);
  // 過去に書き込んだ行には detail.baselineGrade が無い。その場合はグレードを書かない
  const gradeLabel = BASELINE_GRADE_LABEL[row.detail?.baselineGrade] ?? null;
  const caution = useTodayCaution(row);
  // 注意度で選んだ行（pickStormRace、row.storm）は短い事実の見た目。朝の保存の行は従来のまま
  const storm = row.storm === true && caution.enabled;
  const hasRacer = row.racer_name != null;

  return (
    <section className={`featured-race${storm ? " featured-race--storm" : ""}`} aria-labelledby="featured-race-title">
      <div className="featured-race__bar" />
      <div className="featured-race__body">
        <h2 id="featured-race-title" className="featured-race__eyebrow">
          今日の注目レース
        </h2>
        {storm && (
          <p className="featured-race__why">
            1号艇が崩れやすいレースの上位から（結果は
            {hasRacer ? <span translate="no">{row.racer_name}</span> : "1号艇"}の着順）
          </p>
        )}

        <div className="featured-race__head">
          <span className="featured-race__race" translate="no">
            {venueName} {row.race_number}R
          </span>
          {row.start_time && (
            <span className="featured-race__deadline">
              締切 {String(row.start_time).slice(0, 5)}
            </span>
          )}
        </div>

        {hasRacer && <FeaturedRacer row={row} />}

        <div className="featured-race__stats">
          {hasRacer && <FeaturedRacerStat row={row} venueName={venueName} gradeLabel={gradeLabel} />}
          <FeaturedSignalStat row={row} caution={caution} storm={storm} />
        </div>
        {storm && <p className="featured-race__disclaimer">過去の実績の割合で、今日の結果を保証するものではありません。</p>}

        {showFeaturedReason(row, caution) && (
          <p className="featured-race__reason">{row.detail.reason}</p>
        )}

        <div className="featured-race__result">{resultLine}</div>

        <Link
          to={localize(`/race/${row.race_id}`)}
          className="featured-race__cta"
          onClick={caution.onClick}
        >
          このレースの詳細を見る
        </Link>
      </div>
    </section>
  );
}

export default FeaturedRaceCard;
