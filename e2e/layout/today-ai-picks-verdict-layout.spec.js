// 「今日の AI予想」の見える行の1文（案A・案Z）。見出し＋1文の見える文字が、畳んだ行・生の HTML の本文の1行と同じ文字になること、
// いちばん長い文（会場名が長く、1・3・5号艇の同率）でも横にはみ出さず、同率の行は枠を付けないことを守る
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-12-10";
const NOW = new Date(`${DATE}T03:00:00Z`); // JST 12:00
const rid = (v, n) => `${DATE}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const RACES = [
  { v: 20, n: 12, t: "12:10", w: [0.2, 0.1, 0.2, 0.1, 0.2, 0.1] }, // 若松 12R: 1・3・5号艇が同率（いちばん長い文）
  { v: 1, n: 1, t: "12:20", w: [0.3, 0.25, 0.15, 0.12, 0.1, 0.08] },
];
const RACE_ROWS = RACES.map(({ v, n, t }) => ({ race_id: rid(v, n), venue_code: v, race_number: n, start_time: `${t}:00`, cancellation_status: null }));
const PRED = RACES.map(({ v, n, w }) => ({ race_id: rid(v, n), p_win: w, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: null, alert6_band: null }));

for (const path of ["/", "/today"]) {
  test(`${path}: 見える行は「時刻 会場 nR ＋ 1文」で、同率は言い切らず枠なし。はみ出さない`, async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
    await page.route("**/rest/v1/outer_alert_predictions*", (route) => route.fulfill({ json: PRED }));
    await page.route("**/rest/v1/races?*", (route) => route.fulfill({ json: RACE_ROWS }));
    await page.goto(path);
    const rows = page.getByTestId("ai-picks").locator('[data-testid="ai-picks-row"]:visible');
    await expect(rows).toHaveCount(2, { timeout: 30000 });
    const text = async (i) => (await rows.nth(i).innerText()).replace(/\s+/g, " ").trim();
    // innerText は矢印を含まない（CSS の疑似要素）。見える文字は畳んだ行・本文と同じ並び
    expect((await text(0)).startsWith("12:10 若松 12R 1着の見込みはほぼ横並び（1・3・5号艇が20.0%）")).toBe(true); // 続きは6艇のチップ（艇番と%）
    expect((await text(1)).startsWith("12:20 桐生 1R 1着の見込みが最も高いのは1号艇（30%）")).toBe(true);
    await expect(rows.nth(0).locator(".ai-picks__cell--fav")).toHaveCount(0);
    await expect(rows.nth(0).locator('[aria-label*="いちばん高い"]')).toHaveCount(0);
    await expect(rows.nth(1).locator(".ai-picks__cell--fav")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const box = await rows.nth(0).boundingBox();
    const vw = await page.evaluate(() => innerWidth);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
  });
}
