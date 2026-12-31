/**
 * useAiCopyText - race-ai-copy機能（BOA-194）用フック
 * データ出走表と同じデータソース（useRaceAnalysisData + prediction.allPlayers）から
 * Markdown表＋選択中の分析依頼プロンプトを組み立てて返す。
 * 値の整形はraceIndicators.jsxのbuildIndicatorRowsのrender()と同じロジックを
 * プレーンテキスト向けに書き直したもの（JSXを返すbuildIndicatorRowsはそのまま流用できないため）。
 * 行を作るところまでがこのフックで、文面の組み立て（前提の行・注記・出典など）は
 * 純関数の utils/aiCopyText.js が行う（BOA-770）。
 */
import { useEffect, useState } from "react";
import { getRaceOriginalExhibition } from "../services/raceQueries4.js";
import { useTranslation } from "react-i18next";
import { useRaceAnalysisData } from "./useRaceAnalysisData";
import { useSixBoatCourseStats } from "./useSixBoatCourseStats";
import { useRaceEntryFlyingRows } from "./useRaceEntryFlyingRows";
import { useFlyingRowsFailed } from "./flyingRowsStore.js";
import { useCurrentMeetFlyingBoats } from "./useCurrentMeetFlyingBoats";
import { getAnalogyFacts } from "../services/analogyService.js";
import { getRacerScopedRaceStats } from "../services/racerQueries2.js";
import { getMeetScoreboard } from "../services/meetQueries2.js";
import {
  ORIGINAL_EXHIBITION_ROW_META,
  buildOriginalExhibitionRowBases,
  originalExhibitionKindLabels,
  isExhibitionCourseOutOfRange,
  toNumber,
  translateTechnique,
  translatePartName,
  expectedCourseWinRateText,
} from "../pure/raceIndicatorText.js";
import {
  byBoat,
  buildNameRow,
  buildWinRateRow,
  buildLocalWinRateRow,
  buildTwoRateRow,
  buildMotorRow,
  buildFormRow,
  buildAvgStOfficialRow,
  buildAvgSt30Row,
  buildStRow,
  buildExhibitionStRow,
  buildExhibitionTimeRow,
  buildExhibitionCourseRow,
  buildTodayWeightRow,
  buildTiltRow,
  buildAdjustmentWeightRow,
  buildPartsChangedRow,
  buildPrevResultRow,
  buildExpectedCourseWinRateRow,
  buildTechniqueRow,
} from "./useAiCopyTextRows";
import { AI_COPY_SCOPE, buildResearchSection, entryLines, factsLines, inCautionLines, meetLines } from "./useAiCopyResearchRows";
import { useAiCopyBets, useAiCopyScope } from "./useAiCopyPrefs";
import { AI_COPY_PROMPT_TYPES, getAiCopyPromptText } from "../utils/aiCopyPrompts";
import { fetchLiveOdds } from "../services/liveOddsService.js";
import { AI_COPY_ODDS_SOURCE, buildAiCopyOddsSection } from "../pure/aiCopyOddsText.js";
import { aiCopyPageUrl, buildAiCopyText } from "../utils/aiCopyText";
import { isRaceCancelled } from "../utils/raceCancellation";
import { splitRacerName } from "../utils/racerName";

// courseStats: useSixBoatCourseStats の戻り値。想定コース1着率の行に使う（データ出走表と同じ値、BOA-1296）
function buildRows(
  t,
  players,
  analysis,
  flying,
  raceId,
  originalExhibition,
  courseStats = { status: "error", rows: [] },
) {
  const courseByBoat = new Map(
    (courseStats.status === "ready" ? courseStats.rows : []).map((r) => [
      r.boat,
      r,
    ]),
  );
  const originalRows = buildOriginalExhibitionRowBases(t, originalExhibition);
  const originalKeys = new Set(originalRows.map((r) => r.key));
  const originalLabels = originalExhibitionKindLabels(t,
    (originalExhibition?.kinds ?? []).filter((kind) =>
      originalKeys.has(ORIGINAL_EXHIBITION_ROW_META[kind]?.key),
    ),
  );
  const formByBoat = byBoat(analysis.racerForm);
  const stByBoat = byBoat(analysis.stPredictability);
  const exByBoat = byBoat(analysis.exhibitionTime);
  const maintenanceByBoat = byBoat(analysis.motorMaintenance);
  const techByBoat = byBoat(analysis.techniqueProfile);
  const meetPrevByBoat = byBoat(analysis.meetPrevRun);
  // 出走表と同じ定義から値を作る行（登録簿、ADR-0108）
  const data = { players, analysis };

  const ui = {
    toNumber,
    translateTechnique,
    translatePartName,
    expectedCourseWinRateText,
  };

  return [
    buildNameRow(t, players),
    buildWinRateRow(t, players, flying),
    buildLocalWinRateRow(t, players),
    buildTwoRateRow(t, players),
    buildMotorRow(t, data),
    buildFormRow(t, players, formByBoat),
    buildAvgStOfficialRow(t, data),
    buildAvgSt30Row(t, data),
    buildStRow(t, data),
    buildExhibitionStRow(t, players, stByBoat),
    buildExhibitionTimeRow(t, players, exByBoat),
    // 直前情報表と同じ位置・行生成・値の整形を使う。
    ...originalRows.map((r, i) => ({
      key: r.key,
      label: r.label,
      originalExhibitionLabel: originalLabels[i],
      values: players.map((p) => r.formatValue(p)),
    })),
    ...(isExhibitionCourseOutOfRange(raceId, analysis.motorMaintenance)
      ? []
      : [buildExhibitionCourseRow(t, players, maintenanceByBoat, ui)]),
    buildTodayWeightRow(t, players, maintenanceByBoat, ui),
    buildTiltRow(t, players, maintenanceByBoat, ui),
    buildAdjustmentWeightRow(t, players, maintenanceByBoat, ui),
    buildPartsChangedRow(t, players, maintenanceByBoat, ui),
    buildPrevResultRow(t, players, meetPrevByBoat),
    buildExpectedCourseWinRateRow(t, players, courseByBoat, ui),
    buildTechniqueRow(t, players, techByBoat, ui),
  ];
}

// 展示タイム・展示STのどれかが出ていれば「展示後」とみなす。
// どちらかの取得に失敗したときは分からないので null（「未反映」の行を出さない。取得失敗を
// 展示前と言い切らないため）
function isExhibitionPublished(analysis) {
  const hasValue = (v) => v !== null && v !== undefined;
  const published =
    (analysis.exhibitionTime ?? []).some((r) => hasValue(r.exhibition_time)) ||
    (analysis.stPredictability ?? []).some((r) => hasValue(r.exhibition_st));
  if (published) return true;
  if (analysis.failed?.exhibitionTime || analysis.failed?.stPredictability)
    return null;
  return false;
}

// レース切替時に前レースの値をコピーしない。取得失敗はこの行だけ省き、理由を記録する。
function useOriginalExhibition(raceId) {
  const [fetchedExhibition, setFetchedExhibition] = useState(null);
  useEffect(() => {
    if (!raceId) return undefined;
    let cancelled = false;
    getRaceOriginalExhibition(raceId)
      .then((data) => {
        if (!cancelled) setFetchedExhibition({ raceId, data });
      })
      .catch((err) => {
        console.error("AI用コピーのオリジナル展示取得エラー:", err?.message ?? String(err));
        if (!cancelled) setFetchedExhibition({ raceId, data: null, failed: true });
      });
    return () => { cancelled = true; };
  }, [raceId]);
  return fetchedExhibition?.raceId === raceId
    ? fetchedExhibition.data : null;
}

// 公式の全角空白の桁揃え（全角空白の連続）は外し、姓と名を半角空白1つで区切る。
// 表と展開予測の両方で同じ名前にするため、ここで1回だけ整える
function sortedPlayers(prediction) {
  return [...(prediction?.allPlayers ?? [])]
    .sort((a, b) => a.number - b.number)
    .map((p) =>
      p.name ? { ...p, name: splitRacerName(p.name).join(" ") } : p,
    );
}

// 会場名はvenues.*i18nキー経由で翻訳する（他箇所と同じ既存パターン。
// race?.venueは日本語の生値のため、非ja言語では直接使えない）
function venueLabelOf(t, race, venueCode) {
  return venueCode
    ? t(`venues.${venueCode}`, race?.venue ?? "")
    : (race?.venue ?? "");
}

// 予測側の値を優先し、無ければ race.rawData の値、どちらも無ければ null
function predictionOrRaw(prediction, raw, key) {
  return prediction?.[key] ?? raw[key] ?? null;
}

// 龍神の集計の取得。コピーを押したとき・全文を開いたときだけ呼ぶ（ページを開いただけでは取らない）。
// 画面が使う取得と同じ関数（同じキャッシュ）。各結果は { status: "ready"|"error"|"idle", data }。
// 失敗（error）は節ごと出さずに取れなかったと断る（buildResearchSection）
const settle = (name, promise) =>
  promise.then(
    (data) => ({ status: "ready", data }),
    (error) => {
      console.error(`[aiCopy] 龍神の集計の取得に失敗（${name}）:`, error);
      return { status: "error", data: null };
    },
  );

function fetchResearch({ raceId, venueCode, players }) {
  const racerIds = players.map((p) => p.racerId ?? null);
  const hasMeet = venueCode !== null && venueCode !== undefined;
  return Promise.all([
    settle("facts", getAnalogyFacts(raceId, "exhibition")),
    settle(
      "scoped",
      Promise.all(racerIds.map((id) => (id ? getRacerScopedRaceStats(id) : null))),
    ),
    hasMeet
      ? settle("meet", getMeetScoreboard(raceId, venueCode))
      : Promise.resolve({ status: "idle", data: null }),
  ]).then(([facts, scoped, board]) => ({ facts, scoped, board }));
}

// 「## 龍神レーダーの集計の値」。イン崩れ注意度は、画面のカードと同じく1号艇が欠場でないときだけ。
// hasValues は値の入った節が1つでもあるか（質問文の書き出しに「龍神レーダーの集計」を入れるかの根拠。取れなかっただけなら false）
function buildResearch({ t, raceId, players, prediction, analysis, research }) {
  const { facts, scoped, board } = research;
  const boat1Absent = (analysis.motorMaintenance ?? []).some(
    (r) => r.boat_number === 1 && r.is_absent === true,
  );
  const part = (name, res, toLines) => ({
    name,
    failed: res.status === "error",
    lines: res.status === "ready" ? toLines(res.data) : null,
  });
  const records = (list) =>
    Object.fromEntries(players.map((p, i) => [p.racerId, list[i]]));
  const parts = [
    {
      name: t("inCaution.title"),
      failed: false,
      lines: boat1Absent ? null : inCautionLines(t, prediction?.inCaution ?? null),
    },
    part(t("aiCopy.researchFactsHeading"), facts, (d) =>
      factsLines(t, d, d?.status === "exhibition_ready"),
    ),
    part(t("aiCopy.researchEntryHeading"), scoped, (list) =>
      entryLines(t, players, records(list), raceId),
    ),
    part(t("aiCopy.researchMeetHeading"), board, (b) =>
      meetLines(t, players, b, raceId),
    ),
  ];
  return {
    text: buildResearchSection(t, parts),
    hasValues: parts.some((p) => p.lines),
  };
}

function buildContext({ raceId, race, prediction, venueCode }) {
  const raw = race?.rawData ?? {};
  return {
    date: (raceId ?? "").slice(0, 10),
    startTime: race?.startTime || null,
    raceGrade: predictionOrRaw(prediction, raw, "raceGrade"),
    seriesTitle: race?.seriesTitle ?? null,
    seriesDayLabel: race?.seriesDayLabel ?? null,
    raceStage: predictionOrRaw(prediction, raw, "raceStage"),
    weather: predictionOrRaw(prediction, raw, "weather"),
    venueCode: venueCode ?? null,
  };
}

// 質問の前に置く「結果と払戻金」の節（結果つきでコピーのときだけ）と、質問の文。結果つきは質問も「材料と結果を見比べる」に替わる
function resultAndQuestion(t, { resultParts, research, promptType, question, bets }) {
  return [
    resultParts?.section,
    resultParts ? resultParts.buildPrompt(research) : getAiCopyPromptText(t, promptType, { research, question, bets }),
  ];
}

// 買い目の相談のライブのオッズ。取れなくてもコピーは止めず null を返し、節に「取れなかった」と書く（AI が人気を推測で作らないように）
async function loadAiCopyOdds(raceId, ticket) {
  const src = AI_COPY_ODDS_SOURCE[ticket];
  try {
    const r = await fetchLiveOdds(raceId, src.page);
    return { data: r.data?.[src.key] ?? null, fetchedAt: r.fetchedAt, final: r.final === true };
  } catch (error) {
    console.warn("[aiCopy] オッズを取れず、取れなかったと書いて組む:", error);
    return null;
  }
}

// 買い目の相談（質問の例・結果つきでないとき）は、選んだ券種のライブのオッズも同時に取る（予算の配分に要る、オーナー 2026-12-13）。
// odds が undefined なら文にオッズの節を置かない。null は「取れなかった」の節
const oddsFor = (promptType, opts, raceId, ticket) =>
  promptType === AI_COPY_PROMPT_TYPES.BETS && !opts.question && !opts.resultParts ? loadAiCopyOdds(raceId, ticket) : undefined;

export function useAiCopyText({ raceId, prediction, race, venueCode }) {
  const { t, i18n } = useTranslation();
  // venueCodeを渡さないとDataRaceTable側のuseRaceAnalysisData呼び出しと
  // キャッシュキー・in-flightデデュープが分岐し、同じレースのモーター内訳を
  // 二重に取得してしまう（BOA-265でDataRaceTable側にvenueCodeを追加した際に発覚）
  const analysis = useRaceAnalysisData(raceId, { venueCode });
  const flyingRows = useRaceEntryFlyingRows(raceId);
  const flyingFailed = useFlyingRowsFailed(raceId);
  const currentMeetFlying = useCurrentMeetFlyingBoats(raceId);
  const originalExhibition = useOriginalExhibition(raceId);
  const players = sortedPlayers(prediction);
  // 帯で選んだ渡す範囲（コピー・全文・ページ末尾のボタンで同じ範囲を使う）
  const [scopePref] = useAiCopyScope();
  // 買い目の相談の選び（帯の「変える」の中で選ぶ。コピー・全文で同じ値を使う）
  const [betsPref] = useAiCopyBets();

  const courseStats = useSixBoatCourseStats({ raceDate: raceId?.slice(0, 10), venueCode, players });

  // scope: 渡す範囲の2段。TABLE は出走表データだけ、RYUJIN（既定）は龍神の集計も（帯で選んだ範囲が既定）。
  // research: loadResearch の結果。まだ取っていない（null）ときは龍神の集計の節を入れない。
  // question: 型の質問の代わりに付ける質問（帯の「この質問でコピー」の例）
  // resultParts: 結果つきでコピーの { section, buildPrompt }（components の buildResultParts が組む）。結果と払戻金の節を足し、質問を「材料と結果を見比べる」に替える
  const buildText = (
    promptType,
    { scope = scopePref, research = null, question = null, resultParts, odds } = {},
  ) => {
    if (players.length === 0) return "";
    const lang = i18n.resolvedLanguage;
    const researchSection =
      scope === AI_COPY_SCOPE.RYUJIN && research
        ? buildResearch({ t, raceId, players, prediction, analysis, research })
        : null;
    return buildAiCopyText({
      t,
      heading: t("aiCopy.markdownHeading", {
        venue: venueLabelOf(t, race, venueCode),
        race: race?.raceNumber ?? "",
      }),
      context: buildContext({ raceId, race, prediction, venueCode }),
      players,
      rows: buildRows(
        t,
        players,
        analysis,
        { rows: flyingRows, failed: flyingFailed, currentMeet: currentMeetFlying },
        raceId,
        originalExhibition,
        courseStats,
      ),
      // BOA-822: 展開予測は画面から外したので、コピーにも入れない（turnPrediction を渡さない）
      // 龍神の集計の節は質問文の直前（展開予測の後ろ）に置く。buildAiCopyText の引数を増やさず、質問文の前に足す
      // 書き出しは、集計の値を本当に入れたときだけ「龍神レーダーの集計」と言う
      prompt: [
        researchSection?.text,
        odds === undefined ? null : buildAiCopyOddsSection({ t, ticket: betsPref.ticket, odds }),
        ...resultAndQuestion(t, {
          resultParts,
          research: Boolean(researchSection?.hasValues),
          promptType,
          question,
          bets: betsPref,
        }),
      ]
        .filter(Boolean)
        .join("\n\n"),
      pageUrl: aiCopyPageUrl(raceId, lang),
      now: new Date(),
      exhibitionPublished: isExhibitionPublished(analysis),
    });
  };

  // 龍神の集計を取る（押したとき・全文を開いたときだけ。同じ条件の取得は services のキャッシュを共有する）
  const loadResearch = () => fetchResearch({ raceId, venueCode, players });
  // コピー用: 集計を取ってから全文を組む（集計は取れなくても節で断って組む）
  const buildTextWithResearch = async (promptType, opts = {}) => {
    const [research, odds] = await Promise.all([loadResearch(), oddsFor(promptType, opts, raceId, betsPref.ticket)]);
    return buildText(promptType, { ...opts, research, odds });
  };

  // analysisは複数クエリの並列取得（30分TTLキャッシュ）で、DataRaceTableと
  // 同じソースを共有する。読み込み未完了のままコピーすると本来値が有る行まで
  // 「—」として出力されうるため、読み込み完了までボタン自体を出さない。
  // 中止確定のレースは分析する対象が無いので出さない（BOA-424。呼び出し側の
  // PredictionPanel でも隠しているが、別の画面から使われたときの保険）
  return {
    buildText,
    loadResearch,
    buildTextWithResearch,
    // 展示が出たか（true/false。取得に失敗して分からないときは null）。帯の「展示前」「展示を反映」の札に使う
    exhibitionPublished: isExhibitionPublished(analysis),
    // F・L の読みが終わるまで押せない（F なしの文面を渡さない）。失敗は文面に書いてコピーできる
    copyPending: !flyingFailed && flyingRows === null,
    isReady:
      players.length > 0 &&
      !analysis.loading &&
      courseStats.status !== "loading" &&
      !isRaceCancelled(prediction),
  };
}

// 行の組み立ては verify-ai-copy-text.js が直に呼ぶ（画面からは useAiCopyText を通す）。
// 別名にするのは、本文に `export { buildRows }` を足して組む旧い verify と名前が二重にならないため
export { buildRows as buildAiCopyRows };
