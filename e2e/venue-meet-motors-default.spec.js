import { test, expect } from "./fixtures.js";

/**
 * 会場ページの「今節のモーター」の既定の行と「全機を見る」、ページ頭のリンク（BOA-1744）。作り物の応答を返す（本番へ素通しさせない）。
 * 16機（51〜66号機）が 8〜9月に走り、着はいつも同じレースの中で号機の小さい順（相手が日ごとに替わるので率に幅が出る）
 */
const TODAY = "2026-10-14";
const VENUE = 21;
const raceId = (d, r) => `${d}-${VENUE}-${String(r).padStart(2, "0")}`;
const days = Array.from({ length: 61 }, (_, n) => new Date(Date.UTC(2026, 7, 1) + n * 864e5).toISOString().slice(0, 10));
const MOTORS = Array.from({ length: 16 }, (_, k) => 51 + k);
// 1日3レース（R1〜R3）に16機から6機ずつ、日ごとに回して出す
const crew = (n, r) => Array.from({ length: 6 }, (_, b) => MOTORS[(n * 7 + r * 6 + b) % 16]);
const past = days.flatMap((d, n) => [1, 2, 3].map((r) => ({ id: raceId(d, r), d, motors: crew(n, r) })));
const pastEntries = past.flatMap((x) => x.motors.map((m, b) => ({ race_id: x.id, boat_number: b + 1, motor_number: m })));
const pastResults = past.map((x) => {
  const row = { race_id: x.id, race_status: null };
  [...x.motors.keys()].sort((a, z) => x.motors[a] - x.motors[z]).forEach((b, k) => {
    row[`rank${k + 1}`] = b + 1;
    row[`actual_course_${b + 1}`] = b + 1;
  });
  return row;
});
const todayEntries = MOTORS.map((m, k) => ({
  race_id: raceId(TODAY, Math.floor(k / 6) + 1), boat_number: (k % 6) + 1, motor_number: m, racer_id: 8000 + k, player_name: `走者${k + 1}`, grade: "B1", motor_2rate: 35,
}));

function answer(url, inMeet) {
  const table = url.split("/rest/v1/")[1].split("?")[0];
  const byTable = {
    race_series: () => (inMeet ? [{ venue_code: VENUE, start_date: "2026-10-13", end_date: "2026-10-18", total_days: 6, class_code: "G3", kind: "g3", title: "既定杯", grade: "G3" }] : []),
    venue_motor_stats: () => [],
    venue_motor_start_dates: () => [{ start_date: "2026-08-01" }],
    racer_profiles: () => [],
    motor_pretest_stats: () => (url.includes("select=race_date") ? [{ race_date: "2026-10-12" }] : todayEntries.map((e) => ({ racer_id: e.racer_id, motor_number: e.motor_number, motor_2rate: 35, pretest_time: 6.8 }))),
    races: () => (url.includes("race_date=gte.") ? past.map((x) => ({ race_id: x.id, race_date: x.d })) : null),
    race_entries: () => (url.includes("race_id=in.") ? pastEntries : todayEntries),
    race_results: () => (url.includes("race_id=in.") ? pastResults : null),
  };
  const rows = byTable[table]?.();
  if (rows == null) return null;
  const q = new URL(url).searchParams;
  const from = Number(q.get("offset") ?? 0);
  return rows.slice(from, from + Number(q.get("limit") ?? rows.length));
}

async function open(page, inMeet) {
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: { generatedAt: `${TODAY}T00:00:00Z`, updatedAt: `${TODAY}T00:00:00Z`, races: [1, 2, 3].map((n) => ({ raceId: raceId(TODAY, n), venueCode: VENUE, raceNumber: n, startTime: `1${n}:15`, raceGrade: "G3", raceTitle: "既定杯", entries: [], predictions: {}, exhibitionData: [], result: null })) } }),
  );
  await page.route(/\/rest\/v1\/[a-z_]+\?/, (route) => {
    const body = answer(route.request().url(), inMeet);
    return body == null ? route.fallback() : route.fulfill({ json: body });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T09:00:00+09:00`));
  await page.goto(`/venue/${VENUE}`, { waitUntil: "domcontentloaded" });
}

test("既定は上位・下位の機だけ、「全機を見る」で16機、戻すと元の行", async ({ page }) => {
  await open(page, true);
  const section = page.getByTestId("venue-meet-motors");
  await section.scrollIntoViewIfNeeded();
  const rows = section.getByTestId("venue-meet-motors-row");
  await expect(section.getByRole("button", { name: /全16機/ })).toBeVisible({ timeout: 30000 });
  // 既定の行は、どれかの率で印（上位・下位）が付いた機だけ。印の無い行は無く、16機より少ない
  const picked = await rows.count();
  expect(picked).toBeLessThan(16);
  await expect(rows.filter({ hasNot: page.locator(".vmm-high, .vmm-low") })).toHaveCount(0);
  const more = section.getByRole("button", { name: /全16機/ });
  // ボタンに残りの機数（全機から既定で出ている行を引いた数）を書く（ファン評価 2026-12-01）
  await expect(more).toContainText(`残り${16 - picked}機も見る`);
  await more.click();
  await expect(rows).toHaveCount(16);
  await expect(section.getByRole("button", { name: /上位・下位の機だけに戻す/ })).toHaveAttribute("aria-expanded", "true");
  await expect(rows.filter({ hasNot: page.locator(".vmm-high, .vmm-low") })).not.toHaveCount(0);
  await section.getByRole("button", { name: /上位・下位の機だけに戻す/ }).click();
  await expect(rows).toHaveCount(picked);
});

test("ページ頭のリンクは節の中だけ出て、今節のモーターへ飛ぶ", async ({ page }) => {
  await open(page, true);
  const link = page.getByTestId("venue-meet-motors-link");
  await expect(link).toBeVisible({ timeout: 30000 });
  await expect(link).toHaveAttribute("href", "#venue-meet-motors");
});

test("節の外の日は、ページ頭のリンクを出さない", async ({ page }) => {
  await open(page, false);
  await expect(page.getByTestId("venue-meet-motors-line")).toHaveCount(1, { timeout: 30000 });
  await expect(page.getByTestId("venue-meet-motors-link")).toHaveCount(0);
});
