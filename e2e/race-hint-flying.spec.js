import { test, expect, fetchRecorded } from "./fixtures.js";

// 出走6艇の下の「龍神ヒント」（BOA-1814）。1〜3号艇に F 持ちがいる、結果の出ていないレースだけ出す。
// 録画のレースは確定済みなので、結果を外して確定前にする。F の数は race_entries の f_count を差し替える
const RACE = "/race/2026-09-22-02-05";
const ENTRIES = "**/rest/v1/race_entries?*f_count*";

const rows = (flying) =>
  [1, 2, 3, 4, 5, 6].map((boat_number) => ({
    race_id: "2026-09-22-02-05",
    boat_number,
    win_rate: 5,
    local_win_rate: 5,
    global_2rate: 40,
    local_2rate: 40,
    global_3rate: 55,
    local_3rate: 55,
    f_count: flying.includes(boat_number) ? 1 : 0,
    l_count: 0,
  }));

const beforeResult = (page) =>
  page.route("**/api/predictions/**", async (route) => {
    const json = await (await fetchRecorded(route)).json();
    for (const race of json.races) race.result = null;
    await route.fulfill({ json });
  });

async function open(page, flying, path = RACE) {
  await beforeResult(page);
  await page.route(ENTRIES, (route) => route.fulfill({ json: rows(flying) }));
  await page.goto(path);
  await expect(page.getByTestId("race-entrants").locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
}

for (const width of [320, 375, 1440]) {
  test(`${width}px: 2号艇が F 持ちなら2列の表の1行で、両方の率とレース数と期間を出し、押すと TC-T4 が開く`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [2]);
    const hint = page.getByTestId("race-hint");
    const table = hint.getByRole("table", { name: "龍神ヒント" });
    await expect(table.getByRole("columnheader", { name: "当てはまる時" })).toBeVisible();
    const row = table.getByRole("row", { name: /F持ち/ });
    await expect(row.getByRole("rowheader")).toContainText("3〜6号艇が1着");
    await expect(row.getByRole("cell").nth(0)).toHaveText("32.9%59,126レース中");
    await expect(row.getByRole("cell").nth(1)).toHaveText("30.8%358,551レース中");
    await expect(hint).toContainText("過去のレース・全24場・2019年5月〜2026年12月26日");
    await expect(hint).not.toContainText("各行は艇ごと");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 1440) expect((await table.boundingBox()).width).toBeLessThanOrEqual(720);
    // 行のボタン以外（数字の上）を押しても開く
    await row.getByRole("cell").nth(0).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("2号艇 F1");
    // 画面の下の移動の帯が、シートの一番下を隠さない
    expect(await page.evaluate(() => Boolean(document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 5)?.closest(".ta-sheet-bg")))).toBe(true);
    await expect(sheet).toContainText("F持ちがスタートを控えるかは、ここでは調べていない");
    const sheetRows = sheet.getByRole("row");
    await expect(sheetRows).toHaveCount(4);
    await expect(sheetRows.nth(1).getByRole("cell").nth(0)).toHaveText("47.3%59,320レース中");
    await expect(sheetRows.nth(2)).toHaveAttribute("aria-current", "true");
    await expect(sheetRows.nth(2).getByRole("cell").nth(1)).toHaveText("30.8%358,551レース中");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  });
}

test("1〜3号艇に F 持ちがいなければ、欄ごと出さない（4号艇の F は数えない）", async ({ page }) => {
  await open(page, [4]);
  // 札（F1）が出た＝取得が済んだ後で、欄が無いことを見る
  await expect(page.getByTestId("race-entrants").locator('[data-kind="flying"]')).toHaveCount(1, { timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});

test("結果の出たレースには出さない", async ({ page }) => {
  await page.route(ENTRIES, (route) => route.fulfill({ json: rows([2]) }));
  await page.goto(RACE);
  await expect(page.getByTestId("race-entrants").locator('[data-kind="flying"]')).toHaveCount(1, { timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});

test("2艇は2行と別々の値の断り、3艇目も印を出して押すと読める", async ({ page }) => {
  await open(page, [1, 2, 3]);
  const hint = page.getByTestId("race-hint");
  await expect(hint.getByRole("rowheader")).toHaveCount(2);
  await expect(hint).toContainText("各行は艇ごとの割合で、F持ちが重なるレースに絞った値ではありません。");
  await hint.getByText("3号艇もF持ち").click();
  await expect(page.getByRole("dialog")).toContainText("3号艇 F1");
});

test("F 数の取得に失敗したら、欄を黙って消さずに失敗を出し、もう一度で取り直す", async ({ page }) => {
  let ok = false;
  await beforeResult(page);
  await page.route(ENTRIES, (route) =>
    ok ? route.fulfill({ json: rows([2]) }) : route.fulfill({ status: 400, json: { message: "stub" } }),
  );
  await page.goto(RACE);
  const alert = page.getByRole("alert").filter({ hasText: "龍神ヒント" });
  await expect(alert).toBeVisible({ timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
  ok = true;
  await alert.getByRole("button").click();
  await expect(page.getByTestId("race-hint")).toBeVisible();
});

test("F の取得が遅れて欄が後から出ても、ページの layout-shift の合計が小さい", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    window.__shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await beforeResult(page);
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(ENTRIES, async (route) => {
    await gate;
    await route.fulfill({ json: rows([1, 2]) });
  });
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible({ timeout: 25000 });
  release();
  await expect(page.getByTestId("race-hint")).toBeVisible();
  await page.waitForTimeout(1500);
  // CLS の「良」の上限 0.1 より小さい目安（根拠なし）。race-detail-entrants-cls-layout.spec.js と同じ値
  expect(await page.evaluate(() => window.__shift)).toBeLessThan(0.02);
});

test("日本語でない画面には出さない", async ({ page }) => {
  await open(page, [2], `/en${RACE}`);
  await expect(page.getByTestId("race-entrants").locator('[data-kind="flying"]')).toHaveCount(1, { timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});
