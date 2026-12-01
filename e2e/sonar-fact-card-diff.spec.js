// 龍神ソナーの差がつく材料のカードの札は判定語でなく符号つきの「差 +Nポイント」。偶然の幅を超えた差だけ金の字、
// 畳んだカードに「件数の少ない側 N件」、並びの名は「差の大きい順 ?」、棒の下は「今日と同じ1位のとき: 54%（205/380件）」
// （plan.md §14、G1 束9 R-79、オーナー承認 2026-12-01）
import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

const DATE = "2026-09-22";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: `${DATE}-09-01`,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "G1",
      raceStage: "準優勝戦",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

async function open(page, width) {
  // 開発サーバーの初回の読み込みは手元の負荷で60秒を超えることがある（ほかの e2e と同じく時間を延ばす）
  test.slow();
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
    localStorage.setItem("boatai-user:analogy-finder-preview", "1");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await routeAnalogyV16(page, { preview: true });
  await page.route("**/api/analogy/contribution*", (route) =>
    route.fulfill({ json: { available: false, stageMissing: true } }),
  );
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
  return page.getByRole("region", { name: /龍神ソナー/ });
}

for (const width of [375, 1440]) {
  test(`${width}px: カードの札は符号つきの差、偶然の幅を超えた差だけ金、畳んだカードに少ない側の件数`, async ({ page }) => {
    const section = await open(page, width);
    const cards = section.locator(".af-cards > [data-testid='analogy-fact-card']");
    await expect(cards.first()).toBeVisible();
    const gold = await page.evaluate(() => {
      const s = document.createElement("span");
      s.style.color = "var(--brand-accent-primary)";
      document.querySelector(".af-v16").appendChild(s);
      const c = getComputedStyle(s).color;
      s.remove();
      return c;
    });
    const levels = [];
    for (const c of await cards.all()) {
      const level = await c.getAttribute("data-level");
      levels.push(level);
      if (level === "none") continue;
      const judge = c.locator(".af-card-judge");
      await expect(judge).toHaveText(/^差 (\+[1-9]\d*|\u2212[1-9]\d*|±0)ポイント/);
      await expect(c.locator(".af-card-few")).toHaveText(/^件数の少ない側 [\d,]+件$/);
      // 偶然の幅を超えた差（large・some・small）は金の字、重なる差（unclear）は灰の字
      const color = await judge.evaluate((el) => getComputedStyle(el).color);
      // 札の差は、表示している2つの率の引き算と一致する（ファン評価 2026-12-01）
      const [hi, lo] = await c.locator(".af-card-brief b").allInnerTexts();
      const d = parseInt(hi) - parseInt(lo);
      const txt = (await c.locator(".af-card-judge b").innerText()).replace("\u2212", "-").replace("±", "");
      expect(Number(txt)).toBe(d);
      if (level === "unclear") expect(color).not.toBe(gold);
      else expect(color).toBe(gold);
    }
    // 固定の応答に、金の札と灰の札の両方がある（色の分け方を空振りさせない）
    expect(levels).toContain("unclear");
    expect(levels.some((l) => ["large", "some", "small"].includes(l))).toBe(true);
    await expect(section).not.toContainText("差がはっきりしている順");
    await expect(section).not.toContainText("ぶれ幅が重なる）");
    const order = section.locator("h4.af-h4", { hasText: "差の大きい順" });
    await order.locator(".term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText("偶然の差かもしれない項目は後ろに回します");
    await order.locator(".term-hint__button").click();
    const hit = section.getByTestId("analogy-today-hit").first();
    await expect(hit).toHaveText(/^今日と同じ\d位のとき: \d+%（[\d,]+\/[\d,]+件）$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
