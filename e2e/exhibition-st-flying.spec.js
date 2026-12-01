import { test, expect } from "./fixtures.js";
import { closeSrcLoader, loadSrc } from "./src-modules.js";

// 関数の検査は src/ をテストの側（Node）で読む（e2e/src-modules.js。build した束の preview でも通るように）
test.afterAll(closeSrcLoader);

/**
 * 展示STのフライング・出遅れ（BOA-759）。DB の start_timing は印を外した正の数（F.01→0.01）で、
 * 印（exhibition_data.start_flag）を読んでいなかったため、F の艇が「0.01」と一番早く見え、
 * 「最良」の金枠が付いていた。公式の表記（F.01）で出し、最良の候補から外す。
 */

// 2026-10-04 浜名湖12R: 4号艇が展示で F.01（公式の直前情報）
const RACE = "2026-10-04-06-12";
const F_BOAT = 4;

test("直前情報の展示STは、展示でフライングした艇を F.01 と書き、最良の金枠を付けない", async ({
  page,
}) => {
  test.slow();
  await page.goto(`/race/${RACE}`, { waitUntil: "domcontentloaded" });
  await page.locator(".race-tabs-btn", { hasText: "直前情報" }).click();
  const row = page
    .locator(".drt-table tbody tr")
    .filter({ has: page.locator(".drt-label-full", { hasText: /^展示ST$/ }) });
  await expect(row).toHaveCount(1, { timeout: 60000 });
  const cell = row.locator("td.drt-cell").nth(F_BOAT - 1);
  await expect(cell).toHaveText("F.01", { timeout: 60000 });
  await expect(cell).not.toHaveClass(/drt-best/);
  await expect(cell.locator("[title]")).toHaveAttribute("title", /フライング/);
  // 展示ST は6艇の上位・下位で1着の率に差が出るかを確かめていないので、どの艇にも金枠を付けない
  // （plan.md §14 の色の決まり、意味づけ 2026-11-30。前は印の無い艇の最良に金枠を付けていた）
  await expect(row.locator("td.drt-best")).toHaveCount(0);
  // 枠を外しても、印の無い艇は値（0.xx）をそのまま出す（前の「金枠の値は 0.xx の形」の置き換え）
  await expect(row.locator("td.drt-cell").first()).toHaveText(/^\d\.\d{2}$/);
});

test("展示STの表記: 印があれば公式どおり F.01・L、無ければ値だけ", async () => {
  const out = await (async () => {
    const { formatExhibitionSt } = await loadSrc("/src/utils/formatters.js");
    return [
      formatExhibitionSt(0.01, "F"),
      formatExhibitionSt(0.05, "L"),
      formatExhibitionSt(null, "L"),
      formatExhibitionSt(0.13, null),
      formatExhibitionSt(null, null),
    ];
  })();
  expect(out).toEqual(["F.01", "L.05", "L", "0.13", null]);
});
