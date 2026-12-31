import { test, expect } from "../fixtures.js";
import { RACE_ID, serve } from "../outer-alert-live-mock.js";

/** 展示後の予想の6艇の表は、6文字・7文字の名前（姓と名の間の空白を含む）を切らない */
test("6文字・7文字の名前が切れない", async ({ page }) => {
  const names = ["長谷川　雅和", "勅使河原　直樹"];
  await serve(page, { names });
  await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
  for (const [i, name] of names.entries()) {
    const span = page.getByTestId(`oalv-boat-${i + 1}`).locator(".oalv-who > span[translate]");
    await expect(span).toHaveText(name, { timeout: 30000 });
    expect(await span.evaluate((el) => el.scrollWidth - el.clientWidth), name).toBeLessThanOrEqual(0);
  }
});
