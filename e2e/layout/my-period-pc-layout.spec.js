// /my のレースボードの期別の勝率の図の PC 表示（オーナー 2026-12-16「文字が小さい。グラフが横幅を使い切らない」）。
// 1200px 以上で、(1) 図が部品の本体の幅いっぱい、(2) 軸・級・右端の値・艇番の字が13px以上。録画の日の住之江12R、期別成績と出走表は偽の応答
import { test, expect } from "../fixtures.js";

const RACER_IDS = [2538, 3747, 3857, 4466, 4832, 4982];
const ROWS = RACER_IDS.flatMap((racer_id, i) =>
  [2023, 2024, 2025, 2026].flatMap((period_year, y) =>
    [1, 2].map((period_no) => ({
      racer_id, period_year, period_no, calc_from: `${period_year}-0${period_no === 1 ? 5 : 11}-01`, calc_to: "x",
      win_rate: 4 + i * 0.4 + y * 0.1, top2_rate: 30 + i * 3, avg_st: 0.16, starts: 100, finals: 2, wins: 3, grade: i < 3 ? "A1" : "B1",
    })),
  ),
);

test("/my の期別の勝率: PC で図が本体の幅いっぱいに描かれ、字は13px以上", async ({ page }) => {
  const width = page.viewportSize().width;
  test.skip(width < 1200, "PC（1200px 以上）の決まり");
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.route(/\/rest\/v1\/racer_period_stats\?select=racer_id/, (route) => route.fulfill({ json: ROWS }));
  await page.route(/\/rest\/v1\/race_entries\?select=boat_number%2Cracer_id/, (route) =>
    route.fulfill({ json: RACER_IDS.map((racer_id, i) => ({ boat_number: i + 1, racer_id })) }));
  await page.goto("/my?race=2026-12-05-12-12", { waitUntil: "domcontentloaded" });
  const part = page.locator(".my-part", { hasText: "期別の勝率" });
  const svg = part.locator(".rcpl-svg");
  await expect(svg).toBeVisible({ timeout: 20000 });
  const frame = await part.locator(".rcpl").evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
  expect((await svg.boundingBox()).width, "図の幅 / 枠の幅").toBeGreaterThanOrEqual(frame * 0.98);
  const px = (sel) => svg.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  for (const sel of [".tl-tick", ".rcpl-end-value", ".rcpl-grade", ".tl-end .tl-badge text", "[data-grade-boat] .tl-badge text"])
    expect(await px(sel), `${sel} の字`).toBeGreaterThanOrEqual(13);
});
