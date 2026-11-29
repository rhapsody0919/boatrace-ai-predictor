// 出目分布（分析ツール）の号艇ごとの見出しと注記に、出現率の分母（会場の全レース）と1着の回数を数で出す
// （オーナー 2026-11-25。AI予想タブの参考表は1着のレースが分母で、同じ組でも値が違うため）
import { test, expect } from "./fixtures.js";

const toNumber = (text) => Number(String(text).replace(/,/g, ""));

test("出目分布の見出しに「全Nレース中Mレース」、注記に全Nレースを出し、Mは表の出現回数の和", async ({
  page,
}) => {
  // 試験名の「表」は出目分布の行のこと。マス（G4 T-01）には回数を出さないので、ページが読んだ出目分布の回数を足して比べる。
  // 取得は Edge（/api/outcome-distribution の data: { 1着の艇: [{ count }] }）が先、落ちたら Supabase の行（count_90days）
  const countsPromise = page
    .waitForResponse(
      (r) =>
        r.ok() &&
        (r.url().includes("/api/outcome-distribution") ||
          r.url().includes("/rest/v1/outcome_distribution")),
    )
    .then((r) => r.json())
    .then((body) =>
      Array.isArray(body)
        ? body.map((row) => [row.first_boat, row.count_90days])
        : Object.entries(body.data).flatMap(([b, ps]) => ps.map((p) => [Number(b), p.count])),
    );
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
  const counts = await countsPromise;
  const firstBoat = Math.min(...counts.map(([b]) => b));
  const sum = counts.filter(([b]) => b === firstBoat).reduce((a, [, c]) => a + c, 0);
  expect(sum).toBeGreaterThan(0);
  expect(toNumber(wins)).toBe(sum);

  await expect(container.locator(".table-note")).toContainText(
    `全${total.toLocaleString()}レース中`,
  );
});
