// 選手ページのレース一覧の「節ごとの要約」（src/components/race/RecentRunsTable.css、1024px 以上だけ）。
// 要約は節の見出し行から走の行数ぶん縦に取る（rowSpan）ので、要約の上端は節の見出し行の上端と同じで、
// 表の右の列に入り、横にはみ出さない。1024px 未満では出さない（スマホ・タブレットは今のまま）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

test.setTimeout(240000);
test("レース一覧の節ごとの要約は1024px 以上だけ、節の見出し行にそろえて表の右に出る", async ({ page }) => {
  const wide = page.viewportSize().width >= 1024;
  await page.goto("/racer/4320", { waitUntil: "domcontentloaded", timeout: 120000 });
  const list = page.locator(".racer-vc-race-list");
  await expect(list.locator(".rrt-table")).toBeVisible({ timeout: 90000 });
  const side = list.locator("tr.rrt-group > td.rrt-side");
  if (!wide) {
    test.info().annotations.push({ type: "note", description: viewportSkipReason("1024px 以上だけの要約") });
    for (const el of await side.all()) await expect(el).toBeHidden();
    return;
  }
  await expect(side.first()).toBeVisible();
  const n = await side.count();
  for (let i = 0; i < n; i++) {
    const g = await list.locator("tr.rrt-group").nth(i).evaluate((e) => e.getBoundingClientRect().top);
    const s = await side.nth(i).evaluate((e) => e.getBoundingClientRect().top);
    expect(Math.abs(s - g), `節${i + 1}の要約は節の見出し行の上端にそろう`).toBeLessThan(2);
  }
  const pay = await list.locator("thead th.rrt-pc").evaluate((e) => e.getBoundingClientRect().right);
  const sideLeft = await side.first().evaluate((e) => e.getBoundingClientRect().left);
  expect(sideLeft, "要約は表の右の列").toBeGreaterThanOrEqual(pay - 1);
  const wrapOver = await list.locator(".rrt-wrap").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(wrapOver, "横にはみ出さない").toBeLessThanOrEqual(1);
});
