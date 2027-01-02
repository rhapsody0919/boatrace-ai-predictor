// src/services/supabaseDataService.js から scripts/maintenance/split-data-layer.mjs で字のまま移した（領域: venue）。
// 本体の字下げは元のまま。手で直すときは普通の関数として直してよい

import { supabase } from "./supabaseClient.js";
import { fetchAllByIn, isPermissionDeniedError, requireRows, withCache } from "./core.js";
import { buildOutcomeBoard, buildTechniqueBoard } from "../pure/allVenuesBoard.js";

/**
 * 逃げシミュレーション（この会場で1コースが逃げたときの2着コース分布）を
 * 取得する（phase a FR-6、ADR-0068）。会場別・5行だけ。
 *
 * 既存の getNigeOutcomeDistribution（027、艇番基準・90日・3連単粒度）とは
 * 粒度も期間も違う別物（あちらはBOA-158の「逃げ成功時分布」タブが使用中）。
 */
export function getNigeSimulation(venueCode) {
    return withCache(`nige-simulation-v1-${venueCode}`, async () => {
      if (!supabase) {
        throw new Error("Supabase client not initialized");
      }
      try {
        const { data } = await supabase
          .from("nige_second_by_course")
          .select(
            "venue_code, second_course, window_start, window_end, window_days, total_races, nige_races, second_count, second_rate, exacta_rate",
          )
          .eq("venue_code", venueCode)
          .order("second_course");
        return data ?? [];
      } catch (error) {
        if (isPermissionDeniedError(error)) {
          return { state: "forbidden", rows: [], fetchFailed: true };
        }
        throw error;
      }
    });
  }

/**
 * 逃げ成功時（winning_technique='逃げ'）の複勝分布を取得する（BOA-158）
 * 既存のgetOutcomeDistributionと対になるが、テーブル・集計とも分離されている
 */
export function getNigeOutcomeDistribution(venueCode) {
    return withCache(`nige-outcome-distribution-${venueCode}`, async () => {
      if (!supabase) {
        console.error("Supabase client not initialized");
        return {
          venue_code: venueCode,
          venue_name: "",
          total_races: 0,
          last_updated: null,
          data: {},
        };
      }

      const { data } = await supabase
        .from("nige_outcome_distribution")
        .select("*")
        .eq("venue_code", venueCode)
        .order("first_boat")
        .order("count_90days", { ascending: false });

      if (!data || data.length === 0) {
        return {
          venue_code: venueCode,
          venue_name: "",
          total_races: 0,
          last_updated: null,
          data: {},
        };
      }

      const outcomesData = {};
      let totalRaces = 0;
      let lastUpdated = null;

      data.forEach((row) => {
        const firstBoat = row.first_boat;
        if (!outcomesData[firstBoat]) {
          outcomesData[firstBoat] = [];
        }

        outcomesData[firstBoat].push({
          second_boat: row.second_boat,
          third_boat: row.third_boat,
          count: row.count_90days,
          probability: row.probability,
          avg_payout: row.avg_payout,
        });

        if (!totalRaces) {
          totalRaces = row.total_races;
          lastUpdated = row.last_updated;
        }
      });

      const VENUE_NAMES = {
        1: "桐生",
        2: "戸田",
        3: "江戸川",
        4: "平和島",
        5: "多摩川",
        6: "浜名湖",
        7: "蒲郡",
        8: "常滑",
        9: "津",
        10: "三国",
        11: "びわこ",
        12: "住之江",
        13: "尼崎",
        14: "鳴門",
        15: "丸亀",
        16: "児島",
        17: "宮島",
        18: "徳山",
        19: "下関",
        20: "若松",
        21: "芦屋",
        22: "福岡",
        23: "唐津",
        24: "大村",
      };

      return {
        venue_code: venueCode,
        venue_name: VENUE_NAMES[venueCode] || "",
        total_races: totalRaces,
        last_updated: lastUpdated,
        data: outcomesData,
      };
    });
  }

/**
 * 会場別・枠番別の展示タイム最速実績（回数/確率、最速時の1着率）を取得する（BOA-160）
 * 日次バッチ（scripts/daily/update-exhibition-time-top-stats.js）で事前集計したテーブルを参照する
 */
export function getExhibitionTimeTopStats(venueCode) {
    return withCache(`exhibition-time-top-stats-${venueCode}`, async () => {
      if (!supabase) {
        console.error("Supabase client not initialized");
        return { venue_code: venueCode, last_updated: null, data: [] };
      }

      const { data } = await supabase
        .from("exhibition_time_top_stats")
        .select("*")
        .eq("venue_code", venueCode)
        .order("boat_number");

      return {
        venue_code: venueCode,
        last_updated: data?.[0]?.last_updated ?? null,
        data: data ?? [],
      };
    });
  }

/**
 * 指定会場の「グレード×艇番」横断統計を取得する（BOA-263）
 * scripts/daily/calculate-venue-grade-stats.jsが日次バッチで事前集計した
 * venue_grade_boat_statsテーブルを読むだけ（全会場横断のためライブ集計はしない。
 * BOA-267のコードレビューで指摘された「全会場集計は必ずバッチ事前集計する」
 * という既存規約に最初から従っている）。boat_number=0はレース全体（艇番非依存）
 * の集計行を表すセンチネル値
 */
export function getVenueGradeBoatStats(venueCode) {
    return withCache(`venue-grade-boat-stats-${venueCode}`, async () => {
      if (!supabase) {
        console.error("Supabase client not initialized");
        return [];
      }
      const { data } = await supabase
        .from("venue_grade_boat_stats")
        .select(
          "race_grade, boat_number, race_count, wins, top2, top3, technique_breakdown, manshu_count, payout_count, payout_trio_sum",
        )
        .eq("venue_code", venueCode);
      return data ?? [];
    });
  }

/**
 * 会場×グレード統計データを保持する全会場のコード一覧を取得する（BOA-263）
 * venue_grade_boat_statsに1件でも行がある会場のみを選択肢として提示するため
 */
export function getVenuesWithGradeStats() {
    return withCache("venues-with-grade-stats", async () => {
      if (!supabase) return [];
      const { data } = await supabase
        .from("venue_grade_boat_stats")
        .select("venue_code");
      return [...new Set((data ?? []).map((r) => r.venue_code))].sort(
        (a, b) => a - b,
      );
    });
  }

/**
 * 全国の逃し率の基準の材料（逃し率のカード、オーナー 2026-11-25）。venue_course_technique_baseline の
 * グレードを問わない行（race_grade='ALL'）の、指定コースの会場ごとの行（24行）。合わせ方は src/pure/nigashiStats.js
 */
export function getNigashiBaselineRows(course) {
  return withCache(`nigashi-baseline-v1-${course}`, async () => {
    if (!supabase) {
      throw new Error("Supabase client not initialized");
    }
    const { data } = await supabase
      .from("venue_course_technique_baseline")
      .select("venue_code, runs, nigashi_rate, window_start, window_end")
      .eq("race_grade", "ALL")
      .eq("course", course);
    return data ?? [];
  });
}

// 全国・全場の表（候補④、docs/design/wt-all-venues-board/spec.md）。24会場がそろって件数の和が合うときだけキャッシュする
// （書き手は会場ごとに消してから入れ直すので、書き直しの最中に読んだ欠けた結果を30分残さない）
const completeBoard = (board) =>
  board.venues.every((v) => v.status === "ok" || v.status === "stale");

/**
 * 全会場の出目（outcome_distribution、直近90日）を全件読み、全国・全場の表の形にする（src/pure/allVenuesBoard.js）。
 * 約2,400行なので並びを決めてから .range() の輪で読む（並びが無いとページの境目で行が重なる・欠ける）
 */
export function getAllVenuesOutcomeBoard() {
  return withCache(
    "all-venues-outcome-board-v1",
    async () => {
      if (!supabase) throw new Error("Supabase client not initialized");
      const rows = [];
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const { data } = await supabase
          .from("outcome_distribution")
          .select("venue_code, first_boat, second_boat, third_boat, count_90days, total_races, last_updated")
          .order("venue_code")
          .order("first_boat")
          .order("second_boat")
          .order("third_boat")
          .range(from, from + pageSize - 1);
        rows.push(...(data ?? []));
        if (!data || data.length < pageSize) break;
      }
      return buildOutcomeBoard(rows);
    },
    undefined,
    completeBoard,
  );
}

/**
 * 全会場の決まり手（venue_technique_period_stats の period_days の行）を、全国・全場の表の形にする。
 * 既定は直近1年（definition-unify Q2、E-25）。90日では差し・抜き等の会場の順位を言えない（stat-findings 87・89）。
 * 思考アシストの会場の特徴シート（VenueSheet の rate365）と同じ窓。
 * periodDays=90 は枠別情報の決まり手傾向（直近90日）の全国の線に使う（M2、オーナー承認 2026-12-11）。
 * 1期間は 24会場×決まり手で約150行なので、1000行の切り捨てにかからない。
 * order は決まり手の列の順（src/utils/techniqueColors.js の OFFICIAL_TECHNIQUE_ORDER）
 */
export function getAllVenuesTechniqueBoard(order, periodDays = 365) {
  return withCache(
    `all-venues-technique-board-v2-${periodDays}`,
    async () => {
      if (!supabase) throw new Error("Supabase client not initialized");
      const { data } = await supabase
        .from("venue_technique_period_stats")
        .select("venue_code, winning_technique, race_count, total_races, period_to")
        .eq("period_days", periodDays)
        .order("venue_code")
        .order("winning_technique");
      return buildTechniqueBoard(data ?? [], order);
    },
    undefined,
    (board) => board.venues.every((v) => v.status === "ok"),
  );
}

/**
 * 潮位表（気象庁の推算）の地点の、その日から2日分の行（tide_station_daily、224。anon は SELECT だけ）。
 * 会場ページ「潮と成績」の「今日の潮」が使う（23時台の締切は翌日の0時の値が要る）。
 * 行が無ければ空の配列（Cron の取り込みの前）。失敗は throw（画面は取得の失敗の部品）
 */
export async function getTideStationDays(stationCode, date) {
  if (!supabase) {
    throw new Error("Supabase client not initialized");
  }
  const { data } = await supabase
    .from("tide_station_daily")
    .select("tide_date, hourly_cm, high_times, high_cm, low_times, low_cm")
    .eq("station_code", stationCode)
    .gte("tide_date", date)
    .order("tide_date")
    .limit(2);
  return requireRows(data, "tide_station_daily");
}

/**
 * スリット隊形×コースの表（候補④ 段3）。RPC get_slit_course_board（マイグレーション 226）の jsonb をそのまま返す（1000行の上限に掛からない）。
 * cls は all・A1・A2・B、days は 90・365・null（全期間）。書きかけの日・版の混在・まだ数えていない結果はキャッシュしない
 * （db-draft §2。次の読みで取り直す）。表の形は src/pure/slitCourseBoard.js
 */
export function getSlitCourseBoard(cls, days) {
  return withCache(
    `slit-course-board-v1-${cls}-${days ?? "all"}`,
    async () => {
      if (!supabase) throw new Error("Supabase client not initialized");
      const { data } = await supabase.rpc("get_slit_course_board", { p_class: cls, p_days: days });
      return data;
    },
    undefined,
    (b) => Number(b?.days_inconsistent ?? 0) === 0 && (b?.rule_versions ?? []).length <= 1 && (b?.forms ?? []).length > 0,
  );
}

// numeric の列は PostgREST の設定で文字列で来ることがあるので数に直す（空・数でない物は null）
const toNumber = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** この日の直前情報の取得の本体（控えを持たない。失敗は throw） */
export async function fetchVenueDayConditions(venueCode, date) {
  if (!supabase) throw new Error("Supabase client not initialized");
  const { data: races } = await supabase
    .from("races")
    .select("race_id")
    .eq("race_date", date)
    .eq("venue_code", venueCode);
  if (requireRows(races, "races").length === 0) return [];
  const rows = await fetchAllByIn(
    "race_conditions",
    "race_id, wind_direction, wind_speed, wave_height, weather_observed_at",
    "race_id",
    races.map((r) => r.race_id),
    { strict: true },
  );
  return rows
    .map((r) => ({
      raceNumber: Number(r.race_id.slice(-2)),
      windDirection: r.wind_direction ?? null,
      windSpeed: toNumber(r.wind_speed),
      waveHeight: toNumber(r.wave_height),
      observedAt: r.weather_observed_at ?? null,
    }))
    .sort((a, b) => a.raceNumber - b.raceNumber);
}

/**
 * 会場×日の直前情報の気象（race_conditions、1レース1行）。会場ページの「この日の水面傾向」の「今」の段と 1R〜12R の帯が使う
 * （会場の特徴のレーン、オーナー承認 2026-12-05）。最後の観測を選ぶのは src/pure/latestVenueCondition.js。
 * 開催が無い日・直前情報の前は空の配列。失敗は throw（画面は取得の失敗の部品）。直前情報はレースごとに増えるので2分だけ持つ
 * @returns {Promise<{raceNumber: number, windDirection: string|null, windSpeed: number|null, waveHeight: number|null, observedAt: string|null}[]>}
 */
export function getVenueDayConditions(venueCode, date) {
  return withCache(
    `venue-day-conditions-v1-${venueCode}-${date}`,
    () => fetchVenueDayConditions(venueCode, date),
    2 * 60 * 1000,
  );
}
