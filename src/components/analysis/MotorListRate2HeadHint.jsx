/** モーターの一覧の2連率の見出しの「?」と、その頭の「集計期間: …」の文（MotorConditionListRow.jsx の大きさの線のため分けた） */
import { useTranslation } from "react-i18next";
import TermHintButton from "../race/TermHintButton";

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
    rate2:
      t(firstMeet ? "analysis.motor.listPeriodRate2Fresh" : "analysis.motor.listPeriodRate2Official") +
      // 一覧のマスに「N走中」が出ているときだけ、その読み方を続ける（マスの長い文を「?」へ移した。オーナー 2026-12-12）
      (cols.hasPriorRuns ? t("analysis.motor.freshPriorRunsHint") : ""),
    power: listPeriodPower(t, cols),
    // 3連率: 最初の節は全艇が自前の値（motorRate3View。2連率の文と同じ書き方）、過去レースは2連率と同じ公式の累計、当日のレースは機力指数と同じ再計算（recalcMotorRows の actual_rate3）。
    // 前検は節の前検日の値で節の中では変わらない（fetchPretestByRacer）。列があるときだけ書く
    rate3: t(
      cols.firstMeet
        ? "analysis.motor.listPeriodRate3Fresh"
        : cols.officialMode
          ? "analysis.motor.listPeriodRate3Official"
          : "analysis.motor.listPeriodRate3Recalc",
    ),
    pretest: cols.hasPretest ? t("analysis.motor.listPeriodPretest") : "",
    venue: venue ?? "",
  }).trim();
}

// 2連率の見出しの「?」（表に1つ）。1着率の列があるときは期間の断りの文つきのキー
export default function Rate2HeadHint(cols) {
  const { t } = useTranslation();
  return (
    <TermHintButton
      termKey={cols.showFirstPlaceRate ? "motorOfficialRate2GapFirstRate" : "motorOfficialRate2Gap"}
      period={listPeriod(t, cols)}
    />
  );
}
