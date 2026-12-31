import { test, expect } from "./fixtures.js";

// AI 用コピーは、F・L の本数が取れていないのに F なしの文面を渡さない
const RACE = "/race/2026-12-05-12-11";
const ROWS = [1, 2, 3, 4, 5, 6].map((n) => ({
  boat_number: n,
  win_rate: 5 + n / 10,
  local_win_rate: 5,
  global_2rate: 30,
  local_2rate: 30,
  global_3rate: 50,
  local_3rate: 50,
  f_count: n === 1 ? 1 : 0,
  l_count: 0,
}));

for (const failing of [true, false]) {
  test(`AI 用コピーは、取得中は押せず、失敗は文面に書く（${failing ? "失敗" : "成功"}）`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route(
      /\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/,
      async (route) => {
        await held;
        await route.fulfill({
          status: failing ? 500 : 200,
          contentType: "application/json",
          body: JSON.stringify(failing ? { message: "x" } : ROWS),
        });
      },
    );
    await page.goto(RACE);
    const card = page.locator(".ai-copy-card").first();
    await expect(card).toBeDisabled({ timeout: 30000 });
    release();
    await expect(card).toBeEnabled();
    // 端末の控えは試験の間で共有なので、空にしてから押す
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await card.click();
    const text = () => page.evaluate(() => navigator.clipboard.readText());
    await expect
      .poll(text)
      .toContain(failing ? "F・L の本数は未取得" : "A1 F1");
    if (!failing) expect(await text()).not.toContain("F・L の本数は未取得");
  });
}

test("返事が来ないときは、準備中の後、失敗と同じ断りでコピーできる", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // 待つ上限（20秒）だけを試験では 3秒に縮める
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => original(fn, ms === 20000 ? 3000 : ms, ...args);
  });
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, () => {});
  await page.goto(RACE);
  const card = page.locator(".ai-copy-card").first();
  await expect(card).toBeDisabled({ timeout: 30000 });
  await expect(card.locator(".ai-copy-card__pill")).toHaveText("準備中");
  await page.locator(".ai-copy-banner__toggle").click();
  await expect(page.locator(".ai-copy-btn-chip").first()).toBeDisabled();
  // 全文も、準備中は F・L の無い文を出さない。質問の例は薄くする
  await page.locator(".ai-copy-banner__preview-toggle").click();
  await expect(page.locator(".ai-copy-banner__preview-pending")).toHaveText("準備中");
  await expect(page.getByTestId("ai-copy-preview")).toHaveCount(0);
  await expect(page.locator(".ai-copy-btn-chip").first()).toHaveCSS("opacity", "0.5");
  await expect(card).toHaveCSS("opacity", "0.5");
  const height = (await card.boundingBox()).height;
  await expect(card).toBeEnabled({ timeout: 10000 });
  await expect(page.getByTestId("ai-copy-preview")).toContainText("F・L の本数は未取得");
  expect((await card.boundingBox()).height).toBe(height);
  await expect(card).toHaveCSS("opacity", "1");
  await expect(page.locator(".ai-copy-banner .flying-rows-missing")).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await card.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("F・L の本数は未取得");
});
