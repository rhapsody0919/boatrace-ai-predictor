// コース別の決まり手の表の比べる相手: 「全選手」と呼び切り（「全国」は本人の全国成績に読める）、集計の期間を見える所に出し、
// ちょうど0件は「0%」にし、色が無い意味は色の凡例に置く（審査の残り、2026-12-26）
import { test, expect } from "./fixtures.js";
import { COURSE_TECHNIQUE_NATIONAL } from "../src/data/courseTechniqueNational.js";

const PATH = "/race/2026-09-27-02-11?tab=waku";
const slash = (date) => date.replaceAll("-", "/");

async function openCard(page) {
  await page.route("**/rest/v1/venue_course_technique_baseline?*", (route) =>
    route.fulfill({
      json: [{ venue_code: 1, runs: 1000, nigashi_rate: 52.0, window_start: "2025-12-03", window_end: "2026-09-26" }],
    }),
  );
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("course-kimarite");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(card.locator("thead")).not.toContainText("読み込み中", { timeout: 30000 });
  return card;
}

test("マス・逃がしの行は「全選手」と呼び、2つの期間を見える所に出す 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const card = await openCard(page);
  await expect(card.locator(".ckm-base").first()).toContainText("全選手");
  await expect(card).not.toContainText("全国");
  const { from, to } = COURSE_TECHNIQUE_NATIONAL;
  await expect(card.locator(".ckm-nat")).toHaveText(
    `全選手の決まり手の率は${slash(from)}〜${slash(to)}の集計（ボタンでは変わりません）`,
  );
  await expect(card.getByRole("group", { name: "集計の期間" })).toContainText("各選手 ");
  await expect(card.locator(".ckm-note")).toContainText("全選手の2コース52%（2025/12/03〜2026/09/26）");
});

test("全選手がちょうど0件の2コースのまくり差しは「0%」", async ({ page }) => {
  expect(COURSE_TECHNIQUE_NATIONAL.courses[2].makurizashi).toBe(0);
  const card = await openCard(page);
  // 4段目（まくり差し）の2列目（枠なりなら2コース）
  const cell = card.locator("tbody tr:not(.ckm-band):not(.ckm-foot-row)").last().locator("td").nth(1);
  await expect(cell.locator(".ckm-base")).toHaveText(/全選手0%$/);
});

test("色が無い意味は色の凡例の所にあり、表の下の注には置かない", async ({ page }) => {
  const card = await openCard(page);
  await expect(card.locator(".ckm-legend")).toContainText(/差がはっきりしないか、30走未満|30走未満は判定しません/);
  await expect(card.locator(".ckm-note-foot")).not.toContainText("色が無い");
});
