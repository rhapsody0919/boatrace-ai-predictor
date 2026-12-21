/**
 * 会場別ルールマッチングサービス
 *
 * ルール定義（15会場・34ルール）と判定関数は src/config/venueRules.js が唯一の正本（BOA-567）。
 * 管理画面の運用成績（全体・ルール別・週別）は RPC get_admin_rule_performance に移した
 * （src/services/adminRulePerformance.js）。会場別タブのカードも同じ取得の会場別合計から出す（BOA-574）。
 */

import { supabase } from "./supabaseClient";
import { addDaysIso } from "../pure/racerHistoryWindow.js";
import {
  VENUE_RULES_BY_VENUE as VENUE_RULES,
  VENUE_NAMES,
  ruleMatches,
} from "../config/venueRules.js";

// ========================================
// 公開関数
// ========================================

/**
 * 予測に対してマッチするルールを取得
 * @param {Object} prediction - 予測データ
 * @param {string} venueCode - 会場コード（2桁の文字列）
 * @param {number} raceNo - レース番号（1-12）
 * @returns {Array} マッチしたルールの配列
 */
export function getMatchingRules(prediction, venueCode, raceNo) {
  const rules = VENUE_RULES[venueCode];
  if (!rules) return [];

  const top3 = prediction.top3 || [
    prediction.topPick,
    prediction.top2nd,
    prediction.top3rd,
  ];
  const normalized = { ...prediction, top3 };

  const matchedRules = rules
    .filter((rule) => ruleMatches(rule, normalized, venueCode, raceNo))
    .map((rule) => ({
      id: rule.id,
      patternName: rule.patternName,
      description: rule.description,
      betType: rule.betType,
      stats: rule.stats,
      reliability: rule.reliability,
    }));

  // 回収率順にソート（高い順）
  matchedRules.sort((a, b) => b.stats.recovery - a.stats.recovery);

  return matchedRules;
}

/**
 * 賭け方の日本語名を取得
 */
export function getBetTypeName(betType) {
  // ⚠️ 命名注意: DB列名と英語名が逆転（歴史的経緯）
  //   trio → 実態: 3連複, trifecta → 実態: 3連単
  const names = {
    trio: "3連複",
    trifecta: "3連単",
    exacta: "3連単",
    win: "単勝",
    place: "複勝",
  };
  return names[betType] || betType;
}

/**
 * 信頼性レベルの日本語名を取得
 */
export function getReliabilityName(reliability) {
  const names = {
    highest: "最高",
    high: "高",
    medium: "中",
    low: "低",
  };
  return names[reliability] || reliability;
}

/**
 * 会場名を取得
 */
export function getVenueName(venueCode) {
  return VENUE_NAMES[venueCode] || `会場${venueCode}`;
}

/**
 * 今日のルールマッチレースを取得
 * @param {string} date - 日付（YYYY-MM-DD形式）
 * @returns {Promise<Array>} マッチしたレースの配列
 */
export async function getTodaysMatchingRaces(date) {
  if (!supabase) {
    console.warn("Supabaseが設定されていません");
    return [];
  }

  const predictions = await fetchStandardPredictions(date);

  if (!predictions || predictions.length === 0) {
    return [];
  }

  const raceIds = predictions.map((p) => p.race_id);
  const resultsMap = await fetchResultsMap(raceIds);
  const racesMap = await fetchRacesMap(raceIds);

  // ルールマッチング
  const matchedRaces = buildMatchedRaces(predictions, resultsMap, racesMap);

  // レース番号順にソート
  matchedRaces.sort(compareVenueRace);

  return matchedRaces;
}

async function fetchStandardPredictions(date) {
  // 予測データを取得（standardモデルのみ）
  const { data: predictions } = await supabase
    .from("predictions")
    .select(
      "race_id, model_id, confidence, top_pick, top_2nd, top_3rd, predicted_at",
    )
    .gte("race_id", date)
    .lt("race_id", addDaysIso(date, 1))
    .eq("model_id", "standard");
  return predictions;
}

function indexByRaceId(rows) {
  const map = {};
  if (rows) {
    rows.forEach((r) => {
      map[r.race_id] = r;
    });
  }
  return map;
}

async function fetchResultsMap(raceIds) {
  // 結果データを取得
  const { data: results } = await supabase
    .from("race_results")
    .select(
      "race_id, rank1, rank2, rank3, payout_win, payout_place_1, payout_place_2, payout_trifecta, payout_trio",
    )
    .in("race_id", raceIds);

  return indexByRaceId(results);
}

async function fetchRacesMap(raceIds) {
  // レース情報を取得（締切時刻）
  const { data: races } = await supabase
    .from("races")
    .select("race_id, start_time")
    .in("race_id", raceIds);

  return indexByRaceId(races);
}

function buildMatchedRaces(predictions, resultsMap, racesMap) {
  const matchedRaces = [];

  for (const pred of predictions) {
    // race_id形式: YYYY-MM-DD-XX-RR (XX=会場コード, RR=レース番号)
    const parts = pred.race_id.split("-");
    const venueCode = parts[3];
    const raceNo = parseInt(parts[4]);

    // 予測データをフロントエンド形式に変換
    const prediction = {
      confidence: pred.confidence,
      topPick: pred.top_pick,
      top3: [pred.top_pick, pred.top_2nd, pred.top_3rd],
    };

    const rules = getMatchingRules(prediction, venueCode, raceNo);

    if (rules.length > 0) {
      const result = resultsMap[pred.race_id];
      const raceInfo = racesMap[pred.race_id];

      matchedRaces.push(
        buildMatchedRace(
          pred,
          venueCode,
          raceNo,
          prediction,
          rules,
          result,
          raceInfo,
        ),
      );
    }
  }

  return matchedRaces;
}

function buildMatchedRace(
  pred,
  venueCode,
  raceNo,
  prediction,
  rules,
  result,
  raceInfo,
) {
  const hitInfo = judgeHitInfo(rules, prediction, result);

  return {
    raceId: pred.race_id,
    venueCode,
    venueName: getVenueName(venueCode),
    raceNo,
    startTime: raceInfo?.start_time || null,
    prediction,
    rules,
    result: formatFinishedResult(result),
    hitInfo,
  };
}

function formatFinishedResult(result) {
  return result
    ? {
        finished: true,
        rank1: result.rank1,
        rank2: result.rank2,
        rank3: result.rank3,
        payout_trifecta: result.payout_trifecta,
        payout_trio: result.payout_trio,
        payout_win: result.payout_win,
        payout_place_1: result.payout_place_1,
        payout_place_2: result.payout_place_2,
      }
    : null;
}

function judgeHitInfo(rules, prediction, result) {
  // 的中判定
  let hitInfo = null;
  if (result) {
    const predSorted = [...prediction.top3].sort((a, b) => a - b).join("-");
    const resultSorted = [result.rank1, result.rank2, result.rank3]
      .sort((a, b) => a - b)
      .join("-");

    for (const rule of rules) {
      const payout = hitPayout(
        rule,
        prediction,
        result,
        predSorted,
        resultSorted,
      );
      if (payout !== null) {
        hitInfo = { hit: true, payout };
        break;
      }
    }

    if (!hitInfo) {
      hitInfo = { hit: false, payout: 0 };
    }
  }
  return hitInfo;
}

// 的中なら払戻額、外れ（または対象外の賭け方）なら null
function hitPayout(rule, prediction, result, predSorted, resultSorted) {
  if (rule.betType === "trio") {
    // 3連複: 順不同で3艇を当てる（payout_trifecta）
    const isHit = predSorted === resultSorted;
    if (isHit) {
      return result.payout_trifecta || 0;
    }
  } else if (rule.betType === "exacta") {
    // 3連単: 順序通りで3艇を当てる（payout_trio）
    const predExact = prediction.top3.join("-");
    const resultExact = `${result.rank1}-${result.rank2}-${result.rank3}`;
    const isHit = predExact === resultExact;
    if (isHit) {
      return result.payout_trio || 0;
    }
  } else if (rule.betType === "win") {
    const isHit = prediction.topPick === result.rank1;
    if (isHit) {
      return result.payout_win || 0;
    }
  } else if (rule.betType === "place") {
    return placePayout(prediction, result);
  }
  return null;
}

function placePayout(prediction, result) {
  const isHit =
    prediction.topPick === result.rank1 || prediction.topPick === result.rank2;
  if (isHit) {
    const payout =
      prediction.topPick === result.rank1
        ? result.payout_place_1 || 0
        : result.payout_place_2 || 0;
    return payout;
  }
  return null;
}

function compareVenueRace(a, b) {
  if (a.venueCode !== b.venueCode) {
    return a.venueCode.localeCompare(b.venueCode);
  }
  return a.raceNo - b.raceNo;
}

/**
 * ルールが登録されている会場のリストを取得
 */
export function getAvailableVenues() {
  return Object.keys(VENUE_RULES).map((code) => ({
    code,
    name: VENUE_NAMES[code],
  }));
}
