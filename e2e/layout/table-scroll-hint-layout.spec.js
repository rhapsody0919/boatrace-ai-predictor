// 横に溢れる表は、先頭の列を固定し、右の「›」で続きを知らせる（監査 2026-12-16。375px の /winning-technique?tab=st の展示STの表と、768px の /racers の表が、黙って右が切れていた）
// 当てる所は StPredictabilityChart・RacerTable（useHorizontalScrollHint ＋ .hscroll-hint の型）。溢れない幅では何も出さない
import { test, expect } from "../fixtures.js";
import { viewportSkipReason } from "../viewport-skip.js";

// 表を包む横スクロールの箱を測る。溢れていれば、手がかりと先頭列の固定を確かめる
const checkScrollTable = async (page, tableSelector) => {
  const table = page.locator(tableSelector).first();
  await expect(table).toBeVisible({ timeout: 60000 });
  const info = await table.evaluate((el) => {
    let box = el.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowX)) {
      box = box.parentElement;
    }
    const hint = el.closest(".hscroll-hint");
    const first = el.querySelector("tbody td");
    return {
      hasBox: Boolean(box),
      overflow: box ? box.scrollWidth - box.clientWidth : 0,
      hasMore: Boolean(hint?.querySelector(".hscroll-more")),
      firstSticky: first ? getComputedStyle(first).position === "sticky" : false,
    };
  });
  expect(info.hasBox, "表は横スクロールの箱に入っている").toBe(true);
  if (info.overflow <= 1) {
    expect(info.hasMore, "溢れない幅では「›」を出さない").toBe(false);
    return;
  }
  expect(info.hasMore, "溢れるなら「›」で続きを知らせる").toBe(true);
  expect(info.firstSticky, "溢れるなら先頭の列を固定する").toBe(true);
  // 右の端まで送っても、先頭の列は箱の左に残る
  const drift = await table.evaluate((el) => {
    let box = el.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowX)) {
      box = box.parentElement;
    }
    box.scrollLeft = box.scrollWidth;
    const first = el.querySelector("tbody td").getBoundingClientRect();
    return Math.abs(first.left - box.getBoundingClientRect().left);
  });
  expect(drift, "右端まで送っても先頭の列は左に残る").toBeLessThanOrEqual(2);
};

test.describe("レイアウト: 横に溢れる表の先頭列と手がかり（2026-12-16）", () => {
  test("/winning-technique?tab=st: 展示STの表", async ({ page }) => {
    await page.goto("/winning-technique?tab=st", { waitUntil: "domcontentloaded" });
    await checkScrollTable(page, ".motor-ranking-table");
  });

  test("/racers: 選手一覧の表は数字の列を右揃えにし、溢れるなら先頭列と手がかりが付く", async ({ page }) => {
    await page.goto("/racers", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".racer-table").first()).toBeAttached({ timeout: 60000 });
    const table = page.locator(".racer-table").first();
    test.skip(!(await table.isVisible()), viewportSkipReason("表が出るのは 481px 以上（スマホは行の並び）"));
    await checkScrollTable(page, ".racer-table");
    const aligns = await page.locator(".racer-table tbody tr").first().locator("td").evaluateAll((tds) =>
      tds.map((td) => getComputedStyle(td).textAlign),
    );
    // 列: 選手名・支部・身長・体重・級別・登録期・出身地・勝率・年齢
    for (const i of [2, 3, 5, 7, 8]) expect(aligns[i], `${i + 1}列目は数字なので右揃え`).toBe("right");
    expect(aligns[0], "選手名は左揃え").toBe("left");
    const font = await page.locator(".racer-table tbody td").nth(7).evaluate((el) => getComputedStyle(el).fontVariantNumeric);
    expect(font, "数字は等幅").toContain("tabular-nums");
  });
});
