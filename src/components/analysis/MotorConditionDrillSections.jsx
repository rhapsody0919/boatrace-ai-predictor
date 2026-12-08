/** MotorConditionChart のドリルダウンの節（優勝・推移・使用履歴・部品交換）（MotorConditionChart.jsx から本文を字のまま移した） */
import { useTranslation } from "react-i18next";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import TrendLineChart from "./TrendLineChart";
import MotorRateTrendChart from "./MotorRateTrendChart";
import { exhibitionMeetPoints } from "../../pure/exhibitionMeetPoints.js";
import { exhibitionTimeAxis } from "../../utils/chartDomain";
import InlineFetchError from "../InlineFetchError";
import { getTodayJST } from "../../utils/dateUtils";
import { formatGenerationDate } from "../../utils/motorGeneration";
import TermHintButton from "../race/TermHintButton";
import { translatePartName } from "../race/raceIndicators";

export function ChampionshipHistorySection({ championshipHistory }) {
  const { t } = useTranslation();
  return (
    <>
      <h3 className="selected-motor-heading">
        {t("analysis.motor.championshipHistoryHeading")}
      </h3>
      {championshipHistory.wins.length > 0 ? (
        <ul className="history-list">
          {championshipHistory.wins.map((win) => (
            <li key={win.raceId}>
              <span className="history-date">{win.date}</span>
              <span translate="no" className="usage-history-player">
                {win.playerName?.replace(/\s+/g, "")}
              </span>
            </li>
          ))}
        </ul>
      ) : championshipHistory.fetchFailed ? (
        <InlineFetchError />
      ) : (
        <div className="empty-state">
          {championshipHistory.generationStart === null
            ? t("analysis.motor.championshipHistoryUnknownGeneration")
            : t("analysis.motor.championshipHistoryEmpty")}
        </div>
      )}
      <p className="table-note">
        {t("analysis.motor.championshipHistoryNote")}
      </p>
    </>
  );
}

// 1着率は出走表に無く使用履歴の着順から出すので、名前で公式と分け、出どころと分母を「?」に書く（BOA-1743、取りまとめ 12/01）。
// 使用履歴が無い（世代の始まりが分からない等）ときは1着率の線・「?」・見出しの1着率を出さない
const RATE_SERIES = [
  { key: "motor_3rate", nameKey: "legend3", longKey: "legend3Official", color: "var(--ryujin-silver-500)" },
  { key: "motor_2rate", nameKey: "legend2", longKey: "legend2Official", color: "var(--brand-accent-primary)" },
  { key: "motor_1rate", nameKey: "legend1Short", longKey: "legend1", color: "var(--color-info-text)", runsKey: "motor_1runs" },
];

// 先頭の 0 を落としたとき展示タイムの図と始まりがずれる理由は、展示タイムの「?」に書く（R-141・T-13、オーナー 12/7）
export function RateTrendSection({ chartData, trendData, drillTallyState, emptyKey }) {
  const { t } = useTranslation();
  const has1 = chartData.some((row) => row.motor_1rate != null);
  const heading = t(has1 ? "analysis.motor.rateTrendHeadingWith1" : "analysis.motor.rateTrendHeading");
  return (
    <>
      {/* 1着率の出どころの「?」は見出しの横（使用履歴と同じ並び）。1着率が無いときは見出しだけ */}
      {has1 ? (
        <div className="usage-history-head">
          <h3 className="selected-motor-heading">{heading}</h3>
          <TermHintButton termKey="motorRate1Source" />
        </div>
      ) : (
        <h3 className="selected-motor-heading">{heading}</h3>
      )}
      {chartData.length > 0 ? (
        // 推移の図の共通の形（1枚の図に重ね、右端に名前と値、押すと図の下の枠に値。オーナー 2026-12-01「案A で作り直す」）
        <MotorRateTrendChart
          data={chartData}
          ariaLabel={heading}
          series={RATE_SERIES.filter((s) => has1 || s.key !== "motor_1rate").map((s) => ({
            ...s,
            name: t(`analysis.motor.${s.nameKey}`),
            longName: t(`analysis.motor.${s.longKey}`),
          }))}
        />
      ) : (
        <div className="empty-state">
          {(trendData?.trend ?? []).length === 0
            ? t(emptyKey("analysis.motor.trendEmpty"))
            : drillTallyState === "pending"
              ? t("analysis.motor.trendNotYetOfficial")
              : t("analysis.motor.trendOfficialZeroUnknown")}
        </div>
      )}
    </>
  );
}

export function ExhibitionTrendSection({ exhibitionChartData, emptyKey }) {
  const { t } = useTranslation();
  const meets = exhibitionMeetPoints(exhibitionChartData);
  // 縦軸は描く平均の値で作る（日ごとの値で作ると、平均の届かない帯が上下に空く。ファン評価 12/7 の2周目）
  const axis = exhibitionTimeAxis(meets.map((p) => p.exhibition_time));
  return (
    <>
      {/* 各点の出どころ（その日の最初の展示）・上ほど速い向き・整備で変わること・率の図と始まりがずれる理由は
          「?」へ（plan.md §14、部品 R-141・T-13）。見出しの横に並べる（率の推移・使用履歴と同じ並び） */}
      <div className="usage-history-head">
        <h3 className="selected-motor-heading">{t("analysis.motor.exhibitionTrendHeading")}</h3>
        <TermHintButton termKey="motorExhibitionMeetTrend" />
      </div>
      {exhibitionChartData.length > 0 ? (
        // 率の推移と同じ共通の推移の図（右端に名前と値、押すと図の下の枠に値。R-141・T-13、オーナー 12/7）。
        // 点は節ごとの平均（各日の値は押したときの枠の下の行。オーナー 12/7「節の平均・全幅」）。速い（小さい）ほど上（race-detail-ui-unify FR-5）
        <MotorRateTrendChart
          data={meets}
          ariaLabel={t("analysis.motor.exhibitionTrendHeading")}
          axis={axis && { lo: axis.domain[0], hi: axis.domain[1], ticks: axis.ticks }}
          reversed
          everyRow
          fitWidth
          digits={2}
          tickDigits={2}
          unit={t("analysis.motor.exhibitionUnit")}
          tickUnit={t("analysis.motor.exhibitionUnit")}
          endUnit={t("analysis.motor.exhibitionUnit")}
          left={44}
          right={84}
          // 最新の節は途中のことがある（「ここまで◯日」。ファン評価 12/7 の2周目: 1日だけの節に見えた）
          frameLabel={(start, p, md) =>
            p === meets[meets.length - 1]
              ? t("analysis.motor.exhibitionFrameLabelLatest", { start, n: p.n })
              : p.n > 1
                ? t("analysis.motor.exhibitionFrameLabel", { start, end: md(p.end), n: p.n })
                : t("analysis.motor.exhibitionFrameLabelOneDay", { start })
          }
          frameDetail={(p, md) =>
            t("analysis.motor.exhibitionFrameDays", {
              // 日付と値の組の中で改行しない（ファン評価 12/7 の2周目）
              list: p.days.map((d) => `${md(d.date)}\u00a0${d.exhibition_time.toFixed(2)}`).join(t("listSeparator")),
            })
          }
          series={[
            {
              key: "exhibition_time",
              name: t("analysis.motor.exhibitionLegendShort"),
              longName: t("analysis.motor.exhibitionLegend"),
              // 率の図の3本（金・銀・青）と別の色（ファン評価 12/7 の P3: 2連率と同じ色）
              color: "var(--text-primary)",
            },
          ]}
        />
      ) : (
        <div className="empty-state">
          {t(emptyKey("analysis.motor.exhibitionTrendEmpty"))}
        </div>
      )}
    </>
  );
}

// 集計期間は見出しの短い札（入れ替え後）、日付の範囲と読み方は「?」（plan.md §14 の案B、オーナー 2026-11-30）
export function UsageHistorySection({ usageHistory, usageHistoryChartData, emptyKey, generationStart = null }) {
  const { t } = useTranslation();
  // 節が無いとき（過去のレースでその時点より後の入れ替え日しか引けない等）は、期間の行を出さない
  const period = generationStart && usageHistory?.length > 0
    ? t("analysis.motor.usageHistoryPeriod", { date: formatGenerationDate(generationStart) })
    : undefined;
  return (
    <>
      <div className="usage-history-head">
        <h3 className="selected-motor-heading">
          {t("analysis.motor.usageHistoryHeadingSinceChange")}
        </h3>
        <TermHintButton termKey="motorUsageHistory" period={period} />
      </div>
      {usageHistoryChartData.length > 1 && (
        <TrendLineChart
          data={usageHistoryChartData}
          yAxisLabel={t("analysis.motor.yAxis")}
          tooltipFormatter={(value) => `${value.toFixed(1)}%`}
          // 横軸は節の初日（M/D）。最初の節（期間の始まり）の日付を間引かず、縦軸の「0」と接しないよう左を空ける。
          // 吹き出しには選手名も出す（オーナー 2026-11-30。選手名の斜めの横軸が凡例と重なった）
          xInterval="preserveStartEnd"
          xPaddingLeft={20}
          tooltipLabelFormatter={(date, payload) => {
            const meet = payload?.[0]?.payload;
            if (!meet?.player) return date;
            const span = meet.lastDate && meet.lastDate !== date ? `${date}〜${meet.lastDate}` : date;
            return `${span} ${meet.player}${meet.grade ? `（${meet.grade}）` : ""}`;
          }}
          series={[
            {
              dataKey: "rate2",
              name: t("analysis.motor.legend2"),
              stroke: "var(--brand-accent-primary)",
              // 点は選手（節）ごとの別々の値。曲線でつなぐと間に値があるように
              // 見えるので直線にする（BOA-557）
              type: "linear",
            },
            {
              dataKey: "rate3",
              name: t("analysis.motor.legend3"),
              stroke: "var(--brand-accent-secondary)",
              type: "linear",
            },
          ]}
        />
      )}
      {usageHistory.length > 0 ? (
        <ul className="history-list">
          {usageHistory.map((meet, i) => (
            <li key={`${meet.racerId}-${meet.firstDate}-${i}`}>
              <span className="history-date">
                {meet.firstDate}
                {meet.firstDate !== meet.lastDate && `〜${meet.lastDate}`}
              </span>
              <span translate="no" className="usage-history-player">
                {meet.playerName?.replace(/\s+/g, "")}
              </span>
              <RacerGradeBadge grade={meet.grade} />
              {meet.rate2 !== null && (
                <span className="usage-history-rate">
                  {t("analysis.motor.legend2")} {meet.rate2.toFixed(1)}%
                </span>
              )}
              <span className="usage-history-ranks">
                {meet.races
                  .map((r) =>
                    r.rank !== null
                      ? t("analysis.motor.usageHistoryRank", {
                          n: r.rank,
                        })
                      : // 今日これから走るレースは「未」。欠場・失格等の「-」と区別する
                        r.date >= getTodayJST()
                        ? t("analysis.motor.usageHistoryNotRun")
                        : "-",
                  )
                  .join(" ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-state">
          {t(emptyKey("analysis.motor.usageHistoryEmpty"))}
        </div>
      )}
    </>
  );
}

// 展示タイムの差（後−前）を「0.05秒速い／遅い」の事実の文に。丸めて0なら「差なし」（判定語でなく向きと大きさ）
function exhibitionDiffText(t, diff) {
  const sec = Math.abs(diff).toFixed(2);
  if (Number(sec) === 0) return t("analysis.motor.partsExhibitionSame");
  return t(diff < 0 ? "analysis.motor.partsExhibitionFaster" : "analysis.motor.partsExhibitionSlower", { sec });
}

export function PartsHistorySection({ partsHistory }) {
  const { t } = useTranslation();
  return (
    <>
      {/* 説明は「?」へ（plan.md §14。下に長い注を残さない） */}
      <div className="usage-history-head">
        <h3 className="selected-motor-heading">
          {t("analysis.motor.partsHistoryHeading")}
        </h3>
        <TermHintButton termKey="motorPartsHistory" />
      </div>
      {partsHistory.length > 0 ? (
        <ul className="history-list">
          {partsHistory.map((event, i) => (
            <li key={`${event.date}-${i}`}>
              <span className="history-date">
                {event.date}
                {/* 何Rの展示で記録された交換か（そのレースの前の交換）。
                    同じ日に複数のレースがある（BOA-513、ファン4人のパネル） */}
                {event.raceNos?.length > 0 &&
                  ` ${event.raceNos.map((n) => `${n}R`).join(t("listSeparator"))}`}
              </span>
              <span className="parts-history-items">
                {event.parts && event.parts.length > 0 && (
                  <span className="parts-history-tag">
                    {event.parts
                      .map((part) => translatePartName(t, part))
                      .join(t("listSeparator"))}
                  </span>
                )}
                {event.propellerChanged && (
                  <span className="parts-history-tag">
                    {t("analysis.motor.propellerChanged")}
                  </span>
                )}
              </span>
              {/* 同じ節の前後のどちらかが無い交換（節の初日・最終日・今日の交換）は、差を出さない理由を書く（ファン評価 12/07） */}
              {(event.exhibitionBefore == null || event.exhibitionAfter == null) && (
                <span className="parts-history-exdiff">{t("analysis.motor.partsExhibitionNone")}</span>
              )}
              {event.exhibitionBefore != null && event.exhibitionAfter != null && (
                // 判定語（改善・悪化）と緑・赤は出さず、前後の展示タイムの平均と差だけ（plan.md §14）
                <span className="parts-history-exdiff">
                  {t("analysis.motor.partsExhibitionDiff", {
                    beforeDays: event.exhibitionBeforeDays,
                    before: event.exhibitionBefore.toFixed(2),
                    afterDays: event.exhibitionAfterDays,
                    after: event.exhibitionAfter.toFixed(2),
                    diff: exhibitionDiffText(t, event.exhibitionAfter - event.exhibitionBefore),
                  })}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-state">
          {t("analysis.motor.partsHistoryEmpty")}
        </div>
      )}
    </>
  );
}
