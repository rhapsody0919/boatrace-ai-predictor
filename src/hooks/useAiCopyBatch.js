/**
 * useAiCopyBatch - 「AI用にコピー」の、同じ会場の締切前のレースをまとめてコピー（G1 作り直し 4/5）。
 *
 * 取得は増やさない。レース詳細ページが開いたときに取る「その日の全レースの予想データ」
 * （getPredictions。出走表の選手・結果・中止の状態を含む）を、同じキャッシュから読むだけ。
 * 展示・龍神の集計はレースごとに十数回の取得になるので、まとめては出走表データだけを渡す（呼び出しの数を抑える）。
 */
import { useEffect, useState } from "react";
import { getPredictions } from "../services/predictionQueries2.js";
import { parseRaceId } from "../utils/raceId";
import { isRaceCancelled } from "../utils/raceCancellation";
import { splitRacerName } from "../utils/racerName";
import { aiCopyPageUrl, buildNotes, formatJstDateTime, toMarkdownTable } from "../utils/aiCopyText";
import {
  buildLocalWinRateRow,
  buildMotorRow,
  buildNameRow,
  buildTwoRateRow,
  buildWinRateRow,
} from "./useAiCopyTextRows";

/** その会場の、結果が出ておらず中止でない、選手の入ったレース（番号順）。ボタンを出す条件は 2 つ以上 */
export function selectBatchRaces(races, venueCode) {
  return (races ?? [])
    .filter(
      (r) =>
        r.venueCode === venueCode &&
        (r.players ?? []).length > 0 &&
        !r.result?.finished &&
        !isRaceCancelled(r),
    )
    .sort((a, b) => a.raceNumber - b.raceNumber);
}

// 公式の全角空白の桁揃えは外し、姓と名を半角空白1つで区切る（1レースずつのコピーと同じ整え方）
const sortedPlayers = (race) =>
  [...race.players]
    .sort((a, b) => a.number - b.number)
    .map((p) => (p.name ? { ...p, name: splitRacerName(p.name).join(" ") } : p));

// 出走表データの行だけ（日付の一覧に入っている値。追加の取得が要らない物）
function batchRows(t, players) {
  return [
    buildNameRow(t, players),
    buildWinRateRow(t, players, { rows: null, currentMeet: new Set() }),
    buildLocalWinRateRow(t, players),
    buildTwoRateRow(t, players),
    buildMotorRow(t, { players, analysis: {} }),
  ];
}

/**
 * まとめてコピーの全文。見出し → 前提（日付・コピーした時刻・範囲の断り）→ レースごとの表 → 項目の注記 → 質問の文 → 出典
 * @param {{t: Function, venueName: string, races: object[], raceId: string, lang: string, now: Date}} args
 */
export function buildBatchText({ t, venueName, races, raceId, lang, now }) {
  const first = races[0].raceNumber;
  const last = races[races.length - 1].raceNumber;
  const tables = races.map((race) => {
    const players = sortedPlayers(race);
    const rows = batchRows(t, players);
    return {
      rows,
      text: [
        `## ${t("aiCopy.markdownHeading", { venue: venueName, race: race.raceNumber })}`,
        `- ${t("aiCopy.premiseDeadline")}: ${race.startTime || t("aiCopy.unpublished")}`,
        toMarkdownTable(t, players, rows),
      ].join("\n\n"),
    };
  });
  return [
    `# ${t("aiCopy.batchHeading", { venue: venueName, first, last })}`,
    [
      `- ${t("aiCopy.premiseDate")}: ${parseRaceId(raceId)?.date ?? ""}`,
      `- ${t("aiCopy.premiseAsOf")}: ${t("aiCopy.premiseAsOfValue", { time: formatJstDateTime(now) })}`,
      `- ${t("aiCopy.batchScope")}`,
    ].join("\n"),
    ...tables.map((x) => x.text),
    buildNotes(t, tables[0].rows),
    `${t("aiCopy.promptBatch", { venue: venueName })}\n\n${t("aiCopy.promptDisclaimer")}`,
    t("aiCopy.sourceLine", { url: aiCopyPageUrl(raceId, lang) }),
  ].join("\n\n");
}

/**
 * そのレースの会場の、締切前のレースの一覧。キャッシュ済みの日付の予想データから選ぶ（新しい取得は無い）。
 * 戻り値は { races, failed }。取れていない間は races が null。取得に失敗したときは failed（画面に断りを出す）。
 * ページが開いているレースの会場は必ず日付のデータに入るので、会場のレースが1つも無い応答も失敗に数える
 * （RPC のエラーは空のデータで返るため、fetchFailed だけでは拾えない）
 */
export function useBatchRaces(raceId, venueCode) {
  const date = parseRaceId(raceId)?.date ?? null;
  const [loaded, setLoaded] = useState({ key: null, races: null, failed: false });
  const key = date ? `${date}:${venueCode}` : null;
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    const fail = (reason) => {
      console.error(`[aiCopy] まとめてコピー: ${reason}`);
      if (!cancelled) setLoaded({ key, races: null, failed: true });
    };
    getPredictions(date)
      .then((data) => {
        if (cancelled) return;
        const hasVenue = (data.races ?? []).some((r) => r.venueCode === venueCode);
        if (data.fetchFailed || !hasVenue) return fail("日付の予想データを取れなかった");
        setLoaded({ key, races: selectBatchRaces(data.races, venueCode), failed: false });
      })
      .catch((error) => fail(`取得に失敗: ${error?.message ?? error}`));
    return () => {
      cancelled = true;
    };
  }, [key, date, venueCode]);
  return loaded.key === key ? loaded : { races: null, failed: false };
}
