/** MotorConditionChart の一覧表の見出しと行（MotorConditionChart.jsx から本文を字のまま移した） */
import { useTranslation } from "react-i18next";
import { SMALL_SAMPLE_THRESHOLD } from "../../pure/basicInfoStats.js";
import { formatPowerIndex, powerIndexTone } from "../../utils/smallSampleRate";
import { motorRate3View } from "../../utils/motorFreshRate";
import RateBar from "../common/RateBar";
import RacerGradeBadge from "../racer/RacerGradeBadge";
import { BOAT_LINE_COLORS } from "../../utils/colors";
import { POWER_INDEX_TONE_CLASS, isPreReplacement } from "./motorConditionView";
import TermHintButton from "../race/TermHintButton";
import BoatBadge from "../race/BoatBadge";
import { formatGenerationDate } from "../../utils/motorGeneration";

// 差の字（小数1桁、負はマイナス記号）。丸めて 0 は ±0.0
const signedGap = (d) => {
  const v = Math.abs(d).toFixed(1);
  return v === "0.0" ? "±0.0" : `${d < 0 ? "−" : "+"}${v}`;
};

// 日付は枠別情報と同じ「2025/12/17」（ゼロ埋めの斜線、年つき）
const slashDate = (date) => date.replaceAll("-", "/");

// 表の見出しの「?」の頭の「集計期間: …」（plan.md §14）。列ごとに期間と出どころが違うので、列の順に1文ずつ
// （最初の節の2連率は自前の値なので、公式の累計とは別の文。wording-editor 2026-12-11）
// 機力指数の期間: 過去レースは入れ替え後の通算（generation_power_index）、当日のレースは選んだ期間の再計算
// （power_index）で、入れ替えで切り詰めたときだけ入れ替えの日から（listPowerIndexOf・recalcMotorRows）
function listPeriodPower(t, { officialMode, clippedByGeneration, periodDays, generationStart }) {
  if (officialMode || clippedByGeneration) {
    return generationStart
      ? t("analysis.motor.listPeriodPowerIndexSince", { date: slashDate(generationStart) })
      : t("analysis.motor.listPeriodPowerIndex");
  }
  return t("analysis.motor.listPeriodPowerIndexWindow", {
    period: t(periodDays === 30 ? "analysis.motor.period30" : "analysis.motor.period90"),
  });
}

function listPeriod(t, cols) {
  const { firstMeet, firstPlaceStatsStart, showFirstPlaceRate, showFinalCount, showChampionshipCount } = cols;
  const itemSep = t("analysis.motor.listPeriodItemSep");
  const items = [
    showFirstPlaceRate && t("analysis.motor.firstPlaceRateHeader"),
    showFinalCount && t("analysis.motor.finalCountHeader"),
    showChampionshipCount && t("analysis.motor.championshipCountHeader"),
  ].filter(Boolean);
  const venue = items.length === 0
    ? null
    : firstPlaceStatsStart && showFirstPlaceRate
      ? t("analysis.motor.listPeriodVenueSince", { items: items.join(itemSep), date: slashDate(firstPlaceStatsStart) })
      : t("analysis.motor.listPeriodVenue", { items: items.join(itemSep) });
  return t("analysis.motor.listPeriodJoin", {
    rate2: t(firstMeet ? "analysis.motor.listPeriodRate2Fresh" : "analysis.motor.listPeriodRate2Official"),
    power: listPeriodPower(t, cols),
    venue: venue ?? "",
  }).trim();
}

// 2連率の見出しの「?」（表に1つ）。1着率の列があるときは期間の断りの文つきのキー
function Rate2HeadHint(cols) {
  const { t } = useTranslation();
  return (
    <TermHintButton
      termKey={cols.showFirstPlaceRate ? "motorOfficialRate2GapFirstRate" : "motorOfficialRate2Gap"}
      period={listPeriod(t, cols)}
    />
  );
}

export function MotorListHead({ firstMeet, showVenueRank, officialMode, periodDays, clippedByGeneration, generationStart, hasPretest, showFirstPlaceRate, showFinalCount, showChampionshipCount, firstPlaceStatsStart = null }) {
  const { t } = useTranslation();
  // 入れ替え後で期間を切り詰めた（使用開始日から数えた）ときは「過去90日」と書かず、始まりの日を書く
  // （ドリルダウンの要約と同じ。windows-inventory.md §9 Q1、オーナー 2026-11-29）
  const period =
    clippedByGeneration && generationStart
      ? t("analysis.motor.periodSinceGenerationShort", {
          date: formatGenerationDate(generationStart, { short: true }),
        })
      : t(periodDays === 30 ? "analysis.motor.period30" : "analysis.motor.period90");
  return (
    <thead>
      <tr>
        <th>{t("analysis.laneHeader")}</th>
        <th>{t("table.playerName")}</th>
        <th>{t("analysis.motor.motorNumberShortHeader")}</th>
        {/* 公式2連率（節時点、棒）と会場内順位を、機番のすぐ右に置く（BOA-428、
        ユーザー承認のモック）。375px で左から5列が最初の画面に入り、6基の強さの
        差と会場の中での位置が、横に送らずに読める。以前（BOA-451）は再計算した
        2連率を先に置き、公式2連率をそのすぐ右にしていた。再計算した2連率は
        消さずに会場内順位の右へ移す（見比べられる位置は保つ）。過去レースは
        2連率の列そのものが公式値なので、その列を棒にし、再計算の列は無い */}
        {/* 過去レースもこの列は出走表時点の公式値なので、見出しは同じ（承認済みのモック） */}
        {/* 最初の開催は全艇が自前の値なので「公式」を外す（BOA-830、2026-10-11 ユーザー決定） */}
        <th className="motor-wrap-head">
          {t(
            firstMeet
              ? "analysis.motor.freshRate2Header"
              : "analysis.motor.officialRate2Header",
          )}
          {/* 下の差と順位の読み方は「?」の中（plan.md §14） */}
          <Rate2HeadHint {...{ firstMeet, officialMode, clippedByGeneration, periodDays, generationStart, firstPlaceStatsStart, showFirstPlaceRate, showFinalCount, showChampionshipCount }} />
        </th>
        {showVenueRank && (
          <th className="motor-wrap-head motor-venue-rank-head">
            {t("analysis.motor.venueRankHeader")}
          </th>
        )}
        {/* 期間で集計した2連率。公式2連率と並ぶので、見出しに期間を書く（ファン評価） */}
        {!officialMode && (
          <th>
            {t("analysis.motor.rate2PeriodHeader", { period })}
          </th>
        )}
        {/* 当日のレースの3連率も期間の再計算なので、2連率と同じく期間を書く。
            書かないと公式の3連率と読み違える（ファン評価2周目） */}
        <th>
          {officialMode
            ? t("analysis.motor.rate3Header")
            : t("analysis.motor.rate3PeriodHeader", { period })}
        </th>
        {hasPretest && (
          <th>{t("analysis.motor.pretestTimeHeader")}</th>
        )}
        {/* 1着率の値は会場公式サイトの集計（venue_motor_stats）。行に集計の始まりの日（stats_period_start）があるとき
            （全艇で同じ日）だけ日付を書く。「入れ替え後」とは、使用開始日と突き合わせた確かめが無いので言わない。
            期間の断り（会場の集計により入れ替え前の走を含みうる）は、1着率の列があるとき表の既存の「?」（2連率の見出し）の文に足す
            （見出しの「?」は表に1つ、e2e/motor-rate-tiers.spec.js が決めている）
            （#4066 ファン評価 P2、オーナー決定 2026-12-02） */}
        {showFirstPlaceRate && (
          <th>
            {t("analysis.motor.firstPlaceRateHeader")}
            <span className="motor-head-period">
              {firstPlaceStatsStart
                ? t("analysis.motor.firstPlaceRateSourceSince", {
                    date: formatGenerationDate(firstPlaceStatsStart, { short: true }),
                  })
                : t("analysis.motor.firstPlaceRateSource")}
            </span>
          </th>
        )}
        <th>{t("analysis.motor.powerIndexHeader")}</th>
        {showFinalCount && (
          <th>{t("analysis.motor.finalCountHeader")}</th>
        )}
        {showChampionshipCount && (
          <th>{t("analysis.motor.championshipCountHeader")}</th>
        )}
      </tr>
    </thead>
  );
}

function MotorNumCell({ row, currentParts, partsBoat, setPartsBoat }) {
  const { t } = useTranslation();
  return (
    <>
      {/* 見出しが「機番」なので数字だけ（BOA-428、承認済みのモック。375px で棒と
          会場内順位を最初の画面に入れるため「◯号機」を詰めた） */}
      <td className="motor-num">
        {row.motor_number}
        {(() => {
          const parts = currentParts.find((item) => item.boat === row.boat_number);
          return parts && !parts.failed && !parts.unavailable ? (
            <button type="button" className="mcc-parts-badge"
              aria-expanded={partsBoat === row.boat_number}
              aria-controls="mcc-parts-names"
              onClick={(event) => {
                event.stopPropagation();
                setPartsBoat(partsBoat === row.boat_number ? null : row.boat_number);
              }}>
              {t("analysis.motor.partsCountBadge", { n: parts.count })}
            </button>
          ) : null;
        })()}
      </td>
    </>
  );
}

function RateBarCell({ row, i, view, explainBoat, setExplainBoat }) {
  const { t } = useTranslation();
  const { officialRates, officialRateMax, officialRateGaps, rateViews, rateLabel } = view;
  const gap = officialRateGaps?.get(row.boat_number);
  return (
    <>
      {/* 連対率は**小数1桁**で出す（BOA-474、2026-09-28）。
        `official_2rate`（`race_entries.motor_2rate`）は、同じ節・同じ
        モーターでもレースによって桁数が違う。出走表の行は二段階で埋まり、
        前夜の初期投入（番組表＝Bファイル由来）は**1桁**、発走60分前ごろの
        出走表更新が**2桁**に上書きするため、当日のまだ更新が走っていない
        レースだけが1桁のまま残る（実測: 2026-09-28 戸田の12R=54.8 /
        6R=54.84、同じ21号機・同じ節・同じ瞬間）。2桁で出すと同じモーターが
        レースによって 54.80 と 54.84 に見える。1桁に揃えると
        **9月の節内不一致748件のうち691件（92.4%）が消える**
        （残りは連続開催の節境界で、桁の問題ではない）。
        基本情報タブのデータ出走表も同じ値を `toFixed(1)` で出しており、
        ボートレース日和も1桁。再計算した2連率/3連率も、母数が数十走で
        2桁目に意味が無いため揃える */}
      <td className="motor-rate-bar-cell">
        <RateBar
          value={officialRates[i]}
          max={officialRateMax}
          // 線用の艇色（1号艇・2号艇はテーマで反転するトークン）。ダークモードで
          // 2号艇の黒い棒が紺の背景に溶けていた（ファン評価）
          fill={BOAT_LINE_COLORS[row.boat_number]}
          // 最大の値の金枠は付けない（6艇の最大は偶然の幅を超えたと言えない。差と順位は棒の下の字。plan.md §14、オーナー 2026-11-28）
          label={
            rateViews[i].kind === "own" ? (
              <>
                {rateLabel(rateViews[i], i)}
                {/* 自前の値の印。押すと表の下に出どころを出す（行の
                    ドリルダウンは開かない） */}
                <button
                  type="button"
                  className="motor-fresh-own-mark"
                  aria-expanded={explainBoat === row.boat_number}
                  aria-label={t(
                    "analysis.motor.freshOwnExplain",
                    { n: rateViews[i].runs },
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    setExplainBoat((b) =>
                      b === row.boat_number
                        ? null
                        : row.boat_number,
                    );
                  }}
                >
                  {t("analysis.motor.freshOwnMark")}
                </button>
              </>
            ) : (
              rateLabel(rateViews[i], i)
            )
          }
        />
        {/* 他の艇の平均との差と順位（plan.md §14、オーナー 2026-11-28。旧: ▲高い・▼低い）。色は付けない */}
        {gap && (
          <span className="motor-waku-n motor-rate-gap" data-rank={gap.rank}>
            {t("analysis.motor.rateGap", { diff: signedGap(gap.diff), rank: gap.rank })}
          </span>
        )}
        {/* 入れ替えから90日以内の公式の値は、何走で出た数字かを添える（BOA-830） */}
        {rateViews[i].kind === "official" &&
          rateViews[i].priorRuns !== null && (
            <span className="motor-waku-n motor-fresh-prior-runs">
              {t("analysis.motor.freshPriorRuns", {
                n: rateViews[i].priorRuns,
              })}
            </span>
          )}
      </td>
    </>
  );
}

function MotorPeriodRateCells({ row, view }) {
  const { t } = useTranslation();
  const { officialMode, hasPretest, bestPretest } = view;
  return (
    <>
      {!officialMode && (
        <td className="rate">
          {row.motor_2rate?.toFixed(1)}
          {/* このレースより前に結果の出た走が無い新モーター（当日の
              レースのみ判定できる）。公式の 0.0 は消さずに添える
              （BOA-513、ファン4人のパネル） */}
          {row.sample_count === 0 && (
            <span className="motor-waku-n motor-first-use">
              {t("analysis.motor.firstUseBadge")}
            </span>
          )}
        </td>
      )}
      <td className="rate">
        {/* 過去レースは3連率も公式値。2連率を自前にした艇は3連率も自前にそろえる。
            2連率だけ差し替えると、3連率の 0.0 を「3着以内が一度も無い」と読まれる
            （BOA-830。当日のレースは期間の再計算なのでそのまま） */}
        {officialMode
          ? (() => {
              const v3 = motorRate3View(row);
              if (v3.kind === "notRun") return "-";
              return v3.value === null
                ? "-"
                : v3.value.toFixed(1);
            })()
          : row.motor_3rate?.toFixed(1)}
      </td>
      {hasPretest && (
        <td className={`rate motor-pretest-cell${bestPretest?.has(row.boat_number) ? " ind-best" : ""}`}>
          {row.pretest_time !== null &&
          row.pretest_time !== undefined ? (
            <>
              {Number(row.pretest_time).toFixed(2)}
              {row.pretest_rank ? (
                <span className="motor-waku-n">
                  {t("analysis.motor.pretestRank", {
                    rank: row.pretest_rank,
                  })}
                </span>
              ) : null}
            </>
          ) : (
            "-"
          )}
        </td>
      )}
    </>
  );
}

// 使用開始日からの日数では走れない数の走（1日2走まで）を含む艇は、入れ替え前の走を必ず含む。会場サイトの値（1着率・優出数・優勝数）は出さず「—」にする
// （会場内順位の列の防ぎと同じ字。オーナー方針「入れ替え後のデータだけを出す」2026-12-03）
const DASH = "—";
// 1着率のセル。最大でも金枠は付けない（母数が艇ごとに違う率の最大は事実の最大でない）。値の下に母数「N走中」
function FirstPlaceRateCell({ row, rate, failedCell, dashed }) {
  const { t } = useTranslation();
  // 「—」の下に理由の札（「N走中」と同じ小さい字）。機力指数などの「-」（データなし）と見分けるため。優出数・優勝数は同じ行のこの札で足りる
  if (dashed) {
    return (
      <td className="rate">
        {DASH}
        <span className="motor-waku-n motor-rate1-dash-reason">{t("dataTable.motorResetNote")}</span>
      </td>
    );
  }
  return (
    <td className="rate">
      {row.venue_stats_failed
        ? failedCell
        : rate !== null
          ? `${rate.toFixed(1)}%`
          : "-"}
      {/* 率の母数（結果の出た走）。艇ごとに違うので、率だけを並べて比べさせない */}
      {!row.venue_stats_failed && rate !== null && (
        <span className="motor-waku-n motor-rate1-n">
          {t("analysis.motor.firstPlaceRunsOf", { n: row.race_count })}
        </span>
      )}
    </td>
  );
}

// 優出数・優勝数のセル。「—」の艇は金枠を付けない（同じ行の1着率に理由の札がある）
function VenueCountCell({ row, value, dashed, rankClass, view }) {
  const { venueStatsFailedCell, firstMeet } = view;
  const text = dashed ? DASH : row.venue_stats_failed ? venueStatsFailedCell : firstMeet ? "-" : (value ?? "-");
  return <td className={`rate ${dashed ? "" : rankClass}`}>{text}</td>;
}

// 機力指数の値と、その下の走数（母数、M2）。値と走数は別の span（読み上げ・写しにも乗る文字）。
// 走数は1着率と同じ「N走中」（number-wording.md、オーナー承認 2026-12-11）
function PowerIndexValue({ power }) {
  const { t } = useTranslation();
  if (power.value === null) return <span className="motor-power-value">-</span>;
  return (
    <>
      <span className="motor-power-value">{formatPowerIndex(power.value)}</span>
      {power.n > 0 && (
        <span className="motor-waku-n motor-power-n">{t("analysis.motor.firstPlaceRunsOf", { n: power.n })}</span>
      )}
    </>
  );
}

export function MotorVenueStatCells({ row, i, view, generationStart = null, raceDate = null }) {
  const dashed = isPreReplacement(row, generationStart, raceDate);
  const { showFirstPlaceRate, showFinalCount, showChampionshipCount, firstPlaceRates, finalCountRankClass, championshipCountRankClass, venueStatsFailedCell, listPowerIndex } = view;
  return (
    <>
      {showFirstPlaceRate && (
        <FirstPlaceRateCell
          row={row}
          rate={firstPlaceRates[i]}
          failedCell={venueStatsFailedCell}
          dashed={dashed}
        />
      )}
      <td
        className={`rate power-index ${
          POWER_INDEX_TONE_CLASS[
            powerIndexTone(
              listPowerIndex(row).value,
              listPowerIndex(row).n,
              SMALL_SAMPLE_THRESHOLD,
            )
          ] ?? ""
        }`}
      >
        <PowerIndexValue power={listPowerIndex(row)} />
      </td>
      {showFinalCount && (
        <VenueCountCell row={row} value={row.final_count} dashed={dashed} rankClass={finalCountRankClass(i)} view={view} />
      )}
      {showChampionshipCount && (
        <VenueCountCell row={row} value={row.championship_count} dashed={dashed} rankClass={championshipCountRankClass(i)} view={view} />
      )}
    </>
  );
}

export function MotorListRow({ row, i, view, focusedBoat, setDrillDownMotor, onFocusBoat, currentParts, partsBoat, setPartsBoat, explainBoat, setExplainBoat, generationStart = null, raceDate = null }) {
  const { showVenueRank, venueRankCell } = view;
  return (
    <tr
      className={[
        "motor-ranking-row",
        // 他のタブで選んだ艇は、一覧のまま行で示す（ドリルダウンは
        // 自動で開かない。一覧が主役で、初回の表示を変えない。BOA-494 案A）
        // 印は共通の行の形 .ind-selected-row（M 規則3、design-system.md 決まり3）
        row.boat_number === focusedBoat ? "is-focused ind-selected-row" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={() => {
        setDrillDownMotor(row.motor_number);
        // 行を押したら、他のタブにもその艇の選択を引き継ぐ
        onFocusBoat?.(row.boat_number);
      }}
    >
      {/* 枠は表・一覧の正の丸（M 規則4、design-system.md 決まり7。結果タブと同じ）。rr-boat-chip は e2e のセレクタ */}
      <td className="rank">
        <BoatBadge n={row.boat_number} className="rr-boat-chip" />
      </td>
      {/* 選手名の下の行に、出走表の級（A1〜B2）の共通の札。名前の横に置くと列が広がり、横に送る表の
          「‹」1回で左端に戻れなくなる（BOA-742）。名前は span に入れ、名前の照合（e2e）はそこだけを読む */}
      <td>
        <span translate="no">{row.player_name?.replace(/\s+/g, "")}</span>
        <RacerGradeBadge grade={row.grade} />
      </td>
      <MotorNumCell row={row} currentParts={currentParts} partsBoat={partsBoat} setPartsBoat={setPartsBoat} />
      <RateBarCell row={row} i={i} view={view} explainBoat={explainBoat} setExplainBoat={setExplainBoat} />
      {showVenueRank && (
        <td className="motor-venue-rank">
          {venueRankCell(row.motor_number)}
        </td>
      )}
      <MotorPeriodRateCells row={row} view={view} />
      <MotorVenueStatCells row={row} i={i} view={view} generationStart={generationStart} raceDate={raceDate} />
    </tr>
  );
}
