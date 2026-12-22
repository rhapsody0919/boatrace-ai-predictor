// /my のレースボード（PC 1440px、高さをそろえる並び）: 中身が長いスタートは1行を全幅で使い、展示・水面は横に並んで、
// どの部品の下にも大きな空きが出ない（展示が隣のスタートに引き伸ばされ、下に約500pxの空きが出ていた）。
// 保存した並びは変えない。幅を選んだ板（--sized）では選んだ幅のまま。録画の日の戸田1R
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const KEY = "boatai-user:layout:myRace";
const open = async (page, items) => {
  test.setTimeout(120000);
  await page.addInitScript(([key, value]) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, [KEY, JSON.stringify({ version: 1, scene: "myRace", items })]);
  await page.goto("/my?race=2026-12-05-02-01", { waitUntil: "domcontentloaded" });
  await expect(page.locator('[data-card="myRace.before.start"] .drt-table')).toBeVisible({ timeout: 40000 });
  await expect(page.locator('[data-card="myRace.before"] .drt-table')).toBeVisible({ timeout: 40000 });
  await expect(page.locator('[data-card="myRace.before.water"] .drt-table')).toBeVisible({ timeout: 40000 });
};
const box = (page, card) => page.locator(`[data-card="${card}"]`).boundingBox();

test("PC: スタートは全幅の段、展示と水面は横に並び、どの部品の下にも大きな空きが無い", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC（1200px 以上）の並び"));
  const items = [{ card: "myRace.before" }, { card: "myRace.before.water" }, { card: "myRace.before.start" }];
  await open(page, items);
  const [before, water, start, board] = await Promise.all([box(page, "myRace.before"), box(page, "myRace.before.water"), box(page, "myRace.before.start"), page.getByTestId("my-race-board").boundingBox()]);
  expect(start.width, "スタートは板いっぱい").toBeGreaterThan(board.width - 4);
  expect(Math.abs(before.y - water.y), "展示と水面は同じ段").toBeLessThan(2);
  expect(start.y, "スタートはその下の段").toBeGreaterThan(before.y + before.height - 2);
  const slack = await page.locator(".my-part").evaluateAll((parts) => parts.map((p) => {
    const body = p.querySelector(".my-part__body") ?? p;
    return Math.round(p.getBoundingClientRect().bottom - (body.getBoundingClientRect().top + body.scrollHeight));
  }));
  for (const s of slack) expect(s, `部品の下の空き ${slack}`).toBeLessThan(200);
  expect(JSON.parse(await page.evaluate((k) => localStorage.getItem(k), KEY)).items, "保存した並びは変えない").toEqual(items);
});

test("PC: 幅を選んだ板（保存に span がある）では、スタートも選んだ幅のまま", async ({ page }) => {
  test.skip(page.viewportSize().width < 1200, viewportSkipReason("PC（1200px 以上）の並び"));
  await open(page, [{ card: "myRace.before", span: 2 }, { card: "myRace.before.start", span: 1 }, { card: "myRace.before.water" }]);
  const [start, board] = await Promise.all([box(page, "myRace.before.start"), page.getByTestId("my-race-board").boundingBox()]);
  expect(start.width, "span 1（1/3）のまま").toBeLessThan(board.width / 2);
});
