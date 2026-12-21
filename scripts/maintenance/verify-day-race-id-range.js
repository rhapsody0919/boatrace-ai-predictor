/**
 * verify-day-race-id-range.js — その日の行を race_id で引く読み（ホームズ・モリアーティ）が like '日付%' でなく範囲（その日以上・翌日未満）で引き、その日の行だけを返すことの回帰テスト。
 *
 * DB の照合順序が en_US.UTF-8 なので、race_id の like '日付%' は btree の範囲にならず索引の全体を濾す
 * （race_odds で 763ms、範囲なら 55ms。2026-12-20 の statement timeout の候補、docs/issues/supabase-log-errors-2026-12-20.md）。
 * 実 Supabase へは接続しない（tier=ci）。
 */
import assert from "node:assert/strict";
import { register } from "node:module";
import {
  createFakeSupabase,
  installLocalStorage,
  registerFakeServiceSupabase,
  setFakeSupabase,
} from "./verifyData/fakeServiceSupabase.js";

registerFakeServiceSupabase();
// data/sherlock/model.json は import の属性なしで読まれるので、type: "json" を足す（verify-sherlock-race-make.js と同じ）
const JSON_HOOK = `export async function resolve(specifier, context, nextResolve) {
  const resolved = await nextResolve(specifier, context);
  if (resolved.url.endsWith(".json")) return { ...resolved, importAttributes: { type: "json" } };
  return resolved;
}`;
register(`data:text/javascript,${encodeURIComponent(JSON_HOOK)}`);
installLocalStorage();

const DAY = "2026-12-20";
// 境の行: 前日の最終レース・当日の先頭と最終・翌日の先頭（gte↔gt・lt↔lte・日付の±1 の誤りで混ざる・抜ける）
const ids = ["2026-12-19-24-12", "2026-12-20-01-01", "2026-12-20-24-12", "2026-12-21-01-01"];
const inDay = ids.filter((id) => id.startsWith(`${DAY}-`));

// race_id の絞りに like が無く、その日以上・翌日未満の範囲であること
function assertDayRange(fake, table) {
  const calls = fake.calls.filter((c) => c.table === table);
  assert.ok(calls.length > 0, `${table} を読んでいない`);
  for (const c of calls) {
    const onRaceId = c.filters.filter(([, col]) => col === "race_id");
    assert.deepEqual(
      onRaceId.filter(([op]) => op === "like"),
      [],
      `${table} の race_id を like で引いている`,
    );
    assert.deepEqual(
      onRaceId.map(([op, , val]) => `${op}:${val}`).sort(),
      [`gte:${DAY}`, "lt:2026-12-21"],
      `${table} の race_id の範囲`,
    );
  }
}

let failures = 0;
async function check(label, fn) {
  try {
    await fn();
    console.log(`✅ ${label}`);
  } catch (err) {
    failures++;
    console.error(`❌ ${label}\n   ${err.message}`);
  }
}

// 1レース6艇の行（ホームズの予想が組める最小の形）
const raceRow = (race_id) => ({
  race_id,
  race_date: race_id.slice(0, 10),
  venue_code: Number(race_id.slice(11, 13)),
  race_number: Number(race_id.slice(14, 16)),
  start_time: "10:00:00",
});
const boatsOf = (race_id) => [1, 2, 3, 4, 5, 6].map((boat_number) => ({ race_id, boat_number }));
const dayTables = (raceIds) => {
  const boats = raceIds.flatMap(boatsOf);
  return {
    races: raceIds.map(raceRow),
    race_entries: boats.map((e) => ({ ...e, player_name: "選手", grade: "B1", win_rate: 5, local_win_rate: 5, motor_2rate: 30, boat_2rate: 30 })),
    exhibition_data: boats.map((e) => ({ ...e, exhibition_time: 6.8, start_timing: 0.15 })),
    race_odds: raceIds.map((race_id) => ({ race_id, captured_at: "2026-12-20T00:00:00Z", odds_win_1: 2, odds_win_2: 5, odds_win_3: 8, odds_win_4: 12, odds_win_5: 20, odds_win_6: 30 })),
  };
};

await check("ホームズ: 出走・展示・オッズをその日の範囲で引き、その日のレースだけを返す", async () => {
  const fake = setFakeSupabase(createFakeSupabase(dayTables(ids)));
  const { getSherlockPredictions } = await import("../../src/services/sherlockService.js");
  const rows = await getSherlockPredictions(DAY);
  for (const t of ["race_entries", "exhibition_data", "race_odds"]) assertDayRange(fake, t);
  assert.deepEqual(rows.map((r) => r.raceId).sort(), inDay);
});

await check("ホームズ: 1日分が1000行を超えても出走・オッズを取り切る（全レースの予想が出る）", async () => {
  // 170レース×6艇＝1020行。PostgREST の既定の上限（1000行）で切れると、最後のレースの艇が欠けて予想から落ちる
  const races = Array.from({ length: 170 }, (_, i) => {
    const venue = String(Math.floor(i / 12) + 1).padStart(2, "0");
    const no = String((i % 12) + 1).padStart(2, "0");
    return { race_id: `${DAY}-${venue}-${no}`, race_date: DAY, venue_code: Math.floor(i / 12) + 1, race_number: (i % 12) + 1, start_time: "10:00:00" };
  });
  const boats = races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r.race_id, boat_number: b })));
  setFakeSupabase(
    createFakeSupabase(
      {
        races,
        race_entries: boats.map((e) => ({ ...e, player_name: "選手", grade: "B1", win_rate: 5, local_win_rate: 5, motor_2rate: 30, boat_2rate: 30 })),
        exhibition_data: boats.map((e) => ({ ...e, exhibition_time: 6.8, start_timing: 0.15 })),
        race_odds: races.map((r) => ({ race_id: r.race_id, captured_at: "2026-12-20T00:00:00Z", odds_win_1: 2, odds_win_2: 5, odds_win_3: 8, odds_win_4: 12, odds_win_5: 20, odds_win_6: 30 })),
      },
      { maxRows: 1000 },
    ),
  );
  const { getSherlockPredictions } = await import("../../src/services/sherlockService.js");
  const rows = await getSherlockPredictions(DAY);
  assert.equal(rows.length, races.length, "1000行で切れて予想から落ちたレースがある");
});

await check("モリアーティ: 推奨をその日の範囲で引き、その日の行だけを表示の形で返す", async () => {
  const rec = (race_id, expected_value, extra = {}) => ({
    race_id,
    model_id: "moriarty",
    recommendation: "bet",
    expected_value,
    bet_fraction: 0.01,
    actual_hit: null,
    actual_payout: null,
    reasons: [],
    ...extra,
  });
  const fake = setFakeSupabase(
    createFakeSupabase({
      bet_recommendations: [
        rec("2026-12-19-24-12", 1.9),
        rec("2026-12-20-01-01", 1.1, {
          reasons: { bet_type: "win", boat_number: 1, calibrated_probability: 0.25, odds: 4.2, based_on_model: "standard" },
        }),
        rec("2026-12-20-24-12", 1.5, { reasons: { bet_type: "trifecta", combo: "1-2-3", based_on_model: "upsetFocus" } }),
        rec("2026-12-20-12-05", 9.9, { recommendation: "skip" }),
        rec("2026-12-20-12-06", 9.8, { model_id: "standard" }),
        rec("2026-12-21-01-01", 1.8),
      ],
    }),
  );
  const { getMoriartyRecommendations } = await import("../../src/services/moriartyService.js");
  const rows = await getMoriartyRecommendations(DAY);
  assertDayRange(fake, "bet_recommendations");
  const base = { bet_fraction: 0.01, actual_hit: null, actual_payout: null };
  assert.deepEqual(rows, [
    { race_id: "2026-12-20-24-12", venue: "大村", race_no: 12, expected_value: 1.5, ...base, reasons: ["3連単 1-2-3", "ベース: 穴狙い"] },
    {
      race_id: "2026-12-20-01-01",
      venue: "桐生",
      race_no: 1,
      expected_value: 1.1,
      ...base,
      reasons: ["単勝 1号艇", "補正的中確率 25.0%", "取得時オッズ 4.2倍", "ベース: スタンダード"],
    },
  ]);
});

if (failures > 0) process.exit(1);
