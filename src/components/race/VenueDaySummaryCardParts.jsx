import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getVenueGradeBoatStats } from "../../services/venueQueries3.js";
import { venueUsualRates } from "../../pure/venueUsualRates.js";
import { translateTechnique } from "./raceIndicators";
import { formatDateLocalized } from "../../utils/formatters";
import CollapsibleSection from "../venue/CollapsibleSection";
import InlineFetchError from "../InlineFetchError";
import TermHintButton from "./TermHintButton";
import { slashDate } from "../../utils/formatters";
import { VENUE_GRADE_STATS_SINCE } from "../../constants/venueGradeStats.js";
import { buildDayTrend, sortTechniqueCounts } from "./venueDayTrend";
import "./VenueDaySummaryCard.css";

const COURSES = [1, 2, 3, 4, 5, 6];

// 母数が30レース未満のこの日の値は灰の字にする（偶然でぶれやすい。number-wording.md 8行目）
const DAY_SMALL_N = 30;

function StatItem({ value, label, n, usual = null }) {
  const { t } = useTranslation();
  const small = n > 0 && n < DAY_SMALL_N;
  return (
    <div className="vds-stat-item">
      {/* 見出し → 値 → 母数 →（間）→ ふだん → 母数。2つの組を同じ形に並べる（visual-designer P2） */}
      <span className="vds-stat-label">{label}</span>
      <span className={`vds-stat-value${small ? " vds-stat-value--small-n" : ""}`}>{value}</span>
      {/* この日の値の母数。狭い箱なので値の下の行に「Nレース中」（number-wording.md 9行目） */}
      {n > 0 && (
        <span className="vds-stat-day-n" data-testid="vds-day-n">
          {t("venueDaySummary.usualCount", { n: n.toLocaleString() })}
        </span>
      )}
      {/* 比べる相手（この会場のふだん）と母数。差は書かず値を並べる（plan.md §14、M2 結果） */}
      {usual && (
        <span className="vds-stat-usual" data-testid="vds-usual">
          <span className="vds-stat-usual-part">{usual.value}</span>{" "}
          <span className="vds-stat-usual-part vds-stat-usual-n">{usual.count}</span>
        </span>
      )}
    </div>
  );
}

const yen = (v) => `¥${Math.round(v).toLocaleString()}`;

// この会場のふだんの値の1行（取れていない・0レースなら出さない）
function usualText(t, usual, value, n, format) {
  if (!usual || value === null) return null;
  return {
    value: t("venueDaySummary.usualValue", { value: format(value) }),
    count: t("venueDaySummary.usualCount", { n: n.toLocaleString() }),
  };
}

function formatRate(rate) {
  return rate !== null ? `${rate.toFixed(0)}%` : "—";
}

function StatGrid({ summary, usual }) {
  const { t } = useTranslation();
  const pct = (v) => `${v.toFixed(0)}%`;
  return (
    <div className="vds-stat-grid">
      <StatItem
        value={
          summary.avgPayout !== null
            ? `¥${Math.round(summary.avgPayout).toLocaleString()}`
            : "—"
        }
        label={t("venueDaySummary.avgPayoutLabel")}
        n={summary.payoutCount}
        usual={usualText(t, usual, usual?.avgPayout ?? null, usual?.payoutCount ?? 0, yen)}
      />
      <StatItem
        value={formatRate(summary.manshuRate)}
        label={t("venueDaySummary.manshuRateLabel")}
        n={summary.payoutCount}
        usual={usualText(t, usual, usual?.manshuRate ?? null, usual?.payoutCount ?? 0, pct)}
      />
      {/* 実装は艇番基準（rank1===1かつ逃げ）なので「イン逃げ率」ではなく
        「1号艇の逃げ率」と書く。FR-6の「1コース逃げ率」とは定義が違う */}
      <StatItem
        value={formatRate(summary.nigeRate)}
        label={t("venueDaySummary.nigeRateLabel")}
        n={summary.raceCount}
        usual={usualText(t, usual, usual?.nigeRate ?? null, usual?.raceCount ?? 0, pct)}
      />
    </div>
  );
}

// 会場ページの VenueDayWaterCard も数字を押したときの内訳に使う
export function TechniqueBreakdown({ summary }) {
  const { t } = useTranslation();
  return (
    <div className="vds-breakdown">
      <div className="vds-subheading">
        {t("venueDaySummary.techniqueBreakdownLabel")}
      </div>
      <div className="vds-badge-row">
        {/* 1行要約と同じ並びにする（素の sort だと同数のときの
          順序が挿入順に依存し、上の文と食い違って見える） */}
        {sortTechniqueCounts(summary.techniqueCounts).map(
          ({ technique, count }) => (
            <span className="vds-badge" key={technique}>
              {translateTechnique(t, technique)} {count}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

export function CourseWinBreakdown({ summary }) {
  const { t } = useTranslation();
  return (
    <div className="vds-breakdown">
      <div className="vds-subheading">
        {t("venueDaySummary.entryCourseWinLabel")}
      </div>
      <div className="vds-badge-row">
        {COURSES.map((course) => (
          <span className="vds-badge" key={course}>
            {t("venueDaySummary.courseN", { n: course })}{" "}
            {summary.entryCourseWinCounts?.[course] ?? 0}
          </span>
        ))}
      </div>
    </div>
  );
}

function BreakdownSection({ summary, expanded, onToggle }) {
  const { t } = useTranslation();
  const hasTechniqueBreakdown =
    Object.keys(summary.techniqueCounts ?? {}).length > 0;
  const hasCourseWinBreakdown = COURSES.some(
    (c) => (summary.entryCourseWinCounts?.[c] ?? 0) > 0,
  );
  if (!hasTechniqueBreakdown && !hasCourseWinBreakdown) return null;
  return (
    <>
      <button
        type="button"
        className="vds-detail-toggle"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        {expanded ? "▾ " : "▸ "}
        {t("venueDaySummary.breakdownToggle")}
      </button>
      {expanded && (
        <div className="vds-detail">
          {hasTechniqueBreakdown && <TechniqueBreakdown summary={summary} />}
          {hasCourseWinBreakdown && <CourseWinBreakdown summary={summary} />}
        </div>
      )}
    </>
  );
}

function Lede({ summary, trend }) {
  const { t } = useTranslation();
  const techniqueList = trend.techniques
    .map(
      (x) =>
        `${translateTechnique(t, x.technique)}${t("venueDaySummary.countUnit", { n: x.count })}`,
    )
    .join(t("venueDaySummary.techniqueSeparator"));
  return (
    <p className="vds-lede">
      {/* 決まり手が全レース分そろっていない（当日によく起きる）ときは、
          並べた回数の合計が確定レース数と合わないため、判明レース数を明示する */}
      {t(
        trend.techniqueTotal === summary.raceCount
          ? "venueDaySummary.ledeDay"
          : "venueDaySummary.ledeDayPartial",
        {
          n: summary.raceCount,
          m: trend.techniqueTotal,
          techniques: techniqueList,
        },
      )}
      {trend.nigeRate !== null && (
        <>
          {/* 強調色を外した。偶然の幅を見ずに1つの率だけを目立たせていた（plan.md §14、V-24） */}
          {" "}
          {t("venueDaySummary.ledeNige", {
            rate: trend.nigeRate.toFixed(0),
          })}
        </>
      )}
      {/* 当日は1着艇の実進入コースが取れないため、コース付き／コース無しの
            2つの文を用意して出し分ける（venueDayTrend.js参照） */}
      {trend.thisRace &&
        ` ${t(
          trend.thisRace.course !== null
            ? "venueDaySummary.ledeThisRaceWithCourse"
            : "venueDaySummary.ledeThisRace",
          {
            course: trend.thisRace.course,
            technique: translateTechnique(t, trend.thisRace.technique),
            ordinal: trend.thisRace.ordinal,
          },
        )}`}
    </p>
  );
}

// ふだんの値（会場の全グレードの集計、M2 結果の比べる相手）。取れなければ失敗を出し、この日の値は出したままにする
function useVenueUsual(venueCode) {
  const [state, setState] = useState({ code: null, usual: null, failed: false });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!venueCode) return undefined;
    let cancelled = false;
    getVenueGradeBoatStats(venueCode)
      .then((rows) => {
        if (!cancelled) setState({ code: venueCode, usual: venueUsualRates(rows), failed: false });
      })
      .catch((err) => {
        console.error("この会場のふだんの値の取得エラー:", err?.message ?? String(err));
        if (!cancelled) setState({ code: venueCode, usual: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [venueCode, reload]);
  const mine = state.code === venueCode ? state : { usual: null, failed: false };
  return { ...mine, retry: () => setReload((k) => k + 1) };
}

export function VenueDaySummaryContent({
  summary,
  venueCode,
  date,
  raceId,
  collapsible,
  expanded,
  onToggleExpanded,
}) {
  const { t, i18n } = useTranslation();
  const usual = useVenueUsual(venueCode);
  const trend = buildDayTrend(summary, raceId);
  const venueName = t(`venues.${venueCode}`);
  const dateLabel = formatDateLocalized(date, i18n.resolvedLanguage);
  // 折りたたんだ見出しの要約1行: 確定レース数と1号艇の逃げ率（中身の代表値）
  const collapsedTeaser =
    trend.nigeRate !== null
      ? t("venueDaySummary.collapsedTeaser", {
          n: summary.raceCount,
          rate: trend.nigeRate.toFixed(0),
        })
      : t("venueDaySummary.collapsedTeaserNoNige", { n: summary.raceCount });

  return (
    <section className={`vds-card${collapsible ? " is-collapsible" : ""}`}>
      <CollapsibleSection
        collapsible={collapsible}
        storageKey="venueDaySummary"
        summary={
          <span className="vds-collapsed-head">
            <h3 className="vds-heading">{t("venueDaySummary.title")}</h3>
            <span className="vds-teaser" data-testid="venue-day-summary-teaser">
              {collapsedTeaser}
            </span>
          </span>
        }
      >
        {!collapsible && (
          <h3 className="vds-heading">{t("venueDaySummary.title")}</h3>
        )}
        <p className="vds-note">
          {t("venueDaySummary.note", {
            date: dateLabel,
            venue: venueName,
            n: summary.raceCount,
          })}
        </p>

        <Lede summary={summary} trend={trend} />

        <StatGrid summary={summary} usual={usual.usual} />
        {/* 「ふだん」の説明と「?」は、その語のすぐ下に置く（期間は「?」の集計期間の段、plan.md §14） */}
        {usual.usual && usual.usual.raceCount > 0 && (
          <p className="vds-usual-legend">
            {t("venueDaySummary.usualLegend")}
            <TermHintButton
              termKey="venueDayUsual"
              period={t("venueDaySummary.usualPeriod", {
                since: slashDate(VENUE_GRADE_STATS_SINCE),
              })}
            />
          </p>
        )}
        {/* 灰の字の意味。ふだんが取れない日も出す（灰の値はこの日の母数で決まる） */}
        {[summary.payoutCount, summary.raceCount].some((n) => n > 0 && n < DAY_SMALL_N) && (
          <p className="vds-usual-legend">{t("venueDaySummary.smallNLegend")}</p>
        )}
        {usual.failed && (
          <InlineFetchError
            message={t("venueDaySummary.usualFailed")}
            onRetry={usual.retry}
          />
        )}

        <BreakdownSection
          summary={summary}
          expanded={expanded}
          onToggle={onToggleExpanded}
        />
      </CollapsibleSection>
    </section>
  );
}
