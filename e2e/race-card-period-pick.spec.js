// 推移の図の共通の凡例と操作（TrendLegend）をミニ出走表の期ごとの線に載せる: 図を押すかキーボードで期を選ぶと、
// 縦の点線と、図の下の決まった枠に「期＋艇ごとの値」を出す。右端の札は艇番の丸（オーナー 2026-12-01「凡例がわかりづらい」）
import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

const DATE = "2026-09-24";
// 期 k の級（古い順）。k=1 と k=3 で前の期から変わる
const GRADES = ["B1", "A2", "A2", "A1", "A1"];

// 期 k（0 が一番古い）の全国勝率は 4 + n×0.5 + k×0.2（n は登録番号の小さい順の何人目か）。最後の選手は期別成績なし
async function routePeriods(page) {
  const ps = periodsEndedBefore(DATE, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number)
      .sort((a, b) => a - b);
    const rows = ids.slice(0, -1).flatMap((id, n) =>
      ps.map((p, j) => ({
        racer_id: id,
        period_year: p.periodYear,
        period_no: p.periodNo,
        calc_from: p.calcFrom,
        calc_to: p.calcTo,
        win_rate: 4 + n * 0.5 + (4 - j) * 0.2,
        top2_rate: 40,
        avg_st: 0.2 - (4 - j) * 0.01,
        starts: 100,
        finals: 1,
        wins: 0,
        grade: GRADES[4 - j],
      })),
    );
    return route.fulfill({ json: rows });
  });
}

async function openBox(page) {
  await page.goto(`/races/${DATE}/1`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").first();
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  await card.locator(".rcdt-expand-btn").click();
  const box = card.locator(".rcpl");
  await expect(box.locator(".rcpl-svg")).toBeVisible({ timeout: 60_000 });
  return box;
}

// 期 k の札の横の位置を押す
async function clickPeriod(box, k) {
  const svg = box.locator(".rcpl-svg");
  const b = await svg.boundingBox();
  const vb = await svg.evaluate((e) => e.viewBox.baseVal.width);
  const xs = await box
    .locator("[data-period]")
    .evaluateAll((els) => els.map((e) => Number(e.getAttribute("x"))));
  await box
    .locator(".tl-frame")
    .click({ position: { x: (xs[k] * b.width) / vb, y: 60 } });
}

test("図を押すと、その期に縦の点線を引き、図の下の枠に期と艇ごとの値を出す", async ({
  page,
}) => {
  await routePeriods(page);
  const box = await openBox(page);
  const pick = box.locator(".tl-pick");
  await expect(pick).toHaveText("図を押すと、その時点の値が出る");
  const before = (await pick.boundingBox()).height;

  await clickPeriod(box, 3);
  await expect(box.locator(".tl-pick-line")).toHaveCount(1);
  // 期の名前は横軸の札と同じ期（古い順の4つ目）
  const ps = periodsEndedBefore(DATE, 5).reverse();
  await expect(box.locator("[data-period]").nth(3)).toHaveAttribute(
    "data-period",
    ps[3].calcFrom,
  );
  await expect(pick.locator(".tl-pick-label")).toContainText(
    ps[3].calcFrom.slice(2, 7).replace("-", "/"),
  );
  // 期別成績のある5艇の値。1人目（登録番号が一番小さい）は 4 + 3×0.2
  await expect(pick.locator("li")).toHaveCount(5);
  await expect(pick.locator("li")).toContainText(["4.60"]);
  // 押しても枠の高さは変わらない（下の部品を動かさない）
  expect((await pick.boundingBox()).height).toBe(before);

  // 同じ期をもう一度押すと閉じる
  await clickPeriod(box, 3);
  await expect(box.locator(".tl-pick-line")).toHaveCount(0);
  await expect(pick).toHaveText("図を押すと、その時点の値が出る");
});

test("キーボードの ← → Home End で期を選び、Esc で閉じる。指標を替えると選びを捨てる", async ({
  page,
}) => {
  await routePeriods(page);
  const box = await openBox(page);
  const frame = box.locator(".tl-frame");
  const label = box.locator(".tl-pick-label");
  const ps = periodsEndedBefore(DATE, 5).reverse();
  const short = (k) => ps[k].calcFrom.slice(2, 7).replace("-", "/");

  await frame.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(label).toContainText(short(4)); // 何も選んでいなければ最新の期から
  await page.keyboard.press("ArrowLeft");
  await expect(label).toContainText(short(3));
  await page.keyboard.press("Home");
  await expect(label).toContainText(short(0));
  await page.keyboard.press("End");
  await expect(label).toContainText(short(4));
  await page.keyboard.press("Escape");
  await expect(label).toHaveCount(0);

  await page.keyboard.press("Home");
  await expect(label).toHaveCount(1);
  await box.getByRole("button", { name: "平均ST" }).click();
  await expect(label).toHaveCount(0);
});

test("右端の札は艇番の丸で、近い札は重ならないよう下へずらす", async ({
  page,
}) => {
  await routePeriods(page);
  const box = await openBox(page);
  const ends = box.locator(".tl-end");
  await expect(ends).toHaveCount(5);
  await expect(ends.locator(".tl-badge circle")).toHaveCount(5);
  const ys = await ends
    .locator(".tl-badge circle")
    .evaluateAll((els) => els.map((e) => Number(e.getAttribute("cy"))));
  ys.slice(1).forEach((y, k) =>
    expect(y - ys[k]).toBeGreaterThanOrEqual(14 - 0.01),
  );
});

test("級の表は、前の期から変わった級を○で囲み、押した期の列に地の色を付ける。読み方は「?」に出す", async ({
  page,
}) => {
  await routePeriods(page);
  const box = await openBox(page);
  // 期別成績のある5艇 × 変わった2期
  await expect(box.locator(".rcpl-grade-ring")).toHaveCount(10);
  await expect(box.locator(".rcpl-grade-col")).toHaveCount(0);
  await clickPeriod(box, 3);
  const col = box.locator(".rcpl-grade-col");
  await expect(col).toHaveCount(1);
  const [colX, periodX] = await box.evaluate((el) => {
    const r = el.querySelector(".rcpl-grade-col");
    return [
      Number(r.getAttribute("x")) + Number(r.getAttribute("width")) / 2,
      Number(el.querySelectorAll("[data-period]")[3].getAttribute("x")),
    ];
  });
  expect(colX).toBeCloseTo(periodX, 5);
  // 押した期の枠は級と値を並べる
  await expect(box.locator(".tl-pick li").first()).toHaveText(/A1 4\.60$/);
  await box.locator(".rcpl-title .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(
    "○は前の期から変わった級",
  );
});
