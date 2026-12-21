// 枠別情報タブの「展開の材料」カード（設計 docs/design/race-tenkai-materials/）。
// 下の3枚（.race-split）は今のまま、その下に全幅の1段で出る。375〜1920px で横にはみ出さない。
// 縦線の期待値（racer_course_technique_stats）は録画に無いので、固定の値で差し替える
import { test, expect } from "../fixtures.js";

const PATH = "/race/2026-09-27-02-11?tab=waku";

async function openCard(page) {
  await page.route("**/rest/v1/racer_course_technique_stats?*", (route) => {
    const ids = (decodeURIComponent(route.request().url()).match(/in\.\(([^)]*)\)/)?.[1] ?? "")
      .split(",")
      .filter(Boolean);
    route.fulfill({
      json: ids.flatMap((id) =>
        [1, 2, 3, 4, 5, 6].map((c) => ({ racer_id: Number(id), course: c, nige_expected: 55.2, makuri_expected: 6.5 })),
      ),
    });
  });
  await page.goto(PATH, { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("tenkai-materials");
  await expect(card).toBeVisible({ timeout: 30000 });
  await expect(page.locator("[data-testid^='tenkai-row-']").first()).toBeVisible({ timeout: 30000 });
  return card;
}

const box = (loc) =>
  loc.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, bottom: r.bottom };
  });

test.describe("レイアウト: 展開の材料カード", () => {
  test("下の3枚の下に全幅で出て、横にはみ出さない", async ({ page }) => {
    const card = await openCard(page);
    const split = page.locator(".rwit-lower > .race-split");
    // 下の3枚は遅れて読み込まれて伸びる（CI で 20px 伸びた）。カードと下の3枚を同じ瞬間に測り、伸びが止まるまで待つ
    const gap = () =>
      page.evaluate(() => {
        const c = document.querySelector("[data-testid='tenkai-materials']").getBoundingClientRect();
        const s = document.querySelector(".rwit-lower > .race-split").getBoundingClientRect();
        return c.top - s.bottom;
      });
    await expect.poll(gap, { message: "カードは下の3枚（.race-split）の下", timeout: 15000 }).toBeGreaterThanOrEqual(-1);
    const c = await box(card);
    const s = await box(split);
    const vw = page.viewportSize().width;
    if (vw >= 1200) {
      expect(Math.abs(c.w - s.w), "カードの幅は下の3枚（.race-split）と同じ（全幅の1段）").toBeLessThanOrEqual(2);
    } else {
      // 1199px 以下は .race-split が列を持たず縦に積むので、画面の幅いっぱい（余白を除く）に出ることを見る
      expect(c.w, "カードは画面の幅いっぱい（全幅の1段）").toBeGreaterThanOrEqual(vw - 64);
    }
    const inSplit = await card.evaluate((e) => !!e.closest(".race-split"));
    expect(inSplit, "カードは .race-split の中に入れない（下の3枚の列を変えない）").toBe(false);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "ページが横にはみ出さない").toBeLessThanOrEqual(0);
    const cardOverflow = await card.evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(cardOverflow, "カードの中が横にはみ出さない").toBeLessThanOrEqual(0);
  });

  test("行は6艇以内で、期待を渡すと縦線が出る", async ({ page }) => {
    await openCard(page);
    const boats = await page
      .locator("[data-testid^='tenkai-row-']")
      .evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-testid").replace("tenkai-row-", ""))));
    expect(boats.length, "行は6艇（欠場の艇を除く）以内").toBeLessThanOrEqual(6);
    expect(boats.length).toBeGreaterThan(0);
    const ticks = await page.locator("[data-testid^='tenkai-tick-']").count();
    expect(ticks, "期待を渡したので縦線が出る").toBeGreaterThan(0);
  });
});
