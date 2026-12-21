// 思考アシストのガイドの段②（1号艇）の1文が、札を今日の6艇での順位と案内し、画面から消えた「▲」を案内しないことを守る
// 差がつく材料の札は「▲6艇で一番…」から「6艇中◯位」に替わったが、段②だけが「▲は今日6艇で一番上か一番下」と古い印を案内していた
// （レース詳細の部品化の数え直し 2026-12-08）
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

test("ガイドの段②は札を6艇での順位と案内し、▲を案内しない", async ({
  page,
}) => {
  await routeThinkingAssistV16(page, { preview: true });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible();
  await page.getByRole("button", { name: "ガイド", exact: true }).click();
  await page.getByRole("button", { name: "次へ" }).click(); // ①→②
  await expect(page.getByText("②1号艇")).toBeVisible();
  await expect(page.getByText("札は今日の6艇での順位")).toBeVisible();
  await expect(page.getByText("一番上か一番下")).toHaveCount(0);
});
