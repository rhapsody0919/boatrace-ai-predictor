/** MotorConditionChart のドリルダウンの画面と下の注記（MotorConditionChart.jsx から本文を字のまま移した） */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import MotorStatBadgeRow from "../MotorStatBadgeRow";
import TermHintButton from "../race/TermHintButton.jsx";
import MotorRecordStatCards from "../MotorRecordStatCards";
import DrillDownHeader from "./DrillDownHeader";
import MotorWakuStatsGrid from "./MotorWakuStatsGrid";
import MotorRacerWakuDrillDown from "./MotorRacerWakuDrillDown";
import { formatPowerIndex } from "../../utils/smallSampleRate";
import { formatGenerationDate } from "../../utils/motorGeneration";
import { POWER_INDEX_TONE_CLASS } from "./motorConditionView";
import {
  ChampionshipHistorySection,
  ExhibitionTrendSection,
  PartsHistorySection,
  RateTrendSection,
  UsageHistorySection,
} from "./MotorConditionDrillSections";
import { DrillPreGenerationView, MotorListView } from "./MotorConditionList";
import MotorGenerationTrend, { MotorMetricChips, MotorViewHead } from "./MotorGenerationTrend";

// 評価の言葉（実力以上に走っている・低調）は出さず、値と期間・走数だけにする（plan.md §14）。
// 走数が少ないときだけ参考値と書く（BOA-549）
function powerIndexVerdict(t, tone) {
  return tone === "small" ? t("analysis.motor.powerIndexSmallSample") : "";
}

function PowerIndexSummary({ powerIndex, tone, generationStart, periodDays }) {
  const { t } = useTranslation();
  if (powerIndex?.power_index === null || powerIndex?.power_index === undefined) {
    return null;
  }
  return (
    <p
      className={`power-index-summary ${
        POWER_INDEX_TONE_CLASS[tone] ?? ""
      }`}
    >
      {t("analysis.motor.powerIndexSummary", {
        index: formatPowerIndex(powerIndex.power_index),
        count: powerIndex.sample_count,
        // 入れ替え後で期間を切り詰めたときは「過去90日」と書かない
        // （37走が本当に90日分に見えてしまう）
        period: powerIndex.clipped_by_generation
          ? t("analysis.motor.periodSinceGeneration", {
              date: formatGenerationDate(generationStart, {
                short: true,
              }),
            })
          : t(`analysis.motor.period${periodDays}`),
      })}
      {powerIndexVerdict(t, tone)}
    </p>
  );
}

// 日付は枠別情報と同じ「2025/12/17」（ゼロ埋めの斜線、年つき）
const slashDate = (date) => String(date).slice(0, 10).replaceAll("-", "/");

// 会場公式サイトの値の集計期間（「?」の頭の1行、plan.md §14）。締め日が分かれば範囲、無ければ取得の日まで
function officialSitePeriod(t, { statsPeriodStart = null, statsPeriodEnd = null, scrapedDate = null } = {}) {
  if (!scrapedDate) return undefined;
  if (statsPeriodStart && statsPeriodEnd) {
    return t("analysis.motor.officialSitePeriodRange", { start: slashDate(statsPeriodStart), end: slashDate(statsPeriodEnd), date: slashDate(scrapedDate) });
  }
  return t("analysis.motor.officialSitePeriodSinceSwap", { date: slashDate(scrapedDate) });
}

// 注記の頭の絵文字（💡）は「?」の中の文の途中に残るので外す
const withoutBulb = (text) => text.replace(/^💡\s*/u, "");

// 鮮度の行が出るか（走数も節数も無いと行ごと出ず、「?」も出ない。MotorStatBadgeRow）
const hasFreshnessBadges = (stats) =>
  (stats?.raceCount !== null && stats?.raceCount !== undefined) || (stats?.meetCount !== null && stats?.meetCount !== undefined);

// 鮮度の「?」。レース詳細のタブ（embedded）では、会場公式サイトの値の断り（節の終わりにしか更新されず、機力指数・使用履歴と走数が合わないことがある）を
// ここに書く（画面の段落をやめた。オーナー 2026-12-15「モーターを選択してドリルダウンしたページも文字が多い」）。
// 鮮度の行が出ないときは「?」も出ないので、段落のまま残す（DrillView）
function freshnessExplanation(t, venueMotorStats) {
  if (!venueMotorStats || venueMotorStats.fetchFailed) return undefined;
  return withoutBulb(t("analysis.motor.officialSnapshotNote"));
}

export function FreshnessBadgeRow({ venueMotorStats, embedded = false }) {
  const { t } = useTranslation();
  return (
    <MotorStatBadgeRow
      icon="🔧"
      label={t("analysis.motor.freshnessLabel")}
      hint={
        <TermHintButton
          termKey="motorFreshness"
          period={officialSitePeriod(t, venueMotorStats ?? {})}
          explanation={embedded ? freshnessExplanation(t, venueMotorStats) : undefined}
        />
      }
      badges={[
        venueMotorStats?.raceCount !== null &&
          venueMotorStats?.raceCount !== undefined && {
            key: "raceCount",
            text: t("analysis.motor.freshnessRaceBadge", {
              raceCount: venueMotorStats.raceCount,
            }),
          },
        venueMotorStats?.meetCount !== null &&
          venueMotorStats?.meetCount !== undefined && {
            key: "meetCount",
            text: t("analysis.motor.freshnessMeetBadge", {
              meetCount: venueMotorStats.meetCount,
            }),
          },
      ].filter(Boolean)}
    />
  );
}

// BOA-301 FR-1: 会場内ランキング（venue_motor_stats最新スナップショット、
// 自社race_resultsからの再計算はしない）
export function VenueRankBadgeRow({ venueMotorRanking, embedded = false }) {
  const { t } = useTranslation();
  return (
    <MotorStatBadgeRow
      icon="🏆"
      label={t("analysis.motor.venueRankLabel")}
      hint={
        <TermHintButton
          termKey="motorDrillVenueRank"
          period={officialSitePeriod(t, { scrapedDate: venueMotorRanking?.scrapedDate ?? null })}
          // 順位に添えた2連率の切り捨ての断り。レース詳細のタブ（embedded）では順位の「?」の中（順位の行は順位があれば必ず出る）
          explanation={embedded && venueMotorRanking ? t("analysis.motor.venueRankRoundingNote") : undefined}
        />
      }
      badges={[
        venueMotorRanking && {
          key: "venueRank",
          // 同じ値のモーターがあれば「◯位タイ」（BOA-529。今節タブの順位と同じ）
          text: t(
            venueMotorRanking.tied > 1
              ? "analysis.motor.venueRankBadgeTied"
              : "analysis.motor.venueRankBadge",
            {
              rank: venueMotorRanking.rank,
              total: venueMotorRanking.total,
              // 何の値の順位かを数字で示す。当日のレースは一覧に「2連率（期間の
              // 再計算）」と「公式2連率」の2列があり、どちらの順位か読めなかった
              // （BOA-529 ファン評価2周目）
              value: Number(venueMotorRanking.value).toFixed(1),
            },
          ),
        },
      ].filter(Boolean)}
    />
  );
}

const isPresent = (value) => value !== null && value !== undefined;

function venueRecordCards(t, venueMotorStats, trendHas1) {
  return [
    isPresent(venueMotorStats?.finalCount) && {
      key: "finalCount",
      value: venueMotorStats.finalCount,
      label: t("analysis.motor.finalCountHeader"),
    },
    isPresent(venueMotorStats?.championshipCount) && {
      key: "championshipCount",
      value: venueMotorStats.championshipCount,
      label: t("analysis.motor.championshipCountHeader"),
    },
    isPresent(venueMotorStats?.firstPlaceCount) &&
      venueMotorStats?.raceCount && {
        key: "firstPlaceRate",
        value: `${(
          (venueMotorStats.firstPlaceCount /
            venueMotorStats.raceCount) *
          100
        ).toFixed(1)}%`,
        label: t("analysis.motor.firstPlaceRateHeader"),
        // 母数と「?」（意味・集計期間・読み方。下の推移の1着率は当サイトの値で別物と断る。M2、オーナー承認 2026-12-11）。
        // 推移の図に1着率の線が無いときは、読み方の段（図の1着率を指す）を出さない（ファン評価 P2）
        sub: t("analysis.motor.firstPlaceRunsOf", { n: venueMotorStats.raceCount }),
        hint: <TermHintButton termKey={trendHas1 ? "motorDrillFirstPlaceRate" : "motorDrillFirstPlaceRateNoTrend"} period={officialSitePeriod(t, venueMotorStats)} />,
      },
  ].filter(Boolean);
}

export function DrillRecordCards({ venueMotorStats, trendHas1 = false }) {
  const { t } = useTranslation();
  return (
    <>
      {venueMotorStats?.fetchFailed && (
        <p className="table-note motor-venue-stats-failed-note">
          {t("analysis.motor.venueStatsFailedNote")}
        </p>
      )}
      <MotorRecordStatCards cards={venueRecordCards(t, venueMotorStats, trendHas1)} />
    </>
  );
}

// 鮮度・会場内順位・1着率・優出・優勝は会場公式サイトのスナップショットで、
// 節の終わりにしか更新されない。下の機力指数・使用履歴（当サイトの集計）と
// 走数が合わないことを先に断る（BOA-513、2026-09-28 ファン評価）。
// 注は1文に短くし、比べる相手の位置（上の機力指数・下の使用履歴）を正しく書く（M2 2026-12-11、ファン評価 P2）
export function OfficialSnapshotNote({ venueMotorStats, venueMotorRanking, withRounding = true }) {
  const { t } = useTranslation();
  if (!((venueMotorStats && !venueMotorStats.fetchFailed) || venueMotorRanking)) {
    return null;
  }
  return (
    <p className="table-note">
      {t("analysis.motor.officialSnapshotNote")}
      {/* 会場内順位に添えた値は会場公式サイトの2連率で、小数2桁目を切り捨てる。
          一覧（BOAT RACE公式、四捨五入）と0.1違うことがある（BOA-529 ファン評価3周目。
          大村32号機: 一覧26.1／会場公式26.0） */}
      {withRounding && venueMotorRanking &&
        ` ${t("analysis.motor.venueRankRoundingNote")}`}
    </p>
  );
}

// BOA-301 FR-2/3/4: 枠番別成績・展示タイム推移・選手×枠成績
function WakuSection({ m, v }) {
  const { selectedWakuCourse, setSelectedWakuCourse, motorRacerWakuStats, motorWakuStats, embedded } = m;
  return selectedWakuCourse !== null ? (
    <MotorRacerWakuDrillDown
      course={selectedWakuCourse}
      rows={motorRacerWakuStats.rows.filter(
        (r) => r.course === selectedWakuCourse,
      )}
      onBack={() => setSelectedWakuCourse(null)}
    />
  ) : (
    <MotorWakuStatsGrid
      rows={motorWakuStats.rows}
      generationStart={motorWakuStats.generationStart}
      fetchFailed={motorWakuStats.fetchFailed}
      embedded={embedded}
      highlightCourse={v.todayHighlightCourse}
      onSelectCourse={setSelectedWakuCourse}
    />
  );
}

function DrillView({ m, v }) {
  const { t } = useTranslation();
  const {
    drillDownMotor, setDrillDownMotor, selectedRace, powerIndex, generationStart,
    periodDays, venueMotorStats, venueMotorRanking, championshipHistory,
    trendData, usageHistory, partsHistory,
  } = m;
  return (
    <>
      <DrillDownHeader
        onBack={() => setDrillDownMotor(null)}
        backLabel={t("analysis.backToList")}
        heading={t("analysis.motor.trendHeading", { n: drillDownMotor })}
      />
      {/* 過去レースのドリルダウンは「このレースの直前まで」で集計する（BOA-521）。
          期間の切り替えは出さないので、どこまでの集計かをここで示す */}
      {/* 当日のレースも「このレースの直前まで」（BOA-557）。終了後に開いて、
          そのレースの結果が無いことを「データの遅れ」と読まれないように */}
      {selectedRace && (
        <p className="table-note">
          {t("analysis.motor.drillAsOfRaceNote")}
        </p>
      )}

      <PowerIndexSummary powerIndex={powerIndex} tone={v.drillPowerIndexTone} generationStart={generationStart} periodDays={periodDays} />

      <FreshnessBadgeRow venueMotorStats={venueMotorStats} embedded={m.embedded} />

      <VenueRankBadgeRow venueMotorRanking={venueMotorRanking} embedded={m.embedded} />

      <DrillRecordCards venueMotorStats={venueMotorStats} trendHas1={Boolean(v.chartData?.some((row) => row.motor_1rate != null))} />
      {/* レース詳細のタブ（embedded）では、この断りは鮮度の「?」の中（切り捨ての断りは順位の「?」の中）。鮮度の行が出ないとき（走数・節数が無い、取得失敗、行なし）だけ段落で残す。順位があれば取得失敗・行なしでも断りは要る（切り捨ての断りは順位の「?」） */}
      {m.embedded ? (
        !hasFreshnessBadges(venueMotorStats) && <OfficialSnapshotNote venueMotorStats={venueMotorStats} venueMotorRanking={venueMotorRanking} withRounding={false} />
      ) : (
        <OfficialSnapshotNote venueMotorStats={venueMotorStats} venueMotorRanking={venueMotorRanking} />
      )}

      <WakuSection m={m} v={v} />

      <ChampionshipHistorySection championshipHistory={championshipHistory} embedded={m.embedded} />

      <RateTrendSection chartData={v.chartData} trendData={trendData} drillTallyState={v.drillTallyState} firstRatedIndex={v.firstRatedIndex} emptyKey={v.emptyKey} />

      <ExhibitionTrendSection exhibitionChartData={v.exhibitionChartData} exhibitionAxis={v.exhibitionAxis} emptyKey={v.emptyKey} />

      <UsageHistorySection usageHistory={usageHistory} emptyKey={v.emptyKey} generationStart={generationStart} />

      <PartsHistorySection partsHistory={partsHistory} />
    </>
  );
}

// 一覧（今の値）の下に推移を縦に両方出す（レース詳細のタブだけ。オーナー 2026-12-12「時系列のグラフはデフォルトで表示」。
// 2026-11-25 の「今の値｜推移」の2択の札はやめた）。推移の取得は入口（MotorConditionChart）が持つ（plan.md §13）
function MotorListArea({ m, v, scroll, scrollRef }) {
  const [metric, setMetric] = useState("top2Rate");
  const nowRef = useRef(null);
  const list = <MotorListView m={m} v={v} scroll={scroll} scrollRef={scrollRef} />;
  if (!m.embedded) return list;
  return (
    <>
      <div ref={nowRef} className="mtc-now-anchor">
        <MotorViewHead view="now" metric={metric}
          nowHint={{ clipped: v.showPeriodToggle && v.clippedByGeneration, rowClick: m.drillDownMotor === null && !m.racePreGeneration, best: v.hasHighlightedCell, parts: true, power: !m.drillPreGeneration }} />
      </div>
      {list}
      <section className="mtc-trend-section">
        {/* 題を先に置き、札は推移の側だと分かるようにする（札が上の一覧を切り替えるように見えた。ファン評価 12/12 P2） */}
        <MotorViewHead view="trend" metric={metric} />
        <MotorMetricChips metric={metric} setMetric={setMetric} />
        {/* 空の状態の「今の値へ」は、上の一覧へ戻す */}
        <MotorGenerationTrend gen={m.gen} venueCode={m.selectedVenue} raceId={m.selectedRace} rows={m.breakdown} metric={metric}
          onShowNow={() => nowRef.current?.scrollIntoView({ block: "start" })} focusedBoat={m.focusedBoat} onFocusBoat={m.onFocusBoat} />
      </section>
    </>
  );
}

export function MotorMain({ m, v, scroll, scrollRef }) {
  const { t } = useTranslation();
  const { loading, error, drillDownMotor, drillPreGeneration, breakdown, setDrillDownMotor } = m;
  const ready = !loading && !error;
  return (
    <>
      {loading && <div className="loading-state">{t("analysis.loading")}</div>}
      {error && (
        <div className="error-state">
          {t("analysis.error", { message: error })}
        </div>
      )}

      {ready && drillDownMotor === null && breakdown.length > 0 && (
        <MotorListArea m={m} v={v} scroll={scroll} scrollRef={scrollRef} />
      )}

      {ready && drillDownMotor !== null && drillPreGeneration && (
        <DrillPreGenerationView drillDownMotor={drillDownMotor} setDrillDownMotor={setDrillDownMotor} />
      )}

      {ready && drillDownMotor !== null && !drillPreGeneration && (
        <DrillView m={m} v={v} />
      )}
    </>
  );
}

export function MotorFooterNotes({ m, v }) {
  const { t } = useTranslation();
  const { drillDownMotor, racePreGeneration, focusedBoat, drillPreGeneration } = m;
  return (
    <>
      {/* 「行を押すと推移」は一覧でだけ、入れ替え前のレースでは出さない
          （押しても推移が出ないため）。最大の値の金枠は外した（plan.md §14、オーナー 2026-11-28）ので、
          金枠の説明は出さない */}
      {/* レース詳細のタブ（embedded）では、この2つは「今の値」の見出しの「?」の中（取りまとめ 12/01、オーナー「この形で入れる」） */}
      {!m.embedded && (
        <>
          {drillDownMotor === null && !racePreGeneration && (
            <p className="table-note">{t("analysis.motor.rowClickNote")}</p>
          )}
          {drillDownMotor === null && v.hasHighlightedCell && (
            <p className="table-note">{t("analysis.motor.bestCellNote")}</p>
          )}
        </>
      )}
      {/* 線の意味（BOA-494 ファン評価）。一覧で、他のタブで艇を選んでいるときだけ */}
      {drillDownMotor === null && focusedBoat !== null && (
        <p className="table-note">{t("analysis.motor.focusedRowNote")}</p>
      )}
      {/* レース詳細のタブの一覧では、機力指数の意味は「今の値」の見出しの「?」の中（オーナー 2026-12-15） */}
      {!drillPreGeneration && !(m.embedded && drillDownMotor === null) && (
        <p className="table-note">{t("analysis.motor.powerIndexNote")}</p>
      )}
    </>
  );
}
