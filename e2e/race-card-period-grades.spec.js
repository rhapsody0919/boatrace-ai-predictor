// ミニ出走表の期ごとの線の枠で、全国勝率と平均ST を切り替えられ、線の下に艇ごとの期ごとの級（その期の成績で決まった級）を
// 線の点と同じ期の並びで出し、前の期から変わった級を太字にする（V-29・V-34 の3つ目、オーナー 2026-12-01 案B）
import { test, expect } from "./fixtures.js";
import { periodsEndedBefore } from "../src/pure/basicInfoStatsPeriodMeet.js";

test.describe.configure({ timeout: 180_000 });

const DATE = "2026-09-24";
const GRADES = ["B1", "A2", "A2", "A1", "A1"];

// 期 k（0 が一番古い）。1人目の選手（登録番号の一番小さい人）は期 k=1 を休み（行なし）にし、
// 最後の選手（登録番号の一番大きい人）は期別成績が1期も無い（新人）ことにする
async function routePeriods(page, { fail = false } = {}) {
  const ps = periodsEndedBefore(DATE, 5);
  await page.route("**/rest/v1/racer_period_stats*", (route) => {
    if (fail) return route.fulfill({ status: 500, json: { message: "boom" } });
    const url = decodeURIComponent(route.request().url());
    if (url.includes("limit=1"))
      return route.fulfill({ json: [{ racer_id: 1 }] });
    const ids = (url.match(/racer_id=in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .map(Number)
      .sort((a, b) => a - b);
    const rows = ids.slice(0, -1).flatMap((id, n) =>
      ps
        .map((p, j) => ({ p, k: 4 - j }))
        .filter(({ k }) => !(n === 0 && k === 1))
        .map(({ p, k }) => ({
          racer_id: id,
          period_year: p.periodYear,
          period_no: p.periodNo,
          calc_from: p.calcFrom,
          calc_to: p.calcTo,
          win_rate: 4 + n * 0.5 + k * 0.2,
          top2_rate: 40,
          avg_st: 0.2 - k * 0.01,
          starts: 100,
          finals: 1,
          wins: 0,
          grade: GRADES[k],
        })),
    );
    return route.fulfill({ json: rows });
  });
}

async function openCard(page) {
  await page.goto(`/races/${DATE}/1`, { waitUntil: "domcontentloaded" });
  const card = page.locator(".race-list-section .race-card").first();
  await expect(card.locator(".rcdt-table")).toBeVisible({ timeout: 60_000 });
  await card.locator(".rcdt-expand-btn").click();
  return card;
}

test("平均ST に切り替えると、見出し・軸・右端の値・「?」の説明が平均ST になり、上ほど早いと分かる", async ({
  page,
}) => {
  await routePeriods(page);
  const box = (await openCard(page)).locator(".rcpl");
  const st = box.getByRole("button", { name: "平均ST" });
  await expect(st).toBeVisible({ timeout: 60_000 });
  // 押せる部品はスマホで高さ44px以上（docs/knowledge/ui-layout.md）
  expect((await st.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await st.click();
  await expect(st).toHaveAttribute("aria-pressed", "true");
  await expect(box.locator(".rcpl-title")).toHaveText(
    /^6艇の公式の期ごとの平均ST（直近5期）/,
  );
  await expect(box.locator(".rcpl-svg")).toHaveAttribute(
    "aria-label",
    "平均ST",
  );
  // 最新の期の平均ST は全員 0.20 - 4×0.01
  await expect(box.locator(".rcpl-end-value").first()).toHaveText("0.16");
  await expect(box.locator(".rcpl-svg text")).toContainText(["↑早い"]);
  await box.locator(".rcpl-title .term-hint__button").click();
  await expect(page.locator(".term-hint__popover")).toContainText(
    "平均STは上ほど早い",
  );
});

test("線の下に艇ごとの期ごとの級を古い順に出し、前の期から変わった級だけ太字にする", async ({
  page,
}) => {
  await routePeriods(page);
  const box = (await openCard(page)).locator(".rcpl");
  await expect(box.locator("[data-grade-boat]")).toHaveCount(5, {
    timeout: 60_000,
  });
  const row = box.locator("[data-grade-boat]").nth(1);
  await expect(row.locator(".rcpl-grade")).toHaveText(GRADES);
  await expect(row.locator(".rcpl-grade.is-changed")).toHaveText(["A2", "A1"]);
  // 休みの期の級は「—」で、休みを挟んでも前の級と比べる
  const first = box.locator("[data-grade-boat]").first();
  await expect(first.locator(".rcpl-grade").nth(1)).toHaveText("—");
  // 級の列は線の点と同じ横の位置（期の札と同じ x）
  const xs = await box.evaluate((el) => ({
    period: [...el.querySelectorAll("[data-period]")].map((t) =>
      t.getAttribute("x"),
    ),
    grade: [...el.querySelectorAll("[data-grade-boat]")][1]
      ? [
          ...[...el.querySelectorAll("[data-grade-boat]")][1].querySelectorAll(
            ".rcpl-grade",
          ),
        ].map((t) => t.getAttribute("x"))
      : [],
  }));
  expect(xs.grade).toEqual(xs.period);
});
