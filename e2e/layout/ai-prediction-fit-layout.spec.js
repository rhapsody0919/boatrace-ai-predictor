// /ai-prediction の畳む節を全部開いても、どの部品もカードの右の外へ出ず（表が 16px はみ出していた、オーナー指摘 2026-12-23）、
// PC（1200px 以上）では「今日の注目」を2列に並べてカードの右半分を空けないこと。表は固定の値、今日の注目は差し替える
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const rid = (v) => `${DATE}-0${v}-01`;
const VENUES = [2, 3, 4, 5, 6];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DATE}T03:00:00Z`)); // JST 12:00
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) =>
    route.fulfill({ json: VENUES.map((v) => ({ race_id: rid(v), p_win: [0.5, 0.1, 0.1, 0.1, 0.1, 0.1], racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null })) }),
  );
  await page.route("**/rest/v1/races?*", (route) =>
    route.fulfill({ json: VENUES.map((v) => ({ race_id: rid(v), venue_code: v, race_number: 1, start_time: `1${v}:00:00`, cancellation_status: null })) }),
  );
  await page.route("**/rest/v1/race_entries?*", (route) =>
    route.fulfill({ json: VENUES.map((v) => ({ race_id: rid(v), boat_number: 1, player_name: `選手${v}`, grade: "A1" })) }),
  );
  await page.goto("/ai-prediction");
  await expect(page.getByTestId("ai-pred-focus-row")).toHaveCount(5, { timeout: 30000 });
  await page.evaluate(() => document.querySelectorAll("main.ai-pred details").forEach((d) => (d.open = true)));
});

test("開いた節の中身はカードの右の外へ出ない", async ({ page }) => {
  const out = await page.evaluate(() => {
    const found = [];
    for (const card of document.querySelectorAll("main.ai-pred .ai-pred__card")) {
      const right = card.getBoundingClientRect().right;
      for (const el of card.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > right + 0.5) found.push(`${card.id}: ${el.tagName} +${Math.round(r.right - right)}px`);
      }
    }
    return [...new Set(found)];
  });
  expect(out).toEqual([]);
});

test("今日の注目は PC で2列、それより狭い幅で1列", async ({ page }) => {
  const lefts = await page.getByTestId("ai-pred-focus-row").evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().left)))]);
  expect(lefts).toHaveLength((page.viewportSize()?.width ?? 0) >= 1200 ? 2 : 1);
});
