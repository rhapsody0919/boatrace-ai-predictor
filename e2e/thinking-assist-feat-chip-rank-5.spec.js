import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 深掘りの成績の札5種を「項目名 6艇中N位」で出し、押すと値と次の艇の値を出すことを守る（オーナー 12/8「5件とも推奨どおり」）。
 * 例のレース（2026-10-06 徳山10R）は平均ST が1号艇 0.132 で一番、次は5号艇 0.1383。全国勝率・当地勝率は3号艇が一番（当地は6号艇の 0.00 を外した5艇）
 */

test.use({ viewport: { width: 375, height: 812 } });

async function openDeepDive(page, boat) {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
  await page
    .getByRole("button", { name: new RegExp(`^${boat}号艇\\s`) })
    .click();
  return page.getByRole("region", { name: `${boat}号艇の詳しい情報` });
}

test("平均ST の札は「平均ST 6艇中1位」で、押すと値と次に早い艇の値が出る", async ({
  page,
}) => {
  const region = await openDeepDive(page, 1);
  const tag = region.locator(".ta-feat-item .ta-tag", {
    hasText: "平均ST 6艇中1位",
  });
  await expect(tag).toBeVisible();
  await expect(region.getByText("スタートが早い")).toHaveCount(0);
  await tag.click();
  await expect(
    region.getByText("平均ST（直近30走） 0.13（次に早い艇 0.14）"),
  ).toBeVisible();
});

test("全国勝率・当地勝率の札は順位で、判定の言葉（実力上位・〜が得意）を出さない", async ({
  page,
}) => {
  const region = await openDeepDive(page, 3);
  const feats = region.locator(".ta-feat-item .ta-tag");
  await expect(feats.filter({ hasText: "全国勝率 6艇中1位" })).toBeVisible();
  await expect(
    feats.filter({ hasText: "当地勝率 記録のある5艇中1位" }),
  ).toBeVisible();
  await expect(region.getByText("実力上位")).toHaveCount(0);
  await expect(region.getByText("徳山が得意")).toHaveCount(0);
});
