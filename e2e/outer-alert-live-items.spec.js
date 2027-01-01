// オリジナル展示が一部の項目だけの場・日: 公表の無い項目は名前も値も出さない（「－」は走っていない意味にだけ使う）
import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

test.describe.configure({ timeout: 120_000 });

const values = (kind) => [1, 2, 3, 4, 5, 6].map((b) => ({ boat_number: b, kind, value: 5 + b / 10 }));

async function open(page, kinds) {
  await serve(page);
  await page.route("**/rest/v1/race_original_exhibition?*", (route) => route.fulfill({ json: { item_labels: kinds.join("|"), updated_at: "2027-01-10T03:00:00Z" } }));
  await page.route("**/rest/v1/race_original_exhibition_values*", (route) => route.fulfill({ json: kinds.flatMap(values) }));
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  await expect(page.getByTestId("oalv-boat-1")).toContainText("6.87", { timeout: 40000 });
  return { head: page.getByTestId("oalv").locator(".oalv-cells--head"), cells: page.getByTestId("oalv-boat-1").locator(".oalv-cells > *") };
}

for (const [name, kinds, shown, hidden] of [
  ["一周の無い日", ["まわり足", "直線"], "まわり足の順位", ["半周ラップ", "一周", "・の順位"]],
  ["まわり足の無い日", ["半周ラップ"], "半周ラップの順位", ["まわり足", "・"]],
]) {
  test(`${name}: 公表のある項目だけを出し、無い項目の欄は空`, async ({ page }) => {
    const { head, cells } = await open(page, kinds);
    await expect(head).toContainText(shown);
    for (const word of hidden) await expect(head).not.toContainText(word);
    // 前々走・前走・今回の後の2欄が まわり足・一周
    await expect(cells.nth(kinds.includes("まわり足") ? 4 : 3)).toHaveText("");
    await expect(cells.nth(kinds.includes("まわり足") ? 3 : 4)).toContainText("位");
  });
}

test("直線だけの日: まわり足と一周の欄そのものを出さない", async ({ page }) => {
  const { head, cells } = await open(page, ["直線"]);
  await expect(head).not.toContainText("まわり足");
  await expect(head).not.toContainText("ラップ");
  await expect(cells).toHaveCount(3);
});
