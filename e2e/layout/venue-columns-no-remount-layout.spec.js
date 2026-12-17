// 会場ページで幅が 1440px をまたいで縮んでも、本文の節（今節のモーター）が付け直されず「読み込み中…」に戻らないこと。
// 以前は VenueColumns が 1440px 以上の左の面（rail）の有無で子の木の位置を変え、縮めると本文の全部が作り直された。
// 作り直しでは節の取得が先頭からやり直され、図が消えている間（毎回数百ms〜）の測りが null になる（venue-motor-pair-gap-layout が CI で赤）
import { test, expect } from "../fixtures.js";

test("会場ページ: 1920px から 1280px に縮めても、今節のモーターの節は同じ要素のまま残り、取り直さない", async ({
  page,
}) => {
  test.skip(page.viewportSize().width < 1440, "PC の組で幅を変えて見る");
  test.setTimeout(240000);
  const startDateRequests = [];
  page.on("request", (r) => {
    if (r.url().includes("venue_motor_start_dates")) startDateRequests.push(r.url());
  });
  await page.goto("/venue/2", { waitUntil: "domcontentloaded" });
  const pair = page.locator(".venue-race-list-container .vmm-card > .vmm-pair > *");
  for (let i = 0; i < 40 && (await pair.count()) < 2; i += 1) {
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(400);
  }
  await expect(pair).toHaveCount(2, { timeout: 60000 });
  const before = startDateRequests.length;
  await page.evaluate(() => {
    document.querySelector(".vmm-card").dataset.keep = "1";
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => ({
    kept: document.querySelector(".vmm-card")?.dataset.keep ?? null,
    loading: Boolean(document.querySelector(".vmm-loading")),
    pair: Boolean(document.querySelector(".vmm-card > .vmm-pair")),
  }));
  expect(after.kept, "節が同じ要素のまま（付け直されていない）").toBe("1");
  expect(after.loading, "「読み込み中…」に戻らない").toBe(false);
  expect(after.pair, "表と図の組が消えない").toBe(true);
  expect(startDateRequests.length - before, "縮めてもモーターの取得を取り直さない").toBe(0);
  // 戻しても同じ
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => document.querySelector(".vmm-card")?.dataset.keep ?? null), "広げても同じ要素のまま").toBe("1");
});
