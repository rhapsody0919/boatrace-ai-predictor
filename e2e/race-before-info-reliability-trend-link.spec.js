// 直前情報の「展示と本番の合い方」の選手ごとの「推移›」（段4b、オーナー 2026-12-16）。上の行の各選手のセルから、その選手の展示タイム推移へ
// 録画に無い問い合わせ（選手ごとの90日の走）は、試験の中で作った走で答える（本番へは出ない）。
import { test, expect } from "./fixtures.js";

const RACE = "/race/2026-09-29-16-12";

// 40レースを6選手が全員で走った形（1000行の上限を超えない大きさ）。日が偶数のレースは1・2号艇の展示が上位で着順も1・2着、奇数のレースは逆（1・2号艇が展示下位で着順も下位）。
// 3・4号艇の選手は上位・下位の走が無く「—」になる。ST は本番が展示より0.02遅め
const RACES = Array.from({ length: 40 }, (_, i) => `2026-08-${String(1 + (i % 20)).padStart(2, "0")}-01-${String(1 + Math.floor(i / 20)).padStart(2, "0")}`);
const isUpperRace = (r) => Number(r.slice(8, 10)) % 2 === 0;
const inList = (url, name) => {
  const m = new URL(url).searchParams.get(name);
  return m ? m.replace(/^in\.\(|\)$/g, "").split(",").map((v) => v.replace(/"/g, "")) : [];
};
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify(body) });
// 上位の日は艇番が小さいほど速い・先着、下位の日は逆
const exTime = (r, b) => 6.7 + 0.05 * (isUpperRace(r) ? b : 7 - b);
const finishOrder = (r) => (isUpperRace(r) ? [1, 2, 3, 4, 5, 6] : [6, 5, 4, 3, 2, 1]);

async function mockRuns(page) {
  await page.route(/\/rest\/v1\/(race_entries|exhibition_data|race_results|race_start_timings)\?/, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const url = route.request().url();
    const table = url.match(/\/rest\/v1\/([a-z_]+)\?/)[1];
    if (table === "race_entries" && url.includes("racer_id=in.")) {
      const ids = inList(url, "racer_id");
      return json(route, ids.flatMap((id, idx) => RACES.map((r) => ({ race_id: r, boat_number: idx + 1, racer_id: Number(id) }))));
    }
    if (!url.includes("race_id=in.")) return route.fallback();
    const races = inList(url, "race_id").filter((r) => RACES.includes(r));
    if (table === "exhibition_data")
      return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, exhibition_time: exTime(r, b), start_timing: 0.1, start_flag: null }))));
    if (table === "race_results")
      return json(route, races.map((r) => ({ race_id: r, ...Object.fromEntries(finishOrder(r).map((boat, i) => [`rank${i + 1}`, boat])) })));
    return json(route, races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: r, boat_number: b, start_timing: 0.12, entry_course: b, finish_mark: null, is_flying: false, is_late_start: false }))));
  });
}

test("上の行の各選手のセルに「推移›」があり、押すとその選手の推移を開く", async ({ page }) => {
  await mockRuns(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const links = page.locator(".drt-table a.rbi-trend-link");
  await expect(links.first()).toBeVisible({ timeout: 30000 });
  // 上の行だけ（下位の行・ST の行には置かない）
  const count = await links.count();
  await expect(page.locator(".drt-table tbody tr").filter({ has: page.locator("a.rbi-trend-link") })).toHaveCount(1);
  const href = await links.first().getAttribute("href");
  expect(href).toMatch(/\/winning-technique\?venue_code=16&race_id=2026-09-29-16-12&tab=extrend&racer_id=\d+/);
  expect(count).toBeGreaterThanOrEqual(1);
  // 押せる高さは44px
  const box = await links.first().boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await links.first().click();
  await expect(page).toHaveURL(/tab=extrend&racer_id=\d+/);
  await expect(page.locator(".racer-run-trend, .empty-state").first()).toBeVisible({ timeout: 30000 });
});

test("/en 375px: 「推移›」は表の幅を広げない（BOA-680 の横スクロール無しを守る）", async ({ page }) => {
  await mockRuns(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/en" + RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const links = page.locator(".drt-table a.rbi-trend-link");
  await expect(links.first()).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1500);
  const sw = () => page.locator(".rbi-card .drt-table").first().evaluate((el) => el.parentElement.scrollWidth);
  const withLinks = await sw();
  await page.addStyleTag({ content: ".rbi-trend-link{display:none !important}" });
  expect(withLinks).toBeLessThanOrEqual(await sw());
});

test("「推移›」で開いた推移から「このレースの直前情報に戻る」でレースの直前情報タブへ戻れる", async ({ page }) => {
  await mockRuns(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const links = page.locator(".drt-table a.rbi-trend-link");
  await expect(links.first()).toBeVisible({ timeout: 30000 });
  await links.first().click();
  const back = page.locator("a.ex-trend-back-to-race");
  await expect(back).toBeVisible({ timeout: 30000 });
  await expect(back).toHaveAttribute("href", "/race/2026-09-29-16-12?tab=beforeInfo");
  await back.click();
  await expect(page).toHaveURL(/\/race\/2026-09-29-16-12\?tab=beforeInfo/);
  await expect(page.locator('.race-tabs-btn[data-tab-id="beforeInfo"].is-active')).toBeVisible({ timeout: 30000 });
});

test("深いリンクでなく、一覧から選んだ推移には「レースへ戻る」を出さない", async ({ page }) => {
  await page.goto("/winning-technique?tab=extrend");
  await expect(page.locator("a.ex-trend-back-to-race")).toHaveCount(0);
});
