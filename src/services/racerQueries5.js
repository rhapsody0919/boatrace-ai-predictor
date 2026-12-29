// src/services/racerService.js から字のまま移した（領域: racer、RA40 BOA-1673）。
// モーターの部分（getRacerCurrentMotorStatus）は領域の向きの規則（domain-direct）で motorQueries7.js へ分けた
/**
 * 選手個別ページ用データ取得サービス
 *
 * racer_profiles・race_entries・racer_news を racer_id で結合して取得する。
 * 級別は racer_profiles.grade_at_scrape ではなく race_entries の最新出走時点の値を使う
 * （docs/adr/0023-racer-grade-freshness.md）。
 */
import { supabase } from "./supabaseClient.js";
import {
  getAllRacersLite,
  getRacerAggregatedStats,
  getRacerAllPeriodStats as fetchRacerAllPeriodStats,
  getRacerFormSummary,
  getRacerFormTrend,
  getRacerLatestRow,
  getRacerOfficialAvgSt,
  getRacerTechniqueProfile,
} from "./racerQueries.js";
import { getRacerVenueStats } from "./racerQueries2.js";
import {
  getExhibitionTimeTrend,
  getRacerBoatReturnRate,
} from "./racerQueries3.js";
import { parseRaceId } from "../utils/raceId.js";
import { errorMessageOf } from "../utils/errorMessage.js";
import { makeRacer } from "../pure/racerModel.js";
import { latestRegistrationPeriod, parseRegistrationPeriod, rookieYearOf } from "../pure/rookieYear.js";
import { getTodayJST } from "../utils/dateUtils.js";

async function getRacerProfile(racerId) {
  if (!supabase) return null;
  const { data } = await supabase
    .from("racer_profiles")
    .select(
      "racer_id, name, name_kana, birth_date, height_cm, weight_kg, blood_type, branch, hometown, registration_period",
    )
    .eq("racer_id", racerId)
    .maybeSingle();
  // 不変条件の破れ（RangeError）は呼び手（RacerProfileData.js）の catch で取得失敗と同じ扱い（1回取り直して失敗の画面）
  return data ? makeRacer(data) : null;
}

// 最新の出走の級と開催日。開催日はインデックス判定（src/utils/racerIndexPolicy.js）に使う
async function getLatestEntry(racerId) {
  if (!supabase) return { grade: null, raceDate: null };
  const data = await getRacerLatestRow(racerId);
  return {
    grade: data?.grade ?? null,
    raceDate: data?.race_id ? (parseRaceId(data.race_id)?.date ?? null) : null,
  };
}

async function getRacerNews(racerId) {
  if (!supabase) return [];
  const { data } = await supabase
    .from("racer_news")
    .select(
      "id, title, summary, source_url, source_name, published_at, created_at",
    )
    .eq("racer_id", racerId)
    .order("created_at", { ascending: false });
  return data ?? [];
}

// partial のとき、名前・成績の表示に要らない取得は1回取り直し、落ちても投げずに failed を返す（「データなし」にしない）
async function settle(label, load, partial) {
  if (!partial) return { value: await load(), failed: false };
  try {
    return { value: await load().catch(() => load()), failed: false };
  } catch (err) {
    console.error(`選手ページの${label}の取得エラー:`, errorMessageOf(err));
    return { value: null, failed: true };
  }
}

/**
 * 選手個別ページの表示に必要なデータを一括取得する
 * タイトル・メタ情報に関わるprofile/grade/newsのみを対象にする。
 * 成績・調子セクション（getRacerStats）は表示をブロックしないよう別経路で取得する
 * プロフィールの失敗は常に投げる。最新の出走・ニュースの失敗は、partial のときだけ latestFailed・newsFailed にして返す
 * @param {number|string} racerId
 * onProfile は、プロフィールが届いた時点で1回呼ぶ（最新の出走・ニュースを待たずに名前と成績を出すため）。選手がいないときは呼ばない
 * @param {{ partial?: boolean, onProfile?: (profile: object) => void }} [options]
 * @returns {Promise<{ profile: object|null, grade: string|null, latestRaceDate: string|null, news: object[], latestFailed: boolean, newsFailed: boolean }>}
 */
export async function getRacerPageData(racerId, { partial = false, onProfile } = {}) {
  const [profile, latest, news] = await Promise.all([
    getRacerProfile(racerId).then((row) => {
      if (row) onProfile?.(row);
      return row;
    }),
    settle("最新の出走", () => getLatestEntry(racerId), partial),
    settle("ニュース", () => getRacerNews(racerId), partial),
  ]);
  return {
    profile,
    grade: latest.value?.grade ?? null,
    latestRaceDate: latest.value?.raceDate ?? null,
    news: news.value ?? [],
    latestFailed: latest.failed,
    newsFailed: news.failed,
  };
}

/**
 * 選手ページの公式の期別成績（racer_period_stats の全期）。成績・調子とは別に取り、表示をブロックしない
 * @param {number|string} racerId
 */
export function getRacerAllPeriodStats(racerId) {
  return fetchRacerAllPeriodStats(racerId);
}

/**
 * 選手個別ページの成績・調子セクション用データを取得する。投げない: 落ちた取得は1回取り直し、それでもだめなら
 * 値を null にしてキーを failed に入れる（「データなし」にしない）。onOthers は調子以外がそろった時点で1回呼ぶ
 * @param {number|string} racerId
 * @param {{ onOthers?: (stats: object) => void }} [options]
 * @returns {Promise<{ formSummary: object|null, formTrend: object|null, techniqueProfile: object|null, aggregatedStats: object|null, exhibitionTimeTrend: object|null, boatReturnRate: object[]|null, venueStats: object[]|null, officialAvgSt: {period: object|null, avgSt: number|null}|null, failed: string[], formPending?: boolean }>}
 */
export async function getRacerStats(racerId, { onOthers } = {}) {
  const loaders = {
    formTrend: () => getRacerFormTrend(racerId),
    techniqueProfile: () => getRacerTechniqueProfile(racerId),
    aggregatedStats: () => getRacerAggregatedStats(racerId),
    exhibitionTimeTrend: () => getExhibitionTimeTrend(racerId),
    boatReturnRate: () => getRacerBoatReturnRate(racerId),
    venueStats: () => getRacerVenueStats(racerId),
    // 平均ST（公式）: 今日の公式の出走表と同じ期の値（BOA-815）
    officialAvgSt: () => getRacerOfficialAvgSt(racerId, getTodayJST()),
  };
  const toStats = (parts) => ({
    ...Object.fromEntries(parts.map(([key, part]) => [key, part.value])),
    failed: parts.filter(([, part]) => part.failed).map(([key]) => key),
  });
  // 調子は最新の1走の読みに依るので別に待つ。遅くても失敗しても、ほかの節を引きずらない
  const form = settle("調子", () => getRacerFormSummary(racerId), true);
  const others = await Promise.all(
    Object.entries(loaders).map(async ([key, load]) => [key, await settle(`成績（${key}）`, load, true)]),
  );
  onOthers?.({ ...toStats(others), formSummary: null, formPending: true });
  return toStats([...others, ["formSummary", await form]]);
}

/**
 * 新人の札（1年目・2年目）の材料: 登録番号 → {year: 1|2, period} の Map。札を出さない選手（4期以上前・期が取れない・一覧に行が無い）は入れない。
 * 公式の登録期（racer_profiles.registration_period）と、全選手の期の最大値（最新の期）から決める（判定は src/pure/rookieYear.js、オーナー 2026-12-17）。
 * 全選手の一覧は検索用に24時間キャッシュされる getAllRacersLite を使う。新しい期の行はプロフィールの取り込みが回るまで入らないので、
 * 期が替わった直後は最新の期が1期古いままで、札が1期ぶん長く出ることがある。取得に失敗したら投げる（呼び手が札を出さずに記録する）。
 * @param {Array<number|string>} racerIds 登録番号
 * @returns {Promise<Map<string, {year: 1|2, period: number}>>} キーは String(登録番号)
 */
export async function getRookieYearsByRacer(racerIds) {
  const racers = await getAllRacersLite();
  const latest = latestRegistrationPeriod(racers.map((r) => r.registration_period));
  const want = new Set(racerIds.map(String));
  const out = new Map();
  for (const r of racers) {
    if (!want.has(String(r.racer_id))) continue;
    const year = rookieYearOf(r.registration_period, latest);
    if (year !== null) out.set(String(r.racer_id), { year, period: parseRegistrationPeriod(r.registration_period) });
  }
  return out;
}

/** 選手ページの新人の札: 1人分。札を出さないときは null */
export async function getRacerRookieYear(racerId) {
  return (await getRookieYearsByRacer([racerId])).get(String(racerId)) ?? null;
}

/** 地元の札の材料: 登録番号 → 所属支部（支部が無い選手は入れない）。全選手の一覧（24時間キャッシュ）から取る */
export async function getRacerBranches(racerIds) {
  const want = new Set(racerIds.map(String));
  const out = new Map();
  for (const r of await getAllRacersLite()) {
    if (want.has(String(r.racer_id)) && r.branch) out.set(String(r.racer_id), r.branch);
  }
  return out;
}
