import { test, expect } from "./fixtures.js";

// 出走6艇の欄の「新人」の札と「デビューから○走」（docs/design/race-rookie-badge/spec.md、オーナー承認 2026-12-08）。
// 走数は run_facts を選手ごとに1回（count 付き、レースの日より前の race_id、公式の出走の着のコード）で読む。
// 戸田5R（race-entrants-inya.spec.js と同じレース）。1号艇 5150・6号艇 5461 が登録番号5070以上、ほかの4人は下
const RACE = "/race/2026-09-22-02-05";
const RUN_FACTS = "**/rest/v1/run_facts*";

// 選手ごとの応答（最初の出走の日と前日までの出走の数）を返し、来た要求を残す
function stubRunFacts(page, byRacer) {
  const calls = [];
  page.route(RUN_FACTS, (route) => {
    const url = new URL(route.request().url());
    const racerId = Number(url.searchParams.get("racer_id")?.replace("eq.", ""));
    calls.push(url);
    const hit = byRacer[racerId];
    if (hit === "fail") return route.fulfill({ status: 500, json: { message: "stub failure" } });
    const { firstDate, starts } = hit;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "content-range": starts === 0 ? "*/0" : `0-0/${starts}`,
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "Content-Range",
      },
      body: JSON.stringify(firstDate ? [{ race_date: firstDate }] : []),
    });
  });
  return calls;
}

async function openEntrants(page) {
  await page.goto(RACE);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
  return entrants;
}

test("最初の出走から730日以内の選手だけに札が付き、登録番号5070以上の選手だけを読む", async ({ page }) => {
  const calls = stubRunFacts(page, {
    5150: { firstDate: "2020-11-01", starts: 600 }, // 730日を超える
    5461: { firstDate: "2025-11-10", starts: 87 },
  });
  const entrants = await openEntrants(page);
  await expect(page.getByTestId("race-entrants-rookie-6")).toHaveText(/新人\s*デビューから87走/);
  await expect(entrants.locator(".race-entrants__rookie")).toHaveCount(1);
  await expect(page.getByTestId("race-entrants-rookie-help-label")).toHaveText("新人の札");

  const ids = calls.map((u) => u.searchParams.get("racer_id")).sort();
  expect(ids).toEqual(["eq.5150", "eq.5461"]);
  for (const u of calls) {
    expect(u.searchParams.get("race_id")).toBe("lt.2026-09-22");
    expect(u.searchParams.get("finish_code")).toBe('in.("01","02","03","04","05","06","F","L1","K1","S1","S2")');
  }
});

test("前日までの出走が0なら「初出走」", async ({ page }) => {
  stubRunFacts(page, {
    5150: { firstDate: "2020-11-01", starts: 600 },
    5461: { firstDate: null, starts: 0 },
  });
  await openEntrants(page);
  await expect(page.getByTestId("race-entrants-rookie-6")).toHaveText(/新人\s*初出走/);
});

test("走数の取得に失敗したら札なし（欄は崩さない）", async ({ page }) => {
  stubRunFacts(page, { 5150: "fail", 5461: "fail" });
  const entrants = await openEntrants(page);
  await expect(entrants.locator(".race-entrants__name")).toHaveCount(6);
  await expect(entrants.locator(".race-entrants__rookie")).toHaveCount(0);
  await expect(page.getByTestId("race-entrants-rookie-help-label")).toHaveCount(0);
});
