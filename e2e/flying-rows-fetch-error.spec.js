import { test, expect } from "./fixtures.js";

// F・L の本数の取得の失敗を「F なし」に見せない。印を出し、押すと同じ読みを使う場所が全部戻る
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

for (const width of [375, 1440]) {
  test(`F・L が取れないときは出走6艇に印が出て、押すと F が戻る ${width}px`, async ({
    page,
  }) => {
    let failing = true;
    await page.route(
      /\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/,
      (route) =>
        route.fulfill({
          status: failing ? 500 : 200,
          contentType: "application/json",
          body: JSON.stringify(failing ? { message: "x" } : ROWS),
        }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    const entrants = page.getByTestId("race-entrants");
    const mark = page.locator(".race-entrants__head .flying-rows-missing");
    await expect(mark).toBeVisible({ timeout: 30000 });
    await expect(entrants).not.toContainText("F1");
    await expect(page.locator(".data-race-table .flying-rows-missing")).toBeVisible();
    await expect(page.locator(".data-race-table .flying-rows-off")).toHaveText("F・L 未取得");
    // 表の上の印の押せる範囲（44px）が、艇番の行に重ならない
    const gap = await page.locator(".data-race-table").evaluate((el) => {
      const mark = el.querySelector(".flying-rows-missing").getBoundingClientRect();
      return el.querySelector("table").getBoundingClientRect().top - (mark.top + mark.height / 2 + 22);
    });
    expect(gap).toBeGreaterThanOrEqual(0);

    // 後から出る表の読みが先に成功すると印が自分で消えるので、表が出てから直す
    await expect(page.locator(".data-race-table")).toBeVisible();
    await page.waitForLoadState("networkidle"); // 後から出る読みが残っていると、直した瞬間に印が消えて押せない
    failing = false;
    await mark.click();
    await expect(page.locator(".flying-rows-missing")).toHaveCount(0);
    await expect(entrants.locator("li").first()).toContainText("F1");
    await expect(page.locator(".data-race-table")).toContainText("F1");
    await expect(page.locator(".flying-rows-off")).toHaveCount(0);
  });
}

test("枠別情報の ST考察にも印が出る", async ({ page }) => {
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"x"}' }),
  );
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  await expect(page.locator(".rsc-card .rsc-head .flying-rows-missing")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".rsc-card th .flying-rows-off")).toHaveText("F・L 未取得");
});

test("後から出た場所が読めたら、先に失敗した場所も F が戻る", async ({ page }) => {
  let failing = true;
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, (route) =>
    route.fulfill({
      status: failing ? 500 : 200,
      contentType: "application/json",
      body: JSON.stringify(failing ? { message: "x" } : ROWS),
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(RACE);
  await expect(page.locator(".race-entrants__head .flying-rows-missing")).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".data-race-table")).toBeVisible();
  failing = false;
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  await expect(page.getByTestId("race-entrants").locator("li").first()).toContainText("F1");
  await expect(page.locator(".flying-rows-missing")).toHaveCount(0);
});

test("印は再読み込みと読め、44px で押せて、取り直しの間は幅を変えずに押せない", async ({ page }) => {
  let held = Promise.resolve();
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, async (route) => {
    await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"x"}' });
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(RACE);
  const mark = page.locator(".race-entrants__head .flying-rows-missing");
  await expect(mark).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".data-race-table")).toBeVisible();
  await expect(mark).toHaveText("F・L を読み込めません ↻ 再読み込み", { useInnerText: true });
  await mark.scrollIntoViewIfNeeded();
  const box = await mark.boundingBox();
  // 見た目の枠の 5px 上も、この印が受ける（押せる高さ 44px）
  const hit = await mark.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.top - 5, r.bottom + 5].map((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  });
  expect(hit).toEqual([true, true]);

  let release;
  held = new Promise((resolve) => (release = resolve));
  await mark.click();
  await expect(mark).toBeDisabled();
  await expect(mark).toHaveText("読み込み中…", { useInnerText: true });
  expect((await mark.boundingBox()).width).toBe(box.width);
  release();
  await expect(mark).toBeEnabled();
  await expect(mark).toHaveText("F・L をまだ読み込めません ↻ 再読み込み", { useInnerText: true });
  const official = page.locator(".race-entrants__head .flying-rows-missing__official");
  await expect(official).toHaveAttribute("href", /racelist\?rno=11&jcd=12&hd=20261205$/);
  await expect(official).toHaveAttribute("target", "_blank");
  // 見た目の字の 20px 上下も、リンクが受ける（押せる高さ 44px）
  await official.scrollIntoViewIfNeeded();
  const linkHit = await official.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const mid = r.top + r.height / 2;
    return [mid - 20, mid + 20].map((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  });
  expect(linkHit).toEqual([true, true]);
});
