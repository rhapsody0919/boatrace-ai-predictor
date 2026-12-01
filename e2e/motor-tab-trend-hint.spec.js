// モータ情報タブの推移: 横の日付・押し方・太線の小さな注記は画面に出さず、見出しの「?」の中に書く
// （推移の図の共通の形、取りまとめ 2026-12-01・オーナー「この形で入れる」）。押す前の枠は最新の点の値
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

test("推移の注記は画面に無く、見出しの「?」に横の日付・押し方・太線の説明がある", async ({ page }) => {
  await mockGeneration(page);
  await page.goto(`/race/${raceId}?tab=motor`);
  const head = page.locator(".motor-condition-container .trc-head");
  await expect(head.locator(".trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
  await head.locator(".trc-tab", { hasText: "推移" }).click();
  await expect(page.locator(".mtc-chart .trc-stroke")).toHaveCount(6);

  await expect(page.locator(".mtc-chart text", { hasText: "横は入れ替えからの日付" })).toHaveCount(0);
  await expect(page.locator(".mtc-boats .trc-hint")).toHaveCount(0);
  await expect(page.locator(".mtc-wrap .trc-tiphint")).toHaveCount(0);
  // 押す前の枠は最新の点の値（節の初日の公式2連率）
  await expect(page.locator(".mtc-wrap .trc-tipslot")).toContainText("節の初日の公式2連率");

  await head.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  await expect(pop).toContainText("6基とも同じ");
  await expect(pop).toContainText("図を押すと、選んだ艇のその節の選手・着順・値を図の下に出します");
  await expect(pop).toContainText("下の艇を押すと、その艇を太線にします");
  // 押す操作は1回だけ書く（ファン評価 12/01: 「点を押すと」と「図を押すと」が2重だった）
  await expect(pop).not.toContainText("選んだ艇の点を押すと");
});
