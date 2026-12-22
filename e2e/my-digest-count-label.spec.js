import { test, expect } from "./fixtures.js";

/**
 * /my のダイジェスト部品の件数札。「うち確定N件」だと何の件数か分からないので、/my は「うち結果が出たN件」と書く。
 * /today は変えない（「確定」のまま）。結果の取得は作って返し、取得が済んだ状態にして札を出す
 */
test.describe.configure({ timeout: 120_000 });

const idsOf = (route) => {
  const q = new URL(route.request().url()).searchParams.get("race_id") ?? "";
  return q.replace(/^in\.\(/, "").replace(/\)$/, "").split(",").map((x) => x.replace(/"/g, "")).filter(Boolean);
};
const course = { actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6 };
// 結果は録画に無いので、全部のレースを「1号艇が逃げで1着」で返す（確定の件数が0でなくなる）
const finishedRows = (route) => idsOf(route).map((id) => ({ race_id: id, rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: 6, winning_technique: "逃げ", ...course }));
const NOW = new Date("2026-09-22T03:00:00Z"); // JST 12:00（today-nigashi-boat2.spec.js と同じ録画の日）

async function open(page, path) {
  await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ json: finishedRows(route) }));
  await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => route.fulfill({ json: idsOf(route).map((id) => ({ race_id: id, cancellation_status: null })) }));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai-user:layout:my", JSON.stringify({ version: 1, scene: "my", items: [{ card: "my.digestNige" }] }));
  });
  await page.goto(path);
}

test("/my の部品の件数札は「うち結果が出た」で、「確定」と書かない", async ({ page }) => {
  await open(page, "/my");
  const count = page.getByTestId("my-digest-nige").locator(".digest-section__count");
  await expect(count).toContainText(/うち結果が出た\d+件/, { timeout: 30000 });
  await expect(count).not.toContainText("確定");
});

test("/today の件数札は今までどおり「うち確定」", async ({ page }) => {
  await open(page, "/today");
  await expect(page.locator(".digest-section__count").first()).toContainText(/うち確定\d+件/, { timeout: 30000 });
});
