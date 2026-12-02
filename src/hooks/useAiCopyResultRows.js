/**
 * 「AI用にコピー」の、結果つきのコピー（G1 作り直し 5/5）の「## 結果と払戻金」の節。
 * レース詳細ページが既に持つ結果（prediction.result）だけから組む。新しい取得はしない
 * （結果タブの着順・決まり手・払戻金と同じ値。スタートの記号の取得を待たないので、返還艇は refundBoats で外す）。
 */
import { derivePayoutInfo } from "../components/race/raceResultPayoutInfo";
import { PAYOUT_STATUS, RACE_OUTCOME, getRaceOutcomeState, getRefundBoats, isBoatRefunded } from "../utils/raceOutcome";
import { translateTechnique } from "../pure/raceIndicatorText.js";

const boatLabel = (t, boat, nameByBoat) => {
  const name = nameByBoat.get(boat);
  const n = t("analysis.boatN", { n: boat });
  return name ? `${n} ${name}` : n;
};

// 払戻の1行。不成立・特払・金額なしは、金額の代わりにその旨を書く
function payoutLine(t, row) {
  const type = t(`result.payoutType.${row.typeKey}`);
  if (row.status === PAYOUT_STATUS.NO_RACE) return `- ${type}: ${t("result.payoutNoRace")}`;
  const combo = row.status === PAYOUT_STATUS.SPECIAL ? t("result.payoutSpecial") : row.boats.join(row.separator);
  const amount = typeof row.amount === "number" ? ` ¥${row.amount.toLocaleString("en-US")}` : " —";
  const popularity = row.popularity ? ` (${t("result.popularity", { rank: row.popularity })})` : "";
  return `- ${type}: ${combo}${amount}${popularity}`;
}

/**
 * 結果の節（Markdown）。結果が確定していない・中止のレースは null
 * @param {Function} t
 * @param {{result: object|null|undefined, players: {number: number, name?: string}[]}} args
 */
export function buildResultSection(t, { result, players }) {
  if (!result?.finished || result.isCancelled) return null;
  const nameByBoat = new Map(players.map((p) => [p.number, p.name]));
  const outcome = getRaceOutcomeState(result);
  const lines = [`## ${t("aiCopy.resultHeading")}`];

  if (outcome === RACE_OUTCOME.NO_RACE) {
    lines.push(`- ${t("result.noRace.title")}`);
  } else {
    // 着順は rank1〜rank6 の並び。返還艇は着順に入れない（結果タブと同じ）
    const order = [1, 2, 3, 4, 5, 6]
      .map((position) => ({ position, boat: result[`rank${position}`] }))
      .filter((row) => row.boat && !isBoatRefunded(result, row.boat))
      .map(({ position, boat }) => `${t(`result.rank${position}`)} ${boatLabel(t, boat, nameByBoat)}`);
    if (order.length > 0) lines.push(`- ${t("aiCopy.resultOrderLabel")}: ${order.join(" / ")}`);
    const refunds = getRefundBoats(result);
    if (refunds.length > 0)
      lines.push(`- ${t("result.refundTag")}: ${refunds.map((b) => t("analysis.boatN", { n: b })).join(", ")}`);
    if (result.winningTechnique)
      lines.push(`- ${t("result.winningTechniqueLabel", { technique: translateTechnique(t, result.winningTechnique) })}`);
  }

  const boatsInRace = players.length ? players.map((p) => p.number) : [1, 2, 3, 4, 5, 6];
  const { payoutRowsToShow } = derivePayoutInfo({ result, outcome, startTimings: null, boatsInRace, finalOdds: null });
  if (payoutRowsToShow?.length > 0) {
    lines.push(`- ${t("aiCopy.resultPayoutLabel")}:`, ...payoutRowsToShow.map((row) => `  ${payoutLine(t, row)}`));
  }
  return lines.join("\n");
}

/**
 * 結果つきのコピーの、結果の節と質問の文（型の選択には入れない。結果が確定したレースの専用のボタンから付く）。
 * 質問は材料と結果を見比べさせ、予想・結果の原因の断定はさせない。末尾の断りは他の型と同じ。
 * 結果が無い（確定前・中止）ときは null
 * @param {{research: boolean}} args research: 龍神の集計を入れたか（書き出しに「龍神レーダーの集計」を入れるかの根拠）
 */
export function buildResultParts(t, { result, players, research }) {
  const section = buildResultSection(t, { result, players });
  if (!section) return null;
  const lead = t(research ? "aiCopy.promptLeadResult" : "aiCopy.promptLeadResultTable");
  return { section, prompt: `${t("aiCopy.promptResult", { lead })}\n\n${t("aiCopy.promptDisclaimer")}` };
}
