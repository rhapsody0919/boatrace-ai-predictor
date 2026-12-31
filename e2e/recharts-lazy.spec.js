// 展示の図の recharts は図を出す時に読む（本体の束に入れない）。塊を止めている間は図の枠だけが出て、届くと図が出る。
import { test, expect } from "./fixtures.js";

test("直前情報の展示タイムの図は、図の塊が届いてから出る", async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let asked = 0;
  // preview は /assets/ExhibitionBarChart-*.js、dev は /src/…/ExhibitionBarChart.jsx
  await page.route(/\/ExhibitionBarChart[-.][^/]*$/, async (route) => {
    asked++;
    await gate;
    await route.fallback();
  });
  await page.goto("/race/2026-09-29-16-12");
  await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
  const card = page.locator(".race-before-info-tab .rbi-chart-card");
  await expect(card.locator(".rbi-chart-note")).toBeVisible({ timeout: 30000 });
  expect(asked, "図の塊を別に読む").toBeGreaterThan(0);
  await expect(card.locator(".recharts-surface")).toHaveCount(0);
  release();
  await expect(card.locator(".recharts-surface")).toHaveCount(1, { timeout: 30000 });
});

const CHUNK = /\/ExhibitionBarChart[-.][^/]*$/;
const tabButton = (page) => page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]');
const chartCard = (page) => page.locator(".race-before-info-tab .rbi-chart-card");

async function expectFrameOnly(page) {
  const card = chartCard(page);
  await expect(card.locator(".inline-fetch-error")).toContainText("展示タイムの図を読み込めませんでした", { timeout: 30000 });
  await expect(card.locator(".rbi-chart-note")).toBeVisible();
  await expect(tabButton(page)).toBeVisible();
}

test("図の塊が取れないときは図の枠だけが失敗し、再読み込みで図が出る", async ({ page }) => {
  let blocked = true;
  await page.route(CHUNK, (route) => (blocked ? route.fulfill({ status: 404, body: "" }) : route.fallback()));
  await page.goto("/race/2026-09-29-16-12");
  await tabButton(page).click();
  await expectFrameOnly(page);
  blocked = false;
  await chartCard(page).locator(".inline-fetch-error__retry").click();
  await expect(chartCard(page).locator(".recharts-surface")).toHaveCount(1, { timeout: 30000 });
});

test("圏外で直前情報を押しても画面は残り、再読み込みで画面を失わない", async ({ page, context }) => {
  // 先読みで部品が手元にあると圏外でも図が出るので、節約の設定にして先読みを止める
  await saveData(page);
  await page.goto("/race/2026-09-29-16-12");
  await expect(tabButton(page)).toBeVisible({ timeout: 30000 });
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await tabButton(page).click();
  await expectFrameOnly(page);
  await chartCard(page).locator(".inline-fetch-error__retry").click();
  await page.waitForTimeout(1000);
  await expectFrameOnly(page);
  await context.setOffline(false);
  await chartCard(page).locator(".inline-fetch-error__retry").click();
  await expect(chartCard(page).locator(".recharts-surface")).toHaveCount(1, { timeout: 30000 });
});

test("図の部品もページの HTML も届かないときは、再読み込みを押しても画面を読み直さない", async ({ page }) => {
  let asked = 0;
  await page.route(CHUNK, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/race\/2026-09-29-16-12/, (route) => {
    if (route.request().resourceType() !== "fetch") return route.fallback();
    asked++;
    return route.abort();
  });
  await page.goto("/race/2026-09-29-16-12");
  await tabButton(page).click();
  await expectFrameOnly(page);
  await page.evaluate(() => (window.__kept = true));
  await chartCard(page).locator(".inline-fetch-error__retry").click();
  await expect.poll(() => asked).toBe(1);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.__kept)).toBe(true);
  await expectFrameOnly(page);
});

function saveData(page) {
  return page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
}

const countChunk = async (page) => {
  const state = { asked: 0 };
  await page.route(CHUNK, (route) => {
    state.asked++;
    return route.fallback();
  });
  return state;
};

test("直前情報を押す前に、手が空いたら図の部品を先に取る", async ({ page }) => {
  const chunk = await countChunk(page);
  await page.goto("/race/2026-09-29-16-12");
  await expect(tabButton(page)).toBeVisible({ timeout: 30000 });
  await expect.poll(() => chunk.asked, { timeout: 20000 }).toBe(1);
  await tabButton(page).click();
  await expect(chartCard(page).locator(".recharts-surface")).toHaveCount(1, { timeout: 30000 });
});

test("通信の節約の設定では先に取らず、タブに指が触れたら取り始める", async ({ page }) => {
  await saveData(page);
  const chunk = await countChunk(page);
  await page.goto("/race/2026-09-29-16-12");
  await expect(tabButton(page)).toBeVisible({ timeout: 30000 });
  // 静かになるのを待つ上限（10秒）より長く見る
  await page.waitForTimeout(11000);
  expect(chunk.asked).toBe(0);
  await tabButton(page).dispatchEvent("pointerdown");
  await expect.poll(() => chunk.asked).toBe(1);
  await expect(page.locator(".race-before-info-tab")).toHaveCount(0);
});
