// 使い方ガイドのタブの数と並びが、レース詳細の実際のタブ（龍神ソナーを含む）とそろっていることを守る
import { test, expect } from "./fixtures.js";

// 正本は PredictionPanelTabs.jsx（並びは1日の流れの順、導線の直し 2026-12。龍神ソナーは ANALOGY_FINDER_PUBLIC=true で公開済み）。
// タブの名前は IN_CAUTION_PUBLIC=true の公開後の物（AI予想→イン崩れ、#3622）
const TABS = [
  "基本情報",
  "枠別情報",
  "モーター",
  "今節",
  "龍神ソナー",
  "AI予想", // 2026-12-16 にタブ名を「イン崩れ」から「AI予想」へ（ja）
  "直前情報",
  "オッズ",
  "結果",
];

test("使い方ガイドのステップ4は、発走前8つ・確定で9つのタブを実際の並びで載せる", async ({
  page,
}) => {
  await page.goto("/how-to-use");
  // ガイドはステップごとに切り替える。タブの説明はステップ4
  await page.locator(".step-nav-btn", { hasText: "Step 4" }).click();
  const detail = page.locator(".step-detail", { hasText: "タブの内容" });
  const items = detail.locator("ul > li");
  await expect(items).toHaveCount(TABS.length);
  for (const [index, tab] of TABS.entries()) {
    await expect(items.nth(index).locator("strong").first()).toHaveText(tab);
  }
  const intro = page.locator("p", { hasText: "データ出走表の上にタブが並んでいます" });
  await expect(intro).toContainText("発走前は8つ");
  await expect(intro).toContainText("加わって9つになります");
  // 並びの説明（1日の流れの順、導線の直し 2026-12。前は「前半の5つは6艇をまとめて見る」の粒度の順）
  await expect(page.getByText("並びは1日の流れの順です")).toBeVisible();
});
