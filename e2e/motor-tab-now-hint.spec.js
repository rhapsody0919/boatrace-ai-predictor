// モータ情報タブの今の値: 「行を押すと推移」「ベージュの地」「入れ替え前は別のモーター」の注記は、レース詳細のタブでは
// 画面に出さず、見出しの「?」の中に書く（取りまとめ 2026-12-01・オーナー「この形で入れる」）。単独のモーター調子のページは今のまま
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

test("レース詳細のモータ情報タブの今の値は、注記を画面に出さず見出しの「?」に書く", async ({ page }) => {
  await mockGeneration(page);
  await page.goto(`/race/${raceId}?tab=motor`);
  const head = page.locator(".motor-condition-container .mtc-now-head");
  await expect(head.locator(".trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
  await expect(page.locator(".motor-ranking-table")).toBeVisible();

  const notes = page.locator(".motor-condition-container .table-note");
  await expect(notes.filter({ hasText: "表の行をクリック" })).toHaveCount(0);
  await expect(notes.filter({ hasText: "ベージュの地は" })).toHaveCount(0);
  await expect(notes.filter({ hasText: "入れ替えより前は別のモーター" })).toHaveCount(0);

  await head.locator(".term-hint__button").click();
  const pop = page.locator(".term-hint__popover");
  // 文は元の注記と同じ条件で組み立てる（当日のレースで行を押せるので「行を押すと推移」は必ずある。
  // 入れ替えで期間を限った・ベージュの地があるときだけの文は、このデータの有無に依らせず見ない）
  await expect(pop).toContainText("表の行を押すと");
  // 交換Nの数え方・機力指数の意味・出典の断りも画面の段落でなく「?」の中（オーナー 2026-12-15「モータータブは文字が多い」）
  await expect(pop).toContainText("交換N＝");
  await expect(pop).toContainText("機力指数は");
  await expect(notes.filter({ hasText: "交換N＝" })).toHaveCount(0);
  await expect(notes.filter({ hasText: "機力指数は「このモーター" })).toHaveCount(0);
});
