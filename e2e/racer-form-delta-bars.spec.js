// T-20 案A（オーナー 2026-12-07）: 選手調子は6艇の「全国勝率の約90日前との差」を、0 を中央にした左右の棒で並べる。
// 差は符号つきの数字で、↑↓・上下の色・最良の金枠は付けない（plan.md §14、M 規則2）。今の値と約90日前の値は数字で添える
import { test, expect } from "./fixtures.js";

const RACE_ID = "2026-07-30-04-01";
const URL = `/winning-technique?venue_code=4&race_id=${RACE_ID}&tab=racer`;

// 録画にこのレースの出走表が無いので、6艇の今の勝率と約90日前の勝率を差し替える（上がった艇・下がった艇・約90日前が無い艇を含む）
const NOW = [[1, "上原 崚", 1001, 5.95], [2, "楠 将太郎", 1002, 4.97], [3, "滝沢 芳行", 1003, 5.07], [4, "今泉 澪", 1004, 1.76], [5, "南 佑典", 1005, 5.71], [6, "安河内 将", 1006, 7.05]];
const PAST = { 1001: 5.6, 1002: 5.1, 1003: 5.07, 1004: 2.4, 1006: 6.75 };
async function stubEntries(page) {
  await page.route("**/rest/v1/race_entries*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("race_id=eq.")) {
      return route.fulfill({
        json: NOW.map(([boat_number, player_name, racer_id, win_rate]) => ({ boat_number, player_name, racer_id, win_rate, local_win_rate: win_rate })),
      });
    }
    return route.fulfill({
      json: Object.entries(PAST).map(([racer_id, win_rate]) => ({ race_id: "2026-04-25-04-01", racer_id: Number(racer_id), win_rate })),
    });
  });
}

for (const width of [375, 1440]) {
  test(`${width}px: 選手調子は差の棒で、符号つきの数字と今・約90日前の値を出し、金と矢印を付けない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubEntries(page);
    await page.goto(URL);
    const rows = page.locator(".rfd-row");
    await expect(rows).toHaveCount(6, { timeout: 30000 });

    // 差は符号つき（+ / −、ASCII の - も許す）の小数2桁。0 は「±0.00」（M 規則1 の後）か「0.00」。矢印は無い
    const deltas = (await page.locator(".rfd-delta").allTextContents()).filter(Boolean);
    expect(deltas).toHaveLength(5); // 約90日前の無い5号艇は差を出さない
    for (const d of deltas) expect(d).toMatch(/^([+\-−]\d+\.\d{2}|±?0\.00)$/);
    await expect(page.locator(".rfd-rows")).not.toContainText(/[↑↓→←]/); // 見出しの「→」・軸の「← 下がった｜上がった →」は向きの札で、値の矢印ではない
    await expect(page.locator(".rfd .ind-best")).toHaveCount(0);

    // 棒の向きは差の符号と同じ（正は中央より右、負は左）
    const sides = await rows.evaluateAll((els) =>
      els.flatMap((el) => {
        const bar = el.querySelector(".rfd-bar");
        const axis = el.querySelector(".rfd-axis");
        const d = el.querySelector(".rfd-delta");
        if (!bar || !d || !d.textContent) return [];
        const b = bar.getBoundingClientRect();
        const a = axis.getBoundingClientRect().left;
        const negative = /^[-−]/.test(d.textContent);
        return [{ negative, right: b.left >= a - 1, left: b.right <= a + 1 }];
      }),
    );
    for (const s of sides) expect(s.negative ? s.left : s.right).toBe(true);

    // 差の数字は名前の欄と今の値の欄に重ならず、4px 以上離れる（一番長い棒でも、ファン評価 12/7 P2）
    const overlaps = await rows.evaluateAll((els) =>
      els.flatMap((el) => {
        const d = el.querySelector(".rfd-delta");
        if (!d || !d.textContent) return [];
        const range = document.createRange();
        range.selectNodeContents(d);
        const r = range.getBoundingClientRect(); // 列の箱でなく、数字の文字そのものの幅
        const who = el.querySelector(".rfd-who").getBoundingClientRect();
        const cur = el.querySelector(".rfd-current").getBoundingClientRect();
        return r.left < who.right + 4 || r.right > cur.left - 4 ? [d.textContent] : []; // 4px 以上あける（「2.40-0.64」とくっつかない）
      }),
    );
    expect(overlaps).toEqual([]);

    // 今の全国勝率と約90日前の値は数字で出る
    await expect(rows.first().locator(".rfd-current")).toHaveText(/^\d+\.\d{2}$/);
    await expect(page.locator(".rfd-past").first()).toContainText(/約90日前 \d+\.\d{2}|データなし/);

    // 説明と差の決め方は見出しの「?」の中
    await page.locator(".rfd-title button").click();
    await expect(page.getByRole("note")).toContainText("90〜104日前");

    // 横にはみ出さない
    const overflow = await page.locator(".rfd").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test("選手の行を押すと節ごとの推移へ入る", async ({ page }) => {
  await stubEntries(page);
  await page.goto(URL);
  const row = page.locator(".rfd-row:not([disabled])").first();
  await expect(row).toBeVisible({ timeout: 30000 });
  await row.click();
  await expect(page.locator(".rfd")).toHaveCount(0);
  await expect(page.getByText("レースの一覧に戻る").first()).toBeVisible();
});
