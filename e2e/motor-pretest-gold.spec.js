// モータ情報タブの前検タイムの列に、今節タブと同じ金の枠（6艇で最も速い値、同じ値は全部）を付け、見出しの「?」に読み方を書く（M 規則2、オーナー 12/9）
import { test, expect, fetchRecorded } from "./fixtures.js";

const RACE = "/race/2026-09-21-05-12";

// 表示中レースの節の選手ぶんの前検を、渡した関数の秒数で返す
const stubPretest = (page, timeOf) =>
  page.route("**/rest/v1/motor_pretest_stats*", async (route) => {
    const url = new URL(route.request().url());
    const response = await fetchRecorded(route);
    const rows = await response.json().catch(() => []);
    const stub = (Array.isArray(rows) ? rows : []).map((r, i) => ({
      racer_id: r.racer_id,
      race_date: url.searchParams.get("race_date")?.slice(-10) ?? "2026-09-21",
      pretest_time: timeOf(i),
      pretest_rank: i + 1,
      racer_class: "A1",
    }));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stub) });
  });

const openMotorTab = async (page) => {
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="motor"]').click();
  await expect(page.locator("td.motor-pretest-cell").first()).toBeVisible({ timeout: 30000 });
};

const pretestCells = (page) =>
  page.locator(".motor-ranking-table").first().locator("td.motor-pretest-cell").evaluateAll((tds) =>
    tds.map((td) => ({
      time: parseFloat(td.textContent),
      best: td.classList.contains("ind-best"),
    })),
  );

test("前検タイムの列は、6艇で最も速い秒数のセルにだけ金の枠を付け、「?」に読み方を書く", async ({ page }) => {
  await stubPretest(page, (i) => 6.9 - i * 0.01);
  await openMotorTab(page);
  const cells = await pretestCells(page);
  const times = cells.map((c) => c.time).filter((v) => !Number.isNaN(v));
  expect(times.length).toBeGreaterThan(1);
  const fastest = Math.min(...times);
  expect(cells.filter((c) => c.best).map((c) => c.time)).toEqual(
    cells.filter((c) => c.time === fastest).map((c) => c.time),
  );
  expect(cells.some((c) => c.best)).toBe(true);

  await page.locator(".motor-condition-container .trc-head .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("前検タイムの6艇の中で最も速い値");
});

test("前検タイムが6艇とも同じなら、どのセルにも金の枠を付けず、「?」にも書かない", async ({ page }) => {
  await stubPretest(page, () => 6.75);
  await openMotorTab(page);
  const cells = await pretestCells(page);
  expect(cells.length).toBeGreaterThan(1);
  expect(cells.some((c) => c.best)).toBe(false);

  await page.locator(".motor-condition-container .trc-head .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).not.toContainText("前検タイム");
});
