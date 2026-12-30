// レース詳細に戻った時の取り直しが失敗した知らせは、ボタンを文の右に残して低く出す（375px で約110px になっていた）
import { test, expect } from "../fixtures.js";

const DATE = "2026-10-26";
const entries = [1, 2, 3, 4, 5, 6].map((number) => ({
  number,
  name: `テスト選手${number}`,
  grade: "B1",
  age: 30,
  winRate: 5,
  localWinRate: 5,
  motorNumber: number,
  motor2Rate: 35,
  boatNumber: number,
  boat2Rate: 35,
}));

test("取り直しの失敗の知らせは、ボタンが文の右に並び、高くならない", async ({
  page,
}) => {
  await page.clock.install({ time: new Date(`${DATE}T10:00:00+09:00`) });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  let down = false;
  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/analogy/**", (route) =>
    route.fulfill({ json: { status: "not_saved" } }),
  );
  await page.route("**/api/predictions/**", (route) =>
    down
      ? route.fulfill({ status: 500, json: { error: "test" } })
      : route.fulfill({
          json: {
            races: [
              {
                raceId: `${DATE}-09-01`,
                venueCode: 9,
                venue: "津",
                raceNumber: 1,
                startTime: "23:50",
                entries,
                predictions: null,
                exhibitionData: [],
                result: null,
              },
            ],
          },
        }),
  );
  // 全部の版（2段目）が届く前に時計を進めると、キャッシュが進んだ後の時刻で残り、戻った時の取り直しが
  // キャッシュで足りて失敗しない（遅い CI で知らせが出ずに落ちた）。残った合図を待ってから進める
  const fullCached = page.waitForEvent("console", (message) =>
    message.text().startsWith(`[Cache SET] predictions-${DATE} `),
  );
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.locator(".race-tabs-btn").first()).toBeVisible();
  await fullCached;
  down = true;
  await page.clock.fastForward(31 * 60 * 1000);
  await page.evaluate(() => {
    for (const value of ["hidden", "visible"]) {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }
  });
  const alert = page.locator(".race-tabs > .inline-fetch-error");
  await expect(alert).toBeVisible();
  const box = await alert.boundingBox();
  const text = await alert.locator("span").boundingBox();
  const button = await alert.getByRole("button").boundingBox();
  expect(button.x).toBeGreaterThanOrEqual(text.x + text.width);
  expect(box.height).toBeLessThanOrEqual(90);
  expect(button.height).toBeGreaterThanOrEqual(44);
});
