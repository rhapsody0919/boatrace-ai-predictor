import { test, expect } from "./fixtures.js";

// 出走6艇の札の束（オーナー 2026-12-19「イン屋を先に」: F・L → イン屋 → 新人 → 地元）。
// 札の根拠は札に書かず、見出しの「?」の中（イン屋は選手ごとの前付けの走数、新人は1年目・2年目）。
// 767px 以下は先頭の2つまで＋「+N」で、押すと同じ行の中で全部開く。札が遅れて届いても行の高さは動かない
// （layout/race-detail-entrants-cls-layout.spec.js）。戸田5R（確定済み。race-entrants-inya.spec.js と同じレース）
const RACE = "/race/2026-09-22-02-05";
const COUNTS = "**/rest/v1/rpc/get_racer_front_taking_counts*";
const INYA = '[data-kind="inya"]';

// 4号艇に F1・L1・イン屋の3つ、5号艇にイン屋だけ。race_entries の f_count・l_count の読みを差し替える
async function stub(page) {
  await page.route(COUNTS, (route) => {
    const ids = route.request().postDataJSON().p_racer_ids;
    return route.fulfill({
      json: [ids[3], ids[4]].map((racer_id) => ({ racer_id, runs: 40, taken: 20 })),
    });
  });
  await page.route("**/rest/v1/race_entries?*f_count*", (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5, 6].map((boat_number) => ({
        race_id: "2026-09-22-02-05",
        boat_number,
        win_rate: 5,
        local_win_rate: 5,
        global_2rate: 40,
        local_2rate: 40,
        global_3rate: 55,
        local_3rate: 55,
        f_count: boat_number === 4 ? 1 : 0,
        l_count: boat_number === 4 ? 1 : 0,
      })),
    }),
  );
}

test("札は F・L → イン屋の順で名前の右に並び、根拠は見出しの「?」の中に出る", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await stub(page);
  await page.goto(RACE);
  const items = page.getByTestId("race-entrants").locator(".race-entrants__item");
  await expect(items).toHaveCount(6, { timeout: 25000 });
  await expect(items.nth(3).locator(".rlb__chip")).toHaveCount(3, { timeout: 25000 });
  const kinds = await items.nth(3).locator(".rlb__chip").evaluateAll((els) => els.map((e) => e.dataset.kind));
  expect(kinds).toEqual(["flying", "late", "inya"]);
  await expect(items.nth(3).locator(".rlb__chip").first()).toHaveText("F1");
  await expect(items.nth(4).locator(".rlb__chip")).toHaveText(["イン屋"]);
  // 札の横に事実は出さない（イン屋の「前付け N走中n走」は「?」の中）
  await expect(page.locator(".race-entrants__inya-facts")).toHaveCount(0);
  await page.locator(".race-entrants__head .term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("札「イン屋」");
  await expect(popover).toContainText("前付け 40走中20走");
  // 札の根拠の範囲（旧 race-entrants-inya-facts.spec.js から引き継ぐ。基準の数字は frontTaking.js の定数から出す）
  await expect(popover).toContainText("このレースより前の、2年以内");
  await expect(popover).toContainText("1号艇の走は入れません");
  await expect(popover).toContainText("20走以上");
  await expect(popover).toContainText("30%以上");
  await expect(popover).not.toContainText("数え");
});

for (const width of [375, 320]) {
  test(`${width}px: 札が3つなら2つまで＋「+1」で、押すと全部が同じ行の中に開き、横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stub(page);
    await page.goto(RACE);
    const item = page.getByTestId("race-entrants").locator(".race-entrants__item").nth(3);
    const chips = item.locator(".rlb__chip");
    await expect(chips).toHaveCount(3, { timeout: 25000 });
    await expect(chips.nth(0)).toBeVisible();
    await expect(chips.nth(1)).toBeVisible();
    await expect(chips.nth(2)).toBeHidden();
    const more = item.getByRole("button", { name: /1/ });
    await expect(more).toHaveText("+1");
    // 押せる範囲は 44px 以上
    const box = await more.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const b = getComputedStyle(el, "::before");
      return { h: r.height + 2 * Math.abs(parseFloat(b.top)), w: r.width };
    });
    expect(box.h).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(chips.nth(2)).toBeVisible();
    await expect(item.locator(".rlb__more")).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${width}px: ページの横スクロール`).toBeLessThanOrEqual(0);
    // 開いた札は欄の右の端を越えない
    const spill = await item.evaluate((li) => {
      const list = li.closest('[data-testid="race-entrants"]').getBoundingClientRect();
      return Math.max(...[...li.querySelectorAll(".rlb__chip")].map((c) => c.getBoundingClientRect().right - list.right));
    });
    expect(spill).toBeLessThanOrEqual(1);
  });
}

test("イン屋の札が付く選手がいなければ、イン屋の札も「?」の中のイン屋の説明も出ない", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.route(COUNTS, (route) => route.fulfill({ json: [] }));
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
  // 新人の札は選手の登録期で付くので、6号艇に出ていればそれを待ってから「?」を開く（「?」は札の根拠が1つでもあれば出る）
  await expect(entrants.locator('[data-kind="rookie"]').first()).toBeVisible({ timeout: 25000 });
  await expect(entrants.locator(INYA)).toHaveCount(0);
  await page.locator(".race-entrants__head .term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover).toContainText("新人:");
  await expect(popover).not.toContainText("札「イン屋」");
});

test("札が1つも付かないレース（イン屋なし・F・L なし・新人なし）では、見出しの「?」自体が出ない", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.route(COUNTS, (route) => route.fulfill({ json: [] }));
  // 新人の札は全選手の一覧（racer_profiles）の登録期で決まる。空にして新人を無くす
  await page.route("**/rest/v1/racer_profiles*", (route) => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/race_entries?*f_count*", (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5, 6].map((boat_number) => ({
        race_id: "2026-09-22-02-05",
        boat_number,
        win_rate: 5,
        local_win_rate: 5,
        global_2rate: 40,
        local_2rate: 40,
        global_3rate: 55,
        local_3rate: 55,
        f_count: 0,
        l_count: 0,
      })),
    }),
  );
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
  // 札は遅れて届くので、取得が済んだことを見てから「出ない」を確かめる（先に確かめると何も無くて通ってしまう）
  await page.waitForLoadState("networkidle");
  await expect(entrants.locator(".rlb")).toHaveCount(0);
  await expect(page.locator(".race-entrants__head .term-hint__button")).toHaveCount(0);
});
