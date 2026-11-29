// 出目分布（分析ツール）の号艇ごとの見出しと注記に、出現率の分母（会場の全レース）と1着の回数を数で出す
// （オーナー 2026-11-25。AI予想タブの参考表は1着のレースが分母で、同じ組でも値が違うため）
import { test, expect } from "./fixtures.js";

const toNumber = (text) => Number(String(text).replace(/,/g, ""));

test("出目分布の見出しに「全Nレース中Mレース」、注記に全Nレースを出し、Mは表の出現回数の和", async ({
  page,
}) => {
  // 試験名の「表」は出目分布の行のこと。マス（G4 T-01）には回数を出さないので、ページが読んだ出目分布の行の回数を足して比べる
  const rowsPromise = page
    .waitForResponse((r) => r.url().includes("/rest/v1/outcome_distribution"))
    .then((r) => r.json());
  await page.goto("/winning-technique?venue_code=8&tab=outcome", {
    waitUntil: "domcontentloaded",
  });
  const container = page.locator(".outcome-distribution-container");
  const summary = container.locator(".summary-info");
  await expect(summary).toContainText("レース", { timeout: 30000 });
  const total = toNumber(
    (await summary.textContent()).match(/([\d,]+)レース/)[1],
  );
  expect(total).toBeGreaterThan(0);

  const firstTab = container.locator(".tfg-group").first();
  const count = firstTab.locator(".tfg-group-count");
  await expect(count).toBeVisible();
  const [, shownTotal, wins] = (await count.textContent()).match(
    /全([\d,]+)レース中([\d,]+)レース/,
  );
  expect(toNumber(shownTotal)).toBe(total);

  // 1着の回数は、その号艇の出現回数の和（2着・3着の組は全部返る）。最初のマスは出方のある一番内の艇
  const rows = await rowsPromise;
  const firstBoat = Math.min(...rows.map((r) => r.first_boat));
  const sum = rows
    .filter((r) => r.first_boat === firstBoat)
    .reduce((a, r) => a + r.count_90days, 0);
  expect(sum).toBeGreaterThan(0);
  expect(toNumber(wins)).toBe(sum);

  await expect(container.locator(".table-note")).toContainText(
    `全${total.toLocaleString()}レース中`,
  );
});
