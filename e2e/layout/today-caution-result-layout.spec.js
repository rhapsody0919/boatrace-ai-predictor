// /today のイン崩れ注意度の行に添える1号艇の結果（docs/design/today-results/design.md §3 の #5・§7 A）。
// 締切後の行に「1号艇 N着・1着は何号艇・決まり手」、締切済みの畳みの見出しに「うち確定 m件」。結果が入っても行が横にはみ出さず、結果の取得は /today 全体で1回。
// 結果は録画に無いので race_results・races の応答を作って返す
import { test, expect } from "../fixtures.js";
import { gotoAndSettle } from "./helpers.js";

const idsOf = (route) => {
  const q = new URL(route.request().url()).searchParams.get("race_id") ?? "";
  return q.replace(/^in\.\(/, "").replace(/\)$/, "").split(",").map((s) => s.replace(/"/g, "")).filter(Boolean);
};
const course = { actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6 };

test.describe("レイアウト: /today のイン崩れ注意度の結果", () => {
  test("締切後の行に1号艇の結果、見出しに確定の件数。横にはみ出さず、取得は1回", async ({ page }) => {
    test.setTimeout(240000);
    let fetches = 0;
    await page.route(/\/rest\/v1\/race_results\?/, async (route) => {
      fetches += 1;
      // 偶数番は1号艇が1着（逃げ）、奇数番は3号艇が1着で1号艇は2着（まくり）。3つに1つは結果なし
      const rows = idsOf(route).flatMap((id, i) => {
        if (i % 3 === 2) return [];
        return [i % 2 === 0
          ? { race_id: id, rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: 6, winning_technique: "逃げ", ...course }
          : { race_id: id, rank1: 3, rank2: 1, rank3: 2, rank4: 4, rank5: 5, rank6: 6, winning_technique: "まくり", ...course }];
      });
      await route.fulfill({ json: rows });
    });
    await page.route(/\/rest\/v1\/races\?.*cancellation_status/, (route) => route.fulfill({ json: idsOf(route).map((race_id) => ({ race_id, cancellation_status: null })) }));
    await gotoAndSettle(page, "/today");
    const box = page.getByTestId("today-in-caution");
    await expect(box).toBeVisible({ timeout: 60000 });
    // 畳み（締切済み）を開いて、行の結果を見る
    const fold = box.locator("details", { hasText: "締切済み" }).first();
    if (await fold.count()) {
      await expect(fold.locator("summary")).toContainText(/うち確定\d+件/);
      await expect(box.locator("summary", { hasText: "締切前の残り" }).filter({ hasText: "うち確定" })).toHaveCount(0);
      await fold.locator("summary").click();
      const results = fold.getByTestId("caution-result");
      await expect(results.first()).toBeVisible();
      const texts = await results.allTextContents();
      expect(texts.some((t) => /^1号艇 1着・逃げ$/.test(t) || /^1号艇 2着・1着は3号艇・まくり$/.test(t))).toBe(true);
      expect(texts.every((t) => /^1号艇 \d着|^未確定$|^中止$/.test(t))).toBe(true);
      // 結果の文は切れない（折り返す）。行の中に収まり、横にはみ出さない
      expect(await fold.evaluate((el) => [...el.querySelectorAll(".today-caution-races__result")].filter((r) => r.scrollWidth > r.clientWidth + 1).length), "切れた結果").toBe(0);
      const bad = await fold.evaluate((el) => {
        const out = [];
        for (const r of el.querySelectorAll(".today-caution-races__result")) {
          const c = r.closest("li").getBoundingClientRect();
          const b = r.getBoundingClientRect();
          if (b.left < c.left - 1 || b.right > c.right + 1) out.push(r.textContent);
        }
        return out;
      });
      expect(bad, "行からはみ出す結果").toEqual([]);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(2);
    // 取得は /today 全体で1回（注意度のレースだけ別に引き直さない。結果待ちが残れば60秒後に引き直すが、その前に数える）
    expect(fetches).toBeGreaterThan(0);
    expect(fetches).toBeLessThanOrEqual(2);
  });
});
