// 出走6艇の新人の札（docs/design/race-rookie-badge、オーナー承認 2026-12-08）が、新人6人の最悪の場合でも
// 欄から横にはみ出さないこと。スマホ・タブレットは折り返しの行、1440px 以上は左の面（rail、248px）の3行目。
// 2026-10-06 の 18場 10R は6人とも登録番号5070以上なので、6人とも新人で長い事実（3桁の走数）を返す
import { test, expect } from "../fixtures.js";
import { OVERFLOW_TOLERANCE_PX } from "./helpers.js";

const PATH = "/race/2026-10-06-18-10";

test("新人6人でも札と事実が欄の幅に収まり、ページが横にはみ出さない", async ({ page }) => {
  await page.route("**/rest/v1/run_facts*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "content-range": "0-0/388",
        "access-control-allow-origin": "*",
        "access-control-expose-headers": "Content-Range",
      },
      body: JSON.stringify([{ race_date: "2025-03-01" }]),
    }),
  );
  await page.goto(PATH);
  const entrants = page.getByTestId("race-entrants");
  await expect(entrants.locator(".race-entrants__item")).toHaveCount(6, { timeout: 25000 });
  const tags = entrants.locator(".race-entrants__rookie-tag");
  await expect(tags).toHaveCount(6);
  await expect(tags.first()).toContainText("デビューから388走");

  const box = await entrants.boundingBox();
  for (let i = 0; i < 6; i += 1) {
    const tag = await tags.nth(i).boundingBox();
    expect(tag.x + tag.width).toBeLessThanOrEqual(box.x + box.width + OVERFLOW_TOLERANCE_PX);
  }
  const fits = await page.evaluate(
    (tol) => document.documentElement.scrollWidth <= window.innerWidth + tol,
    OVERFLOW_TOLERANCE_PX,
  );
  expect(fits).toBe(true);
});
