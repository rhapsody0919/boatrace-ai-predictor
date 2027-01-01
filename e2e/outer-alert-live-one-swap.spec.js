// 展示の前に開いたままで展示の値が入ったら、前の走の順位まで読み終えるまで「発表前」と1着の見込みを残し、1回で差し替える。順位の失敗・遅れでは展示タイムを止めない
import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const BOATS = [1, 2, 3, 4, 5, 6];
const PRE = BOATS.map((b) => ({ race_id: RACE_ID, boat_number: b, exhibition_time: null, start_timing: null, today_weight: 52, is_absent: false, exhibition_course: null }));

/** 展示の前の形で開き、release() の後の読み直しで展示の値を返す。ranks は前の走の順位の読み方 */
async function openBeforeExhibition(page, ranks) {
  await serve(page);
  let released = false;
  const gate = (pattern, body) => page.route(pattern, (route) => (released ? route.fallback() : route.fulfill({ json: body })));
  await gate(`**/rest/v1/exhibition_data*race_id=eq.${RACE_ID}*`, PRE);
  await gate("**/rest/v1/outer_alert_live*", []);
  await gate("**/rest/v1/race_original_exhibition*", []);
  // 前の走の展示の行（今節の前の走の順位の読み）
  await page.route("**/rest/v1/exhibition_data*2027-01-09-09-02*", ranks);
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByTestId("oalv")).toContainText("発表前", { timeout: 40000 });
  // カードの高さが変わった回数と、1着の見込みが消えた回数を数える
  await page.getByTestId("oalv").evaluate((card) => {
    window.seen = { heights: [card.offsetHeight], lost: 0 };
    const check = () => {
      if (card.offsetHeight !== window.seen.heights.at(-1)) window.seen.heights.push(card.offsetHeight);
      if (!card.querySelector('[data-testid="oalv-forecast"]')) window.seen.lost += 1;
    };
    new MutationObserver(check).observe(card, { childList: true, subtree: true, characterData: true });
    new ResizeObserver(check).observe(card);
  });
  return async () => {
    released = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  };
}

for (const width of [375, 1440]) {
  test(`${width}px: 順位の読みが遅い間は展示の前の形のままで、高さが変わるのは1回`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let answer;
    const held = new Promise((resolve) => (answer = resolve));
    const release = await openBeforeExhibition(page, async (route) => {
      await held;
      await route.fallback();
    });
    const asked = page.waitForRequest((r) => r.url().includes("2027-01-09-09-02") && r.url().includes("exhibition_data"));
    await release();
    await asked;
    await page.waitForTimeout(800);
    await expect(page.getByTestId("oalv")).toContainText("発表前");
    await expect(page.getByTestId("oalv-forecast")).toBeVisible();
    answer();
    await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 30000 });
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => window.seen);
    expect(seen.lost).toBe(0);
    expect(seen.heights).toHaveLength(2);
  });
}

for (const [name, ranks] of [
  ["失敗", (route) => route.fulfill({ status: 500, json: { message: "boom" } })],
  ["返らない", () => {}],
]) {
  test(`順位の読みが${name}でも、展示タイムは出て順位は「－」`, async ({ page }) => {
    const release = await openBeforeExhibition(page, ranks);
    await release();
    const row = page.getByTestId("oalv-boat-1");
    await expect(row).toContainText("6.87", { timeout: 30000 });
    await expect(row.locator(".oalv-cells > span").first()).toHaveText("－");
    await expect(page.getByTestId("oalv").getByRole("alert")).toHaveCount(0);
  });
}
