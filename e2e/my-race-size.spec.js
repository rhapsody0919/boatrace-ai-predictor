// /my のレースボードの部品の大きさ（案1.5、オーナー 2026-12-16）。PC（1440px）の ⋯ から幅（4 / 12・6 / 12・8 / 12・12 / 12。12列のうち何列か、4d で「1/3・1/2・2/3・全幅」から言い換え）と高さ（1〜4段）を選ぶと、
// 部品の幅と高さが変わり、保存（item の span・rows、版1のまま）に残る。選ばない部品は今の2列（1/2・中身の高さ）のまま
import { test, expect } from "./fixtures.js";

const KEY = "boatai-user:layout:myRace";
const RACE = "/my?race=2026-12-05-12-11";
const FIRST = "直前情報（展示タイム・展示 ST・部品交換）";
const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);

async function open(page, width) {
  await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(RACE, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("my-race-board")).toBeVisible({ timeout: 20000 });
}
const choose = async (page, name, item) => {
  await part(page, name).getByRole("button", { name: `${name}のメニュー` }).click();
  await page.getByRole("menuitem", { name: "大きさ" }).click(); // 大きさの選びは畳んである
  await page.getByRole("menuitemradio", { name: item, exact: true }).click();
};
const box = async (page, name) => part(page, name).boundingBox();

test("PC: 幅を全幅・1/3 に、高さを2段にすると部品の大きさが変わり、保存に span・rows が残る", async ({ page }) => {
  await open(page, 1440);
  const board = await page.getByTestId("my-race-board").boundingBox();
  const before = await box(page, FIRST);
  expect(Math.abs(before.width - (board.width - 12) / 2)).toBeLessThan(2); // 既定は1/2
  await choose(page, FIRST, "12 / 12");
  expect(Math.abs((await box(page, FIRST)).width - board.width)).toBeLessThan(2);
  await choose(page, FIRST, "4 / 12");
  expect(Math.abs((await box(page, FIRST)).width - (board.width - 24) / 3)).toBeLessThan(2);
  await choose(page, FIRST, "2段");
  expect(Math.abs((await box(page, FIRST)).height - 332)).toBeLessThan(2); // 2段=160×2＋隙間12
  expect((await stored(page)).version).toBe(1);
  expect((await stored(page)).items.find((it) => it.card === "myRace.before")).toMatchObject({ span: 1, rows: 2 });
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(Math.abs((await box(page, FIRST)).height - 332)).toBeLessThan(2); // 再読みで残る
});

test("1/2 と「自動」に戻すと欄が消え、狭い幅（768px）では大きさの選びも効きもしない", async ({ page }) => {
  await open(page, 1440);
  await choose(page, FIRST, "8 / 12");
  await choose(page, FIRST, "6 / 12（既定）");
  await choose(page, FIRST, "3段");
  await choose(page, FIRST, "自動（中身の高さ・既定）");
  expect((await stored(page)).items.find((it) => it.card === "myRace.before")).toEqual({ card: "myRace.before" });
  await choose(page, FIRST, "4段");
  await page.setViewportSize({ width: 768, height: 1000 });
  await part(page, FIRST).getByRole("button", { name: `${FIRST}のメニュー` }).click();
  await expect(page.getByRole("menuitemradio", { name: "12 / 12" })).toBeHidden();
  expect((await box(page, FIRST)).height).toBeLessThan(600); // 4段（676px）の高さは当たらない
});

test("自動の部品は中身の高さを段に切り上げて吸着し、段を決めた部品は隣の部品に引かれて伸びない", async ({ page }) => {
  await open(page, 1440);
  const names = await page.getByTestId("my-race-board").locator(".my-part__title h2").allTextContents();
  await choose(page, names[3], "4 / 12"); // 大きさを選んだ板だけ格子（段の吸着）で並べる。選ばない板は今まで通り同じ行の高さがそろう
  await expect.poll(async () => {
    const hs = [];
    for (const n of names) hs.push((await box(page, n)).height);
    return hs.every((h) => Math.abs(((h + 12) / 172) - Math.round((h + 12) / 172)) < 0.02); // 段（160px＋隙間12px）の整数倍
  }).toBe(true);
  await choose(page, names[1], "1段");
  expect(Math.abs((await box(page, names[1])).height - 160)).toBeLessThan(2);
  await choose(page, names[1], "3段");
  expect(Math.abs((await box(page, names[1])).height - 504)).toBeLessThan(2); // 3段=160×3＋隙間24。同じ行の部品が背が高くても変わらない
});

test("768px では段の数（--my-rows）を測らず、grid-row の span も付かない", async ({ page }) => {
  await open(page, 768);
  const first = page.locator(".my-part").first();
  await expect(first).toBeVisible();
  expect(await first.evaluate((el) => el.style.getPropertyValue("--my-rows"))).toBe("");
  expect(await first.evaluate((el) => getComputedStyle(el).gridRowStart)).toBe("auto");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(() => first.evaluate((el) => el.style.getPropertyValue("--my-rows"))).not.toBe(""); // 広げると測る
});
