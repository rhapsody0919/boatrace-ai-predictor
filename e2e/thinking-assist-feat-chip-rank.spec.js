import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシストの成績の札（深掘りの「最近よく勝つ」）と出走表の札（図の「直近30走の1着率が一番高い ›」）を、
 * 今日の6艇の順位「直近30走の1着率 6艇中1位」で出す（G1 束11、オーナー承認 2026-12-02）。
 * 例のレース（2026-10-06 徳山10R）の1号艇は直近30走の1着率が6艇中2位なので、固定データを差し替えて1位にする。
 * 範囲は準優勝戦の NCR だと材料がすべてぶれ幅が重なり出走表の札が付かないので、NCR の件数を0にして全国の NC に落とす
 */

test.use({ viewport: { width: 375, height: 812 } });

async function openAssist(page) {
  await routeThinkingAssistV16(page, {
    overrides: {
      facts: (body) => {
        body.today.items.recent_win30.values[0] = 0.99;
        body.facts[body.today.scope_keys["1"].NCR].n = 0;
        return body;
      },
    },
  });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
}

test("出走表の札は「直近30走の1着率 6艇中1位 ›」で、「が一番高い」とは書かない", async ({
  page,
}) => {
  await openAssist(page);
  await expect(
    page.getByRole("button", { name: /直近30走の1着率 6艇中1位/ }).first(),
  ).toBeVisible();
  await expect(page.getByText("直近30走の1着率が一番高い")).toHaveCount(0);
});

test("深掘りの成績の札は「直近30走の1着率 6艇中1位」で、「最近よく勝つ」とは書かない", async ({
  page,
}) => {
  await openAssist(page);
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  const region = page.getByRole("region", { name: "1号艇の詳しい情報" });
  await expect(
    region.locator(".ta-feat-item .ta-tag", {
      hasText: "直近30走の1着率 6艇中1位",
    }),
  ).toBeVisible();
  await expect(region.getByText("最近よく勝つ")).toHaveCount(0);
});
