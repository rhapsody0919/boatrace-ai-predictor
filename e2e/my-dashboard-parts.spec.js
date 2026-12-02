// /my の既定の部品の中身（T3b の1、docs/design/my-dashboard/ spec §2）。締切が近いレース・今日のイン崩れ注意度・
// 勝率の変化が、中身（注意度は試作の短い形）か spec §2 の0件の文を出す（取得の失敗の表示 InlineFetchError は出ない）。
// お気に入り選手の出走はまだ仮の1行（T3b の2）
import { test, expect } from "./fixtures.js";

const part = (page, name) => page.locator(".my-part", { has: page.locator(".my-part__title h2", { hasText: name }) });

test("既定の3部品が中身か0件の文を出し、☆選手の出走は仮の1行", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto("/my", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".my-dashboard__title")).toBeVisible({ timeout: 20000 });

  const deadline = part(page, "締切が近いレース");
  await expect(deadline.locator(".upcoming-deadline:not(.upcoming-deadline--placeholder), .my-part-zero"))
    .toBeVisible({ timeout: 20000 });
  const caution = part(page, "今日のイン崩れ注意度");
  await expect(caution.locator(".my-caution, .my-part-zero")).toBeVisible({ timeout: 20000 });
  if (await caution.locator(".my-caution").count()) {
    // 試作の短い形: 3つの帯・帯ごとの札は3つまで・結果を保証しない断り（ファン評価 P1 の長さの直し）
    await expect(caution.locator(".my-caution__band")).toHaveCount(3);
    for (const band of await caution.locator(".my-caution__band").all())
      expect(await band.locator(".my-caution__chip").count()).toBeLessThanOrEqual(3);
    await expect(caution.locator(".my-caution__note")).toContainText("保証するものではありません");
    await expect(caution.locator(".today-caution-split")).toHaveCount(0);
  }
  const form = part(page, "勝率の変化");
  await expect(form.locator(".frd, .my-part-zero")).toBeVisible({ timeout: 20000 });
  if (await form.locator(".frd").count()) {
    await expect(form.locator(".frd-title")).toContainText("上がった5人");
    expect(await form.locator(".frd li").count()).toBeLessThanOrEqual(5);
  }
  await expect(page.locator(".my-part .inline-fetch-error, .my-part [role='alert']")).toHaveCount(0);
  await expect(part(page, "お気に入り選手の出走").locator(".my-dashboard__placeholder")).toBeVisible();
});
