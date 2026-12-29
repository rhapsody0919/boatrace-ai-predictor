import { test, expect } from "./fixtures.js";

// 出走6艇の下の「龍神ヒント」（BOA-1814）。1〜3号艇に F 持ちがいるレースだけ出す。race_entries の f_count を差し替える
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

async function open(page, flying, path = RACE) {
  await page.route(ENTRIES, (route) => route.fulfill({ json: rows(flying) }));
  await page.goto(path);
  await expect(page.getByTestId("race-entrants").locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
}

for (const width of [375, 1440]) {
  test(`${width}px: 2号艇が F 持ちなら1行だけ出し、率・レース数・期間を添えて、押すと TC-T4 が開く`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [2]);
    const hint = page.getByTestId("race-hint");
    await expect(hint.getByRole("button")).toHaveCount(1);
    await expect(hint).toContainText("3〜6号艇が1着だったのは32.9%（59,126レース中）、2号艇がF持ちでないと30.8%");
    await expect(hint.getByRole("heading")).toContainText("龍神ヒント");
    await expect(hint).toContainText("過去のレース・全24場・2019年5月〜2026年12月26日");
    await hint.getByRole("button").click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("2号艇 F1");
    // 画面の下の移動の帯が、シートの一番下を隠さない
    expect(await page.evaluate(() => Boolean(document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 5)?.closest(".ta-sheet-bg")))).toBe(true);
    await expect(sheet).toContainText("1号艇がF持ち: 2〜6号艇の1着 47.3%（59,320レース中）。F持ちでないとき 44.8%（358,357レース中）");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(hint.getByRole("button")).toBeFocused();
  });
}

test("1〜3号艇に F 持ちがいなければ、欄ごと出さない（4号艇の F は数えない）", async ({ page }) => {
  await open(page, [4]);
  // 札（F1）が出た＝取得が済んだ後で、欄が無いことを見る
  await expect(page.getByTestId("race-entrants").locator('[data-kind="flying"]')).toHaveCount(1, { timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});

test("2艇いれば2行、3艇でも内の2艇だけ", async ({ page }) => {
  await open(page, [1, 2, 3]);
  const buttons = page.getByTestId("race-hint").getByRole("button");
  await expect(buttons).toHaveCount(2);
  await expect(buttons.nth(0)).toContainText("2〜6号艇が1着だったのは47.3%");
  await expect(buttons.nth(1)).toContainText("3〜6号艇が1着だったのは32.9%");
});

test("F 数の取得に失敗したら、欄を黙って消さずに失敗を出し、もう一度で取り直す", async ({ page }) => {
  let ok = false;
  await page.route(ENTRIES, (route) =>
    ok ? route.fulfill({ json: rows([2]) }) : route.fulfill({ status: 400, json: { message: "stub" } }),
  );
  await page.goto(RACE);
  const alert = page.getByRole("alert").filter({ has: page.getByRole("button") }).first();
  await expect(alert).toBeVisible({ timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
  ok = true;
  await alert.getByRole("button").click();
  await expect(page.getByTestId("race-hint")).toBeVisible();
});

test("日本語でない画面には出さない", async ({ page }) => {
  await open(page, [2], `/en${RACE}`);
  await expect(page.getByTestId("race-entrants").locator('[data-kind="flying"]')).toHaveCount(1, { timeout: 25000 });
  await expect(page.getByTestId("race-hint")).toHaveCount(0);
});
