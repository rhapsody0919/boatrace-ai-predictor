import { test, expect } from "./fixtures.js";

// 返事が来ずに諦めた F・L の読みは、再読み込みで使い回さずに取り直す。後から届いた前の返事で新しい値を上書きしない
const RACE = "/race/2026-12-05-12-11";
const rows = (fCount) =>
  [1, 2, 3, 4, 5, 6].map((n) => ({
    boat_number: n,
    win_rate: 5 + n / 10,
    local_win_rate: 5,
    global_2rate: 30,
    local_2rate: 30,
    global_3rate: 50,
    local_3rate: 50,
    f_count: n === 1 ? fCount : 0,
    l_count: 0,
  }));

test("諦めた後の再読み込みは取り直し、前の返事が後から届いても上書きしない", async ({ page }) => {
  // 待つ上限（20秒）だけを試験では 3秒に縮める
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => original(fn, ms === 20000 ? 3000 : ms, ...args);
  });
  let count = 0;
  let lastAt = 0;
  // 失敗の印が出ると、印を持つ場所（AI 用コピーの帯の知らせ）が新しく現れて自分で読み直す。そこで先に成功すると印が消えて押せないので、押すまでは失敗を返す
  let healed = false;
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(/\/rest\/v1\/race_entries\?select=[^&]*win_rate%2Clocal_win_rate%2Cglobal_2rate/, async (route) => {
    count += 1;
    lastAt = Date.now();
    const first = count === 1;
    if (first) await held;
    const ok = first || healed;
    await route.fulfill({ status: ok ? 200 : 500, contentType: "application/json", body: JSON.stringify(ok ? rows(first ? 2 : 1) : { message: "x" }) });
  });
  await page.goto(RACE);
  const boat1 = page.getByTestId("race-entrants").locator("li").first();
  const mark = page.locator(".race-entrants__head .flying-rows-missing");
  await expect(mark).toBeVisible({ timeout: 30000 });
  // 後から出る場所（表・AI 用コピー）の読みが出そろってから押す
  await expect(page.locator(".data-race-table")).toBeVisible();
  await expect.poll(() => Date.now() - lastAt, { timeout: 15000 }).toBeGreaterThan(1500);
  healed = true;
  await mark.click();
  await expect(boat1).toContainText("F1");

  const late = page.waitForResponse((r) => r.url().includes("global_2rate"));
  release();
  await late;
  // 読み直した画面は控えから出る。控えが前の返事で上書きされていれば F2 になる
  await page.reload();
  await expect(boat1).toContainText("F1");
  await expect(boat1).not.toContainText("F2");
});
