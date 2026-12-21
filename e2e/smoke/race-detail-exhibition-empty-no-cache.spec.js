// 展示の前に開いたレースでも、展示が DB に入った後に開き直せば、AI用にコピーと札に展示が入る
// （展示の値が無い取得の結果を30分キャッシュに残さない。BOA-497 のモーターと同じ守り、12/8 尼崎5R の報告から）
import { test, expect } from "../fixtures.js";
import { openFixedRaceBeforeStart } from "./helpers.js";
import { routeAnalogyV16 } from "../analogy-v16-fixture.js";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("展示の前に開いたレースを、展示が入った後に開き直すと、札が展示反映済みになりコピーに展示タイムが入る", async ({ page }) => {
  test.setTimeout(120000);
  let published = false;
  const rows = (extra) => (published ? [{ boat_number: 1, ...extra }] : []);
  await page.route("**/rest/v1/rpc/get_race_exhibition_trend*", (route) =>
    route.fulfill({ json: rows({ exhibition_time: 6.78 }) }),
  );
  await page.route("**/rest/v1/rpc/get_race_st_predictability*", (route) =>
    route.fulfill({ json: rows({ exhibition_st: 0.12 }) }),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await routeAnalogyV16(page, { preview: false });
  await openFixedRaceBeforeStart(page);
  await expect(page.locator(".ai-copy-banner__badge")).toHaveText("展示前", { timeout: 15000 });

  published = true; // 展示が DB に入った
  await page.reload();
  await expect(page.locator(".ai-copy-banner__badge")).toHaveText("展示反映済み", { timeout: 15000 });
  await page.locator(".ai-copy-btn-banner").click();
  await expect(page.getByRole("status")).toContainText("コピーしました");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("6.78");
});
