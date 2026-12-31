import { test, expect } from "./fixtures.js";

/**
 * 会場ページの各レースの帯に、公式の札「進入固定」「安定板使用」（race_conditions.race_labels）を出す。
 * 札なし・未取得・取得の失敗では何も出さない。予測は録画、札の読みだけを差し替える
 */
const DATE = "2026-09-27";
const idOf = (n) => `${DATE}-20-${n}`;
const LABELS_URL = /\/rest\/v1\/race_conditions\?.*race_labels/;

async function open(page, answer, width) {
  await page.setViewportSize({ width, height: 812 });
  await page.route(LABELS_URL, answer);
  await page.goto(`/races/${DATE}/20`);
  const cards = page.locator(".race-grid > .race-card");
  await expect(cards).toHaveCount(12, { timeout: 25000 });
  return cards;
}
const chips = (scope) => scope.locator("[data-testid^='race-label-']");

for (const width of [375, 393, 1440]) {
  test(`${width}px: 札のあるレースの帯にだけ出て、横にはみ出さない`, async ({ page }) => {
    const rows = [
      { race_id: idOf(12), race_labels: ["進入固定", "安定板使用"] },
      { race_id: idOf(11), race_labels: ["安定板使用"] },
      { race_id: idOf(10), race_labels: [] },
      { race_id: idOf("09"), race_labels: null },
    ];
    const cards = await open(page, (r) => r.fulfill({ json: rows }), width);
    await expect(chips(cards.nth(11).locator(".race-card-header"))).toContainText(["進入固定", "安定板使用"]);
    await expect(chips(cards.nth(10))).toContainText(["安定板使用"]);
    await expect(chips(page)).toHaveCount(3);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("札の取得に失敗しても一覧は出て、札は出さない", async ({ page }) => {
  await open(page, (r) => r.fulfill({ status: 500, json: { message: "x" } }), 375);
  await expect(chips(page)).toHaveCount(0);
});

test("375px: 札があっても1段目（種別・締切）は札の無いレースと同じ高さで、札は次の段に並ぶ", async ({ page }) => {
  const both = [{ race_id: idOf(12), race_labels: ["進入固定", "安定板使用"] }];
  const cards = await open(page, (r) => r.fulfill({ json: both }), 375);
  await expect(chips(cards.nth(11))).toHaveCount(2);
  const y = (n) =>
    cards.nth(n).evaluate((card) => {
      const top = (s) => Math.round(card.querySelector(s).getBoundingClientRect().top - card.getBoundingClientRect().top);
      const tops = [...card.querySelectorAll("[data-testid^='race-label-']")].map((e) => Math.round(e.getBoundingClientRect().top));
      return { info: top(".race-info"), number: top(".race-number"), labelRows: new Set(tops).size };
    });
  const [labeled, plain] = [await y(11), await y(9)];
  expect({ info: labeled.info, number: labeled.number }).toEqual({ info: plain.info, number: plain.number });
  expect(labeled.labelRows).toBe(1);
});

test("札は予想の応答を待たずに読み、一覧と一緒に出る（後から表が下がらない）", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let reads = 0;
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route(LABELS_URL, (r) => {
    reads += 1;
    return r.fulfill({ json: [{ race_id: idOf("01"), race_labels: ["進入固定"] }] });
  });
  await page.route("**/api/predictions/**", async (r) => {
    await held;
    await r.fallback();
  });
  const answered = page.waitForResponse(LABELS_URL);
  await page.goto(`/races/${DATE}/20`);
  await answered; // 予想を止めたままでも札の応答が届く
  // 塊が画面に入った最初のコマから、表の位置を記録する
  await page.evaluate(() => {
    window.__tops = [];
    const tick = () => {
      const card = document.querySelector(".race-grid > .race-card");
      const table = card?.querySelector("table");
      if (table) window.__tops.push(Math.round(table.getBoundingClientRect().top - card.getBoundingClientRect().top));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  release();
  await expect(chips(page.locator(".race-grid > .race-card").first())).toHaveCount(1, { timeout: 25000 });
  await page.waitForTimeout(500);
  expect(new Set(await page.evaluate(() => window.__tops)).size).toBe(1);
  expect(reads).toBe(1);
});
