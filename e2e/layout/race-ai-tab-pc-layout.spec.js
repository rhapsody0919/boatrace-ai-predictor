// レース詳細の AI予想タブの幅ごとの並び（オーナー 2026-12-13「PC表示は美しい最適なUIUXに」）:
// 1200px 以上は「着順の見込み｜1着・2着の見込み」の2列で上端と高さがそろい、120通りは下に全幅。
// 1024〜1199px は1列のまま、1着・2着のカードの中で表の右に3着。1024px 以上は棒の行が 680px 以下、
// 開いた120通りに中の縦スクロールが無く、字が枠からはみ出ない。768px 以下は今の縦の並び（表の下に3着）
import { test, expect } from "../fixtures.js";

test.describe.configure({ timeout: 120_000 });

const RACE_ID = "2026-09-22-09-01";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i, name: `テスト選手${i}`, grade: "B1", age: 30, winRate: 5.0, localWinRate: 5.0,
  motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  races: [{ raceId: RACE_ID, venueCode: 9, venue: "津", raceNumber: 1, startTime: "23:50", raceGrade: "一般",
    raceStage: "予選", cancellationStatus: null, entries, predictions: null, exhibitionData: [], result: null }],
};
// 1号艇が強いレース（下位の組が「0.1%未満」になり、120通りの字が一番長くなる）
const W = [0.71, 0.05, 0.1, 0.11, 0.02, 0.01];
const ORDER = [1, 2, 3, 4, 5, 6].flatMap((i) => [1, 2, 3, 4, 5, 6].flatMap((j) =>
  (j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => [i, j, k]))));
const TRI = ORDER.map(([i, j, k]) => W[i - 1] * (W[j - 1] / (1 - W[i - 1])) * (W[k - 1] / (1 - W[i - 1] - W[j - 1])));
const sumBy = (pred) => [1, 2, 3, 4, 5, 6].map((b) => ORDER.reduce((s, c, n) => s + (pred(c, b) ? TRI[n] : 0), 0));
const ROW = {
  race_id: RACE_ID, racer_ids: [4001, 4002, 4003, 4004, 4005, 4006], p_win: W,
  p_top2: sumBy((c, b) => c[0] === b || c[1] === b), p_top3: sumBy((c, b) => c.includes(b)),
  p_top3_rookie: [null, null, null, null, null, null], p_trifecta: TRI,
  alert5_band: null, alert6_band: null, model_version: "outer_alert_v2",
};

async function openTab(page) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? ROW : [ROW] });
  });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction`);
  await expect(page.getByTestId("oapc-finish")).toBeVisible({ timeout: 60000 });
}
const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });

test("AI予想タブ: 幅ごとの並び（2列・表の右に3着・棒の行の上限・120通り）", async ({ page }) => {
  await openTab(page);
  const width = page.viewportSize()?.width ?? 0;
  const finish = await box(page.getByTestId("oapc-finish"));
  const fs = await box(page.getByTestId("oapc-first-second"));
  const grid = await box(page.locator(".oapc-grid"));
  const third = await box(page.getByTestId("oapc-third"));
  const all = await box(page.locator(".oapc-card--all"));
  const row = await box(page.locator(".oapc-row").first());

  if (width >= 1200) {
    // 2列: 横に並び、上端と高さがそろう。120通りは2枚の下に、2枚を合わせた幅で
    expect(fs.x).toBeGreaterThan(finish.r);
    expect(Math.abs(fs.y - finish.y)).toBeLessThan(1);
    expect(Math.abs(fs.h - finish.h)).toBeLessThan(1);
    expect(all.y).toBeGreaterThan(Math.max(finish.b, fs.b));
    expect(Math.abs(all.x - finish.x)).toBeLessThan(1);
    expect(Math.abs(all.r - fs.r)).toBeLessThan(1);
  } else {
    // 1列: 縦に積む
    expect(fs.y).toBeGreaterThan(finish.b);
  }
  if (width >= 1024 && width < 1200) {
    // 表の右に3着、上端がそろう
    expect(third.x).toBeGreaterThan(grid.r);
    expect(Math.abs(third.y - grid.y)).toBeLessThan(1);
  } else {
    expect(third.y).toBeGreaterThan(grid.b);
  }
  if (width >= 1024) expect(row.w).toBeLessThanOrEqual(680);

  // 120通りを開く: どの幅でも横にはみ出さない。1024px 以上は中の縦スクロールが無く、120位まで見える
  await page.locator(".oapc-all summary").click();
  const ol = page.locator(".oapc-all ol");
  await expect(ol.locator("li")).toHaveCount(120);
  const over = await ol.evaluate((e) => ({
    v: e.scrollHeight - e.clientHeight,
    li: [...e.querySelectorAll("li")].filter((li) => li.scrollWidth > li.clientWidth + 1).length,
  }));
  expect(over.li).toBe(0);
  if (width >= 1024) {
    expect(over.v).toBeLessThanOrEqual(1);
    await expect(ol.locator("li").nth(119)).toBeInViewport({ ratio: 0 }).catch(async () => {
      await ol.locator("li").nth(119).scrollIntoViewIfNeeded();
    });
    const last = await box(ol.locator("li").nth(119));
    expect(last.b).toBeLessThanOrEqual((await box(ol)).b + 1);
  }
  const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(doc).toBeLessThanOrEqual(0);
});
