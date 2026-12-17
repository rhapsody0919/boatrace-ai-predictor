// 選手ページのレース一覧の「節ごとの要約」（src/components/race/RecentRunsTable*、1024px 以上だけ）。
// 要約は節の見出し行の中に入り（今は見出し行から縦に取る右の列、案Aでは見出しの2段目）、
// 横にはみ出さない。1024px 未満では出さない（スマホ・タブレットは今のまま）。
// 画面の作り（右の列か2段目か）に依らない形で書く: 節の要約の目印は、要約の項目名「1着率」の字
// （案Aの画面の PR で表の右の列を外すため、「表の右の列」の確かめは外した。オーナー承認 2026-12-18 の案Aと矛盾する）
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

test.setTimeout(240000);
test("レース一覧の節ごとの要約は1024px 以上だけ、節の見出し行にそろえて出て、横にはみ出さない", async ({ page }) => {
  const wide = page.viewportSize().width >= 1024;
  await page.goto("/racer/4320", { waitUntil: "domcontentloaded", timeout: 120000 });
  const list = page.locator(".racer-vc-race-list");
  await expect(list.locator(".rrt-table")).toBeVisible({ timeout: 90000 });
  // 節の見出し行（tr.rrt-group）の中の「1着率」の字。ページで切れた節は要約を出さないことがある
  const labels = list.locator("tr.rrt-group").getByText("1着率", { exact: true });
  if (!wide) {
    test.info().annotations.push({ type: "note", description: viewportSkipReason("1024px 以上だけの要約") });
    for (const el of await labels.all()) await expect(el).toBeHidden();
    return;
  }
  await expect(labels.first()).toBeVisible();
  // 見出し行・最初の走の行と要約の位置は1回の evaluate（同じ時点）で測る。別々に測ると、その間に上の読み込みで表が動いた分が差に出る
  // （CI の layout-wide で節2が 89.9px ずれて落ちた。2026-12-18、#5121・#5136）
  const rows = await list.evaluate((root) =>
    [...root.querySelectorAll("tr.rrt-group")].flatMap((tr) => {
      const label = [...tr.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim() === "1着率");
      if (!label) return [];
      const firstRun = tr.parentElement.querySelector(".rrt-row");
      return [{ g: tr.getBoundingClientRect().top, s: label.getBoundingClientRect().top, run: firstRun.getBoundingClientRect().top }];
    }),
  );
  expect(rows.length, "要約の出ている節がある").toBeGreaterThan(0);
  rows.forEach(({ g, s, run }, i) => {
    expect(s, `節${i + 1}の要約は節の見出し行の上端より下`).toBeGreaterThanOrEqual(g - 1);
    expect(s, `節${i + 1}の要約はその節の最初の走の行より上（別の節の行にずれない）`).toBeLessThan(run);
  });
  const wrapOver = await list.locator(".rrt-wrap").evaluate((e) => e.scrollWidth - e.clientWidth);
  expect(wrapOver, "横にはみ出さない").toBeLessThanOrEqual(1);
});
