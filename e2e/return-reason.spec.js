import { test, expect, e2eTodayJST } from "./fixtures.js";

/**
 * 初回の訪問者への案内「今節の続き」（docs/design/return-reason/、BOA-1747）。
 * 新規の端末の出走表の直下に1枚。☆で文が変わる・閉じたら二度と出ない・2日目の端末・off の組・最終日には出ない。
 * 開催日程に左右されないよう、予測の応答と節の日程（race_series）をテストの中で組み立てて返す
 */

const VENUE = 12; // 住之江
// 日付は試験の中で求める（最上位で録画の時刻を読むと、録画の無い一覧の job（--list）が落ちる）
const today = () => e2eTodayJST();
const raceId = () => `${today()}-12-08`;
const addDays = (n) =>
  new Date(Date.parse(`${today()}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const entries = [1, 2, 3, 4, 5, 6].map((number) => ({
  number, racerId: 9000 + number, name: `選手${number}`, grade: "A1",
}));

// fixture が Cookie の同意（rejected）を先に入れるので、そのままでは既存の端末（legacy）に見える。
// 新規の端末は初回の日を今日にして始める（legacy の判定そのものは verify-return-reason.js と下の「既存の端末」）
async function setup(page, { endIn = 2, random = 0.1, firstDayIn = 0, seriesDay = 6 - endIn } = {}) {
  const store = firstDayIn === null ? {} : { "boatai-user:first-day": addDays(firstDayIn) };
  await page.addInitScript(({ store }) => {
    if (sessionStorage.getItem("rr-setup")) return; // 読み込み直しでは保存を戻さない
    sessionStorage.setItem("rr-setup", "1");
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  }, { store });
  await page.addInitScript(({ random }) => {
    Math.random = () => random;
    window.rrEvents = [];
    window.gtag = (...args) => window.rrEvents.push(args);
  }, { random });
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({
      json: {
        generatedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        races: [{
          raceId: raceId(), venueCode: VENUE, venue: "住之江", raceNumber: 8, startTime: "23:50",
          raceGrade: "G1", seriesDay, isFinalDay: endIn === 0, cancellationStatus: null, entries, predictions: {},
        }],
      },
    }),
  );
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  const end = addDays(endIn);
  const start = addDays(endIn - 5);
  await page.route("**/rest/v1/race_series**", (route) =>
    route.fulfill({
      status: 200,
      json: [{
        venue_code: VENUE, start_date: start, end_date: end, total_days: 6, title: null,
        grade: "G1", class_code: "G1", kind: "g1",
      }],
    }),
  );
}

const card = (page) => page.locator(".meet-next-card");
const events = (page, name) =>
  page.evaluate((name) => window.rrEvents.filter((e) => e[1] === name), name);

test("新規の端末: 出走表の直下に出て、☆で文が変わり、効きの記録を送る", async ({ page }) => {
  await setup(page);
  await page.goto(`/race/${raceId()}`);
  await expect(card(page)).toBeVisible({ timeout: 30000 });
  await expect(card(page).locator(".meet-next-card__lead")).toContainText("住之江の今節は");
  await expect(card(page).locator(".meet-next-card__lead em")).toContainText("の優勝戦まで、あと2日");
  // 出走表の直下（出走表より下、枠番の傾向より上）
  const order = await page.evaluate(() => {
    const els = [".data-race-table", ".meet-next-card"].map((s) => document.querySelector(s));
    return els.every(Boolean) && (els[0].compareDocumentPosition(els[1]) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  expect(order).toBe(true);
  await expect.poll(() => events(page, "return_effect_start"))
    .toEqual([["event", "return_effect_start", { rc_cell: "on_meet" }]]);
  expect(await events(page, "return_card_view")).toEqual([["event", "return_card_view", { rc_cell: "meet" }]]);

  const star = card(page).locator(".meet-next-card__star");
  const box = await star.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(star).toContainText("お気に入りに登録中");
  await expect(card(page).locator(".meet-next-card__done")).toContainText("トップの「お気に入りの会場」");
  await expect(card(page).locator(".meet-next-card__note")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("boatai-user:favorites:v1")).venues)).toEqual([VENUE]);
  expect(await events(page, "favorite_add"))
    .toEqual([["event", "favorite_add", { fav_type: "venue", fav_entry: "return_card", fav_count: 1 }]]);
  // この1枚から押したときはトーストを重ねない
  await expect(page.getByText("開催はトップに出る")).toHaveCount(0);
});

test("今節タブへ移り、閉じたら読み込み直しても出ない", async ({ page }) => {
  await setup(page);
  await page.goto(`/race/${raceId()}`);
  await expect(card(page)).toBeVisible({ timeout: 30000 });
  await card(page).locator(".meet-next-card__link").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("tab")).toBe("meet");
  expect(await events(page, "return_card_action"))
    .toEqual([["event", "return_card_action", { rc_cell: "meet", rc_action: "meet_tab" }]]);

  await page.locator(".race-tabs-btn", { hasText: "基本情報" }).first().click();
  await expect(card(page)).toBeVisible({ timeout: 30000 });
  await card(page).getByRole("button", { name: "この案内を閉じる" }).click();
  await expect(card(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".data-race-table")).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await expect(card(page)).toHaveCount(0);
});

for (const [name, options, start] of [
  ["2日目の端末", { firstDayIn: -1 }, []],
  ["既存の端末（同意の答えがある）", { firstDayIn: null }, []],
  ["off の組（記録だけ送る）", { random: 0.9 }, [["event", "return_effect_start", { rc_cell: "off_meet" }]]],
  ["節の最終日", { endIn: 0 }, []],
  ["順延した節（公式の日目が予定の暦より1日遅い）", { seriesDay: 3 }, []],
]) {
  test(`${name}には出さない`, async ({ page }) => {
    await setup(page, options);
    await page.goto(`/race/${raceId()}`);
    await expect(page.locator(".data-race-table")).toBeVisible({ timeout: 30000 });
    await expect.poll(() => events(page, "return_effect_start"), { timeout: 5000 }).toEqual(start);
    await page.waitForTimeout(1000);
    await expect(card(page)).toHaveCount(0);
  });
}
