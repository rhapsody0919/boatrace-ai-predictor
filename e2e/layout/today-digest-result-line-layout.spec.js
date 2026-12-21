// /today の紹介の行（逃げ・まくり・逃がし）に添える結果の1行（docs/design/today-results/design.md §3・§7 A）。
// 確定（N着・1着は何号艇・決まり手）・中止・結果なしを出し分け、結果が入っても横にはみ出さず、結果の行がカードの中に収まること。
// 結果は録画に無いので race_results・races の応答を作って返す（紹介の行は録画の過去日 DIGEST_FIXED_DATE の朝の保存）
import { test, expect } from "../fixtures.js";
import { DIGEST_FIXED_DATE, gotoAndSettle } from "./helpers.js";

const idsOf = (route) => {
  const q = new URL(route.request().url()).searchParams.get("race_id") ?? "";
  return q.replace(/^in\.\(/, "").replace(/\)$/, "").split(",").map((s) => s.replace(/"/g, "")).filter(Boolean);
};

test.describe("レイアウト: /today の紹介の行の結果", () => {
  test("確定・中止・結果なしを出し分け、横にはみ出さない", async ({ page }) => {
    test.setTimeout(240000);
    await page.route(/\/rest\/v1\/race_results\?/, async (route) => {
      const ids = idsOf(route);
      // 3つに1つずつ: 1号艇が逃げで1着／3号艇が1着で1号艇は2着（まくり）／結果なし（どの行が画面の先頭に来ても3状態が混ざる）
      const course = { actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6 };
      const rows = ids.flatMap((id, i) => {
        if (i % 3 === 0) return [{ race_id: id, rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: 6, winning_technique: "逃げ", ...course }];
        if (i % 3 === 1) return [{ race_id: id, rank1: 3, rank2: 1, rank3: 2, rank4: 4, rank5: 5, rank6: 6, winning_technique: "まくり", ...course }];
        return [];
      });
      await route.fulfill({ json: rows });
    });
    await page.route(/\/rest\/v1\/races\?.*cancellation_status/, async (route) => {
      const ids = idsOf(route);
      await route.fulfill({ json: ids.map((id, i) => ({ race_id: id, cancellation_status: i % 3 === 2 && i % 2 === 0 ? "confirmed" : null })) });
    });
    await gotoAndSettle(page, `/today?date=${DIGEST_FIXED_DATE}`);
    const lines = page.getByTestId("digest-result");
    await expect(lines.first()).toBeVisible({ timeout: 60000 });
    const states = await lines.evaluateAll((els) => els.map((e) => e.getAttribute("data-state")));
    expect(states).toContain("finished");
    expect(states).toContain("pending");
    // 確定した行は「N着」と、1着の艇と決まり手が出る（外れの行も同じ量の情報）
    const finished = lines.locator("xpath=self::*[@data-state='finished']");
    await expect(finished.first()).toContainText(/着/);
    await expect(finished.first()).toContainText(/逃げ|まくり/);
    await expect(page.getByText("結果の記録がありません").first()).toBeVisible();
    // 節の頭に「（うち確定 m件）」（取得が済んだ後だけ）と、注目レースにも結果の行
    await expect(page.locator(".digest-section__count", { hasText: /うち確定\d+件/ }).first()).toBeVisible();
    await expect(page.locator(".featured-race").getByTestId("digest-result")).toBeVisible();
    // 注目カードの結果の行は、1200px 以上でも「このレースの詳細を見る」ボタンの上（同じ列の中）にある
    const feat = await page.evaluate(() => {
      const r = document.querySelector(".featured-race .digest-result").getBoundingClientRect();
      const c = document.querySelector(".featured-race__cta").getBoundingClientRect();
      return { resultBottom: r.bottom, ctaTop: c.top };
    });
    expect(feat.resultBottom, "結果の行はボタンの上").toBeLessThanOrEqual(feat.ctaTop + 1);
    // 結果の行はカードの中に収まり、横にはみ出さない
    const m = await page.evaluate(() => {
      const bad = [];
      for (const l of document.querySelectorAll(".digest-result")) {
        const c = l.closest(".digest-card, .featured-race").getBoundingClientRect();
        const r = l.getBoundingClientRect();
        if (r.left < c.left - 1 || r.right > c.right + 1) bad.push(l.textContent.slice(0, 20));
      }
      return { bad, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(m.bad, "カードからはみ出す結果の行").toEqual([]);
    expect(m.overflow).toBeLessThanOrEqual(2);
  });

  test("結果の取得に失敗したら、結果の行は空けたまま失敗の札を出す（「結果なし」「未確定」にしない）", async ({ page }) => {
    test.setTimeout(240000);
    await page.route(/\/rest\/v1\/race_results\?/, (route) => route.fulfill({ status: 500, json: { message: "boom" } }));
    await gotoAndSettle(page, `/today?date=${DIGEST_FIXED_DATE}`);
    await expect(page.getByText("紹介のレースの結果を読み込めませんでした")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("digest-result")).toHaveCount(0);
  });
});
