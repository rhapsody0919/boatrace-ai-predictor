// 選手ページの「前節／今節のモーター状況」の PC の2列（src/pages/RacerProfile.css、1200px 以上）。
// 左に文（機力指数・部品・リンク）、右に図の説明の行と展示タイムの図。図の見出しを div で包んだときに選択子が外れ、
// 図が左の列に残って右半分が空いた（1920px）。その再発を止める
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

test.setTimeout(240000);
test("1200px 以上は展示タイムの図がモーター欄の右の列に入る", async ({ page }) => {
  test.skip(
    page.viewportSize().width < 1200,
    viewportSkipReason("1200px 以上だけの2列"),
  );
  await page.goto("/racer/4586", { waitUntil: "domcontentloaded", timeout: 120000 });
  const card = page.locator(".racer-motor-status-card--chart");
  await expect(card).toBeVisible({ timeout: 60000 });
  const box = (sel) =>
    card.locator(sel).first().evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, width: r.width };
    });
  const cardBox = await card.evaluate((e) => e.getBoundingClientRect().left);
  const head = await box(".racer-motor-status-chart-head");
  const chart = await box(".trc-chartbox");
  const text = await box(".racer-motor-status-subtitle");
  expect(chart.left, "図は右の列").toBeGreaterThan(cardBox + 300);
  expect(head.left, "図の説明の行も右の列").toBeGreaterThan(cardBox + 300);
  expect(text.left, "文は左の列").toBeLessThan(cardBox + 60);
});
