import { test, expect } from "./fixtures.js";

// G1 束2（決まり7、design-system.md）: 進入コースは艇の色で塗らない。1コース＝1号艇とは限らず、
// 前付けで入れ替わるため。直す前は、枠別情報の直近走の帯の進入コースのタイル（.rrb-course）と
// 「1コースが逃げたとき」の2着のコースの枠（.nsc-course）が、コースの数字に合う艇の色（3コースなら3号艇の赤）だった。
// 直した後は、どのコースも同じ色の無い枠になる

async function inlineBackgrounds(locator) {
  return locator.evaluateAll((els) => els.map((el) => el.style.background));
}

async function computedBackgrounds(locator) {
  return locator.evaluateAll((els) =>
    els.map((el) => getComputedStyle(el).backgroundColor),
  );
}

test.describe("進入コースに艇の色を付けない（G1 束2）", () => {
  test("直近走の帯の進入コースに艇の色の地が付かない", async ({ page }) => {
    await page.goto("/race/2026-09-29-02-12");
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    await page.locator(".rwit-boat-chip").nth(1).click({ timeout: 30000 });
    await page.getByRole("button", { name: /SG・G1/ }).click();
    const courses = page.locator(".rrb-item .rrb-course");
    await expect(courses.first()).toBeVisible({ timeout: 30000 });
    const inline = await inlineBackgrounds(courses);
    expect(inline.every((bg) => bg === "")).toBe(true);
  });

  test("1コースが逃げたときの2着のコースは、コースが違っても同じ地の色", async ({
    page,
  }) => {
    await page.goto("/race/2026-09-29-16-12");
    await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
    const courses = page.locator(".nsc-card .nsc-course");
    await expect(courses.first()).toBeVisible({ timeout: 30000 });
    expect(await courses.count()).toBeGreaterThan(1);
    expect(new Set(await computedBackgrounds(courses)).size).toBe(1);
  });
});
