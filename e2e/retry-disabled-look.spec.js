import { test, expect } from "./fixtures.js";
import { RACE_ID, serve } from "./outer-alert-live-mock.js";

/**
 * 再読み込みの釦は、読み直している間（押せない間）は押せる時の色にしない。大きさは変えない
 */

test.describe.configure({ timeout: 120_000 });

for (const scheme of ["light", "dark"]) {
  test(`${scheme}: 押せない間の釦は色が変わり、大きさは同じ`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 375, height: 900 });
    await serve(page);
    let held = null;
    await page.route("**/rest/v1/exhibition_data*", async (route) => {
      await held;
      await route.fulfill({ status: 500, json: { message: "boom" } });
    });
    await page.goto(`/race/${RACE_ID}?tab=aiPrediction&outer_live=1`);
    const box = page.getByTestId("oalv").getByRole("alert");
    await expect(box).toContainText("読み込めませんでした", { timeout: 40000 });
    const button = box.getByRole("button");
    const look = () => button.evaluate((el) => ({ color: getComputedStyle(el).backgroundColor, width: el.offsetWidth, height: el.offsetHeight }));
    const before = await look();
    let answer;
    held = new Promise((resolve) => (answer = resolve));
    await button.click();
    await expect(button).toBeDisabled({ timeout: 2000 });
    const busy = await look();
    expect(busy.color).not.toBe(before.color);
    expect(busy.height).toBe(before.height);
    if (process.env.SHOT_DIR) await box.screenshot({ path: `${process.env.SHOT_DIR}/retry-busy-${scheme}.png` });
    answer();
    await expect(button).toBeEnabled({ timeout: 30000 });
  });
}
