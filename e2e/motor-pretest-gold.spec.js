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

  await page.locator(".motor-condition-container .mtc-now-head .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText("6艇の前検タイムで最も速い値");
});

test("前検タイムが6艇とも同じなら、どのセルにも金の枠を付けず、「?」にも書かない", async ({ page }) => {
  await stubPretest(page, () => 6.75);
  await openMotorTab(page);
  const cells = await pretestCells(page);
  expect(cells.length).toBeGreaterThan(1);
  expect(cells.some((c) => c.best)).toBe(false);

  await page.locator(".motor-condition-container .mtc-now-head .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).not.toContainText("前検タイム");
});

// 金が無いときは読み方（凡例）を出さない。以前は既存の4本が「ベージュの地は」の字で見ていたが、凡例の文を前検の金の読み方に
// 替えたので、その守りをここで新しい文と金の class で引き継ぐ（取りまとめ 12/10）
const NOTE = "6艇の前検タイムで最も速い値";
const KOJIMA_7R = "/winning-technique?tab=motor&venue_code=16&race_id=2026-09-30-16-07";

test("前検の行が無い節では、レース詳細のタブの「?」にも金の枠にも前検の読み方を出さない", async ({ page }) => {
  await page.route("**/rest/v1/motor_pretest_stats*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.goto(RACE);
  await page.locator('.race-tabs-btn[data-tab-id="motor"]').click();
  await expect(page.locator(".motor-ranking-table").first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator(".motor-ranking-table .ind-best")).toHaveCount(0);
  const button = page.locator(".motor-condition-container .mtc-now-head .term-hint__button");
  if ((await button.count()) > 0) {
    await button.click();
    await expect(page.locator(".term-hint__popover")).not.toContainText(NOTE);
  }
  await expect(page.locator(".table-note", { hasText: NOTE })).toHaveCount(0);
});

const LABEL = { none: "無い", same: "6艇とも同じ", diff: "6艇で違う" };
for (const pretest of ["none", "same", "diff"]) {
  test(`単独のモーター調子のページで、前検が${LABEL[pretest]}ときの金の枠と注記`, async ({ page }) => {
    await page.route("**/rest/v1/motor_pretest_stats*", async (route) => {
      if (pretest === "none") {
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
        return;
      }
      const rows = await (await fetchRecorded(route)).json().catch(() => []);
      const stub = (Array.isArray(rows) ? rows : []).map((r, i) => ({ ...r, pretest_time: pretest === "same" ? 6.75 : 6.9 - i * 0.01, pretest_rank: i + 1 }));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stub) });
    });
    await page.goto(KOJIMA_7R);
    await expect(page.locator(".motor-venue-rank").first()).toBeVisible({ timeout: 30000 });
    if (pretest !== "none") await expect(page.locator("td.motor-pretest-cell").first()).toBeVisible();
    // 金が付くとき（diff）だけ注記を出す。付かないとき（none・same）は金も注記も無い
    const shown = pretest === "diff" ? 1 : 0;
    await expect(page.locator(".table-note", { hasText: NOTE })).toHaveCount(shown);
    expect(await page.locator(".motor-ranking-table td.motor-pretest-cell.ind-best").count() > 0).toBe(shown === 1);
  });
}
