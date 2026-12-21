import { test, expect } from "./fixtures.js";

// 決まり7（design-system.md、docs/design/indicator-parts/plan.md §3）: 進入コースは艇の色で塗らない。
// 1コース＝1号艇とは限らず、前付けで入れ替わるため。G1 束2（waku-course-no-boat-color.spec.js）の残り3か所:
// 枠別情報のコース別成績の見出し（.rwit-grid-course-th）、直前情報の「この枠からの進入コース」の棒（.ecd-seg）と凡例（.ecd-legend-swatch）。
// 直す前はコースの数字に合う艇の色（3コースなら3号艇の赤）だった。直した後は艇の6色のどれでもない
const RACE = "/race/2026-09-26-08-02";
const BOAT_RGB = [
  "rgb(255, 255, 255)",
  "rgb(0, 0, 0)",
  "rgb(229, 57, 53)",
  "rgb(30, 136, 229)",
  "rgb(253, 216, 53)",
  "rgb(67, 160, 71)",
];

const backgrounds = (locator) =>
  locator.evaluateAll((els) =>
    els.map((el) => ({
      inline: el.style.background,
      computed: getComputedStyle(el).backgroundColor,
    })),
  );

test("直前情報の進入コースの棒と凡例に艇の色が付かない", async ({ page }) => {
  await page.goto(RACE);
  await page.click('[role="tab"]:has-text("直前情報")');
  await expect(
    page.getByTestId("entry-course-dist-4").locator(".ecd-seg").first(),
  ).toBeVisible({ timeout: 30000 });
  const card = page.getByTestId("entry-course-dist");
  for (const sel of [".ecd-seg", ".ecd-legend-swatch"]) {
    const bgs = await backgrounds(card.locator(sel));
    expect(bgs.length, sel).toBeGreaterThan(0);
    for (const bg of bgs) {
      expect(bg.inline, sel).toBe("");
      expect(BOAT_RGB, sel).not.toContain(bg.computed);
    }
  }
  // 凡例の6コースは互いに違う色（棒の区間を見分けられる）
  const legend = await backgrounds(card.locator(".ecd-legend-swatch"));
  expect(new Set(legend.map((b) => b.computed)).size).toBe(6);
});

test("枠別情報のコース別成績の見出しに艇の色が付かない", async ({ page }) => {
  await page.goto(RACE);
  await page.click('[role="tab"]:has-text("枠別情報")');
  await page.locator(".rwit-fold-summary").click();
  const heads = page.locator(".rwit-grid thead th.rwit-grid-course-th");
  await expect(heads).toHaveCount(6, { timeout: 30000 });
  const bgs = await backgrounds(heads);
  expect(new Set(bgs.map((b) => b.computed)).size).toBe(1);
  for (const bg of bgs) {
    expect(bg.inline).toBe("");
    expect(BOAT_RGB).not.toContain(bg.computed);
  }
});
