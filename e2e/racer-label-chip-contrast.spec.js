import { test, expect } from "./fixtures.js";

// 選手の札の束（F・L・イン屋・新人・地元）と出走表の F・L バッジは、置き場の地とテーマに依らず 4.5:1 以上。
// e2e/smoke/contrast.spec.js は本番の当日のデータ次第でしか F の札が出ない（e2e-live が 2026-12-28 に赤）ので、札の材料を差し替えて必ず出す。
test.describe.configure({ timeout: 180_000 });
const WAIT = 60_000;

const DATE = "2026-12-10";
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const ALERT_RACE = rid(3, 5);
const ROOKIE_RACE = rid(4, 4);
const stubRows = (table, json) => [`**/rest/v1/${table}`, (route) => route.fulfill({ json })];
const TODAY_ROUTES = [
  stubRows("**", []),
  stubRows("outer_alert_predictions*", [{ race_id: ALERT_RACE, racer_ids: [1, 2, 3, 4, 7001, 6], alert5_band: 1, alert6_band: null }]),
  stubRows("rookie_daily?*", [{ racer_id: 5101, first_run_date: "2025-10-03", runs_before: 188, monthly_top3: [{ m: "2026-12", n: 12, top3: 3 }], race_ids: [ROOKIE_RACE] }]),
  stubRows("outer_alert_daily?*", [{ race_date: "2026-12-09", rookie_monthly_avg: [{ m: "2026-12", n: 500, top3: 70 }] }]),
  stubRows("races?*", [
    { race_id: ALERT_RACE, venue_code: 3, race_number: 5, start_time: "12:14:00", cancellation_status: null },
    { race_id: ROOKIE_RACE, venue_code: 4, race_number: 4, start_time: "12:55:00", cancellation_status: null },
  ]),
  stubRows("race_entries?*", [
    { race_id: ALERT_RACE, boat_number: 5, racer_id: 7001, player_name: "札五", grade: "A1", f_count: 1, l_count: 1 },
    { race_id: ROOKIE_RACE, boat_number: 4, racer_id: 5101, player_name: "新人5101", grade: "B2", f_count: 1, l_count: 0 },
  ]),
];

const boats = (f, l) =>
  [1, 2, 3, 4, 5, 6].map((boat_number, i) => ({
    race_id: "2026-09-27-02-11",
    boat_number,
    win_rate: 5,
    local_win_rate: 5,
    global_2rate: 40,
    local_2rate: 40,
    global_3rate: 55,
    local_3rate: 55,
    f_count: f[i],
    l_count: l[i],
  }));
const profile = (racer_id, branch, registration_period = "50期") => ({ racer_id, name: "テスト選手", birth_date: "2000-01-01", registration_period, branch });

/** 画面の selector の字が全部 axe の color-contrast を通る。判定できない（incomplete）も通さない */
async function expectContrast(page, selector) {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const count = await page.locator(`${selector}:visible`).count();
  expect(count).toBeGreaterThan(0);
  const result = await new AxeBuilder({ page }).include(selector).withRules(["color-contrast"]).analyze();
  expect(result.violations.flatMap((v) => v.nodes.map((n) => `${n.html} ${n.any[0]?.message}`))).toEqual([]);
  expect(result.incomplete.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
  expect(result.passes.flatMap((v) => v.nodes).length).toBeGreaterThanOrEqual(count);
}

for (const theme of ["light", "dark"]) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("ryujin-radar-theme", t), theme);
      await page.setViewportSize({ width: 1024, height: 900 });
    });

    for (const path of ["/", "/today"]) {
      test(`${path} の札`, async ({ page }) => {
        await page.clock.setFixedTime(new Date(`${DATE}T03:00:00Z`));
        for (const [url, handler] of TODAY_ROUTES) await page.route(url, handler);
        await page.goto(path);
        // トップの 1199px 以下は一覧が畳まれている
        if (path === "/") await page.locator("#outer-rookie .outer-alert__toggle").click({ timeout: WAIT });
        await expect(page.locator("#outer-rookie [data-kind=flying]").first()).toBeVisible({ timeout: WAIT });
        await expectContrast(page, ".rlb__chip");
      });
    }

    test("出走6艇の札（F・L・イン屋・新人・地元）", async ({ page }) => {
      await page.route("**/rest/v1/racer_profiles*order=racer_id*", (route) =>
        route.fulfill({
          json: [profile(3381, "福岡"), profile(4466, "埼玉"), profile(4734, "東京", "130期"), profile(5096, "福岡"), profile(5246, "福岡"), profile(5410, "福岡")],
        }),
      );
      await page.route("**/rest/v1/rpc/get_racer_front_taking_counts*", (route) => route.fulfill({ json: [{ racer_id: 3381, runs: 40, taken: 20 }] }));
      await page.route("**/rest/v1/race_entries?*f_count*", (route) => route.fulfill({ json: boats([1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]) }));
      await page.goto("/race/2026-09-27-02-11");
      for (const kind of ["flying", "late", "inya", "rookie", "local"]) {
        await expect(page.locator(`.race-entrants [data-kind="${kind}"]`).first()).toBeVisible({ timeout: WAIT });
      }
      await expectContrast(page, ".rlb__chip");
    });

    test("選手ページの見出しの F・L", async ({ page }) => {
      // 札は今期の出走だけに出る
      await page.clock.setFixedTime(new Date(`${DATE}T03:00:00Z`));
      await page.route(
        (url) => url.pathname.endsWith("/race_entries") && url.search.includes("l_count") && url.search.includes("limit=40"),
        (route) => route.fulfill({ json: [{ race_id: "2026-12-04-02-11", boat_number: 3, f_count: 1, l_count: 1 }] }),
      );
      await page.route(
        (url) => url.pathname.endsWith("/race_start_timings") && url.search.includes("is_flying") && !url.search.includes("start_timing"),
        (route) => route.fulfill({ json: [] }),
      );
      await page.goto("/racer/4320");
      await expect(page.locator(".racer-profile-header [data-kind=late]")).toBeVisible({ timeout: WAIT });
      await expectContrast(page, ".rlb__chip");
    });

    test("基本情報タブの出走表の F1・F2・今節・L のバッジ", async ({ page }) => {
      // 2026-09-25 桐生7R は 5・6号艇が今節にF（録画）。本数だけ差し替えて F2 と F2 今節も出す
      // 今節の判定の取得（l_count を読まない）は録画のまま
      await page.route("**/rest/v1/race_entries?*l_count*", (route) =>
        route.fulfill({ json: boats([2, 0, 0, 0, 2, 1], [1, 0, 0, 0, 0, 0]).map((r) => ({ ...r, race_id: "2026-09-25-01-07" })) }),
      );
      await page.goto("/race/2026-09-25-01-07");
      await page.locator(".race-tabs-btn", { hasText: "基本情報" }).click();
      await expect(page.locator(".drt-table .flying-badge.is-f2 .flying-badge-meet").first()).toBeVisible({ timeout: WAIT });
      await expectContrast(page, ".flying-badge");
    });
  });
}
