import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシスト 軸の要約の「差がつく材料」の入口の行（G1 束10b、オーナー承認 2026-12-02）。
 * 1行目は「1号艇の差がつく材料 3項目」（380件の「件」と分ける）、2行目は「項目名 6艇中◯位」の塊を「・」でつなぎ、
 * 残りは「ほか1項目」。塊の中では折り返さない（白い空きで切れるのは塊の間だけ）。
 * 例のレースは 2026-10-06 徳山10R（準優勝戦）。1号艇の6艇のうち、当地勝率は6号艇が記録なしで5艇中5位、平均ST は6艇中1位
 */

test.use({ viewport: { width: 375, height: 812 } });

async function openAssist(page) {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
}

test("入口の行は「3項目」と、先頭2項目の6艇中の順位、ほか1項目", async ({
  page,
}) => {
  await openAssist(page);
  const btn = page.getByRole("button", { name: /^1号艇の差がつく材料 \d+項目/ });
  await expect(btn).toHaveText(
    /^1号艇の差がつく材料 3項目当地勝率 記録のある5艇中5位・平均ST（直近30走） 6艇中1位・ほか1項目/,
  );
  await expect(btn).not.toContainText("▲");
  await expect(btn).not.toContainText("件");
});

test("項目の塊は途中で折り返さない（nowrap）", async ({ page }) => {
  await openAssist(page);
  const btn = page.getByRole("button", { name: /^1号艇の差がつく材料 \d+項目/ });
  const chunks = btn.locator(".ta-facts-entry-names > span");
  await expect(chunks).toHaveCount(2);
  for (const i of [0, 1]) {
    const ws = await chunks
      .nth(i)
      .evaluate((el) => getComputedStyle(el).whiteSpace);
    expect(ws).toBe("nowrap");
  }
});
