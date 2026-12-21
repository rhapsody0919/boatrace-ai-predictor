import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

// モータ情報タブの今の値（一覧）と推移。一覧の下に推移を縦に両方出す（オーナー 2026-12-12「時系列のグラフはデフォルトで表示」。
// 2026-11-25 承認のモック改訂2の「今の値｜推移」の2択の札はやめた。号機を足した形は同じ）。
// 世代と走は偽の応答で決める（入れ替え 8/06、毎日12レース、6基とも毎レース走る）。点そのものは
// verify-motor-generation-trend（純関数）・取得は verify-motor-generation-runs・図は verify-motor-trend-chart が見る
async function openTrend(page) {
  await page.goto(`/race/${raceId}?tab=motor`);
  const head = page.locator(".motor-condition-container .trc-head");
  await expect(page.locator(".motor-condition-container .mtc-now-head .trc-title")).toHaveText("6基の今の値", { timeout: 30000 });
  await expect(page.locator(".motor-condition-container .trc-tab")).toHaveCount(0);
  await expect(page.locator(".motor-ranking-table")).toBeVisible();
  return head;
}

test("一覧の下に6基の線と号機が出て、一覧も残る。3連率にも切り替わる", async ({ page }) => {
  await mockGeneration(page);
  const head = await openTrend(page);
  // 見出しは短くし、出どころは横の札（取りまとめ 12/01、オーナー「この形で入れる」）
  await expect(head.locator(".trc-title")).toHaveText("2連率の推移");
  await expect(head.locator(".mtc-tag")).toHaveText("公式");
  await expect(page.locator(".motor-ranking-table")).toBeVisible();
  await expect(page.locator(".mtc-chart .trc-stroke")).toHaveCount(6);
  await expect(page.locator(".mtc-chart")).toContainText("8/06 入れ替え");
  await expect(page.locator(".mtc-motor-no")).toHaveCount(6);
  await expect(page.locator(".mtc-motor-no").first()).toContainText("号機");
  await expect(page.locator(".mtc-selected")).toContainText("使用開始 2026/8/6");

  await page.locator(".mtc-boat").nth(2).click();
  await expect(page.locator(".mtc-selected")).toContainText("3号艇");

  await page.locator(".mtc-chip", { hasText: "3連率" }).click();
  await expect(head.locator(".trc-title")).toHaveText("3連率の推移");
  await expect(head.locator(".mtc-tag")).toHaveText("公式");
  // 展示タイムはレース内の平均との差（検証した値と同じ。オーナー 2026-11-25「B 差で作る」）。秒の平均は出さない
  await page.locator(".mtc-chip", { hasText: "展示タイム" }).click();
  await expect(head.locator(".trc-title")).toHaveText("展示タイムの推移");
  await expect(head.locator(".mtc-tag")).toHaveText("レース平均差");

  await expect(page.locator(".motor-ranking-table")).toBeVisible();
});

test("節の点に重ねると吹き出しが出て、節のページへ飛べる。クリックで留め、Esc で閉じる", async ({ page }) => {
  await mockGeneration(page);
  await openTrend(page);
  // 推移は一覧の下にあるので、図を画面に入れてから重ねる
  await page.locator(".mtc-chart").scrollIntoViewIfNeeded();
  const hit = await page.locator(".mtc-chart .trc-hit").boundingBox();
  await page.mouse.move(hit.x + hit.width * 0.5, hit.y + hit.height / 2);
  const tip = page.locator(".mtc-wrap .trc-tip");
  await expect(tip).toBeVisible();
  await expect(tip.locator(".trc-tip-link")).toHaveText("節へ →");
  await expect(tip.locator(".trc-tip-link")).toHaveAttribute("href", /^\/venue\/16\/meet\/2026-\d\d-\d\d$/);
  await expect(tip).toContainText("一般戦");
  await expect(tip).toContainText("乗った選手 選手");
  await expect(tip).toContainText("節の初日の公式2連率");
  await page.mouse.click(hit.x + hit.width * 0.5, hit.y + hit.height / 2);
  await expect(tip.locator(".trc-tip-close")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
});

test("入れ替えから日が浅く20走に届かなければ、線を描かず号機と走数を出す", async ({ page }) => {
  await mockGeneration(page, { start: "2026-09-28" });
  await openTrend(page);
  await expect(page.locator(".mtc-empty")).toContainText("9/28に入れ替えたばかり");
  await expect(page.locator(".mtc-chart")).toHaveCount(0);
  await expect(page.locator(".mtc-motor-no").nth(1)).toHaveText(/^\d+走$/);
  await page.locator(".mtc-to-now").click();
  await expect(page.locator(".motor-ranking-table")).toBeVisible();
});

test("走の取得に失敗したら、推移は空でなく失敗と出す", async ({ page }) => {
  await mockGeneration(page, { fail: true });
  await openTrend(page);
  await expect(page.locator(".mtc-wrap [role='alert']")).toBeVisible();
  await expect(page.locator(".mtc-empty")).toHaveCount(0);
});
