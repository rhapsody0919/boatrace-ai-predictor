import { test, expect } from "./fixtures.js";
import { BEFORE, serve } from "./outer-alert-live-mock.js";

/** 欠場の読みの失敗は、再読み込みで欠場の読みだけをやり直す。成功したら2つの節の断りが消え、欠場の艇が外れる */

test.describe.configure({ timeout: 120_000 });

const MESSAGE = "欠場の情報を読み込めませんでした";
const LINE = /欠場の艇(を外せていません|が一覧に残っている場合があります)/;

for (const succeeds of [true, false]) {
  test(`/today: 欠場の読み直しが${succeeds ? "成功したら両方の節の断りが消える" : "また失敗すれば断りは残る"}`, async ({ page }) => {
    await serve(page, { date: BEFORE, live: false, absentBoat: 6 });
    let failing = true;
    await page.route("**/rest/v1/exhibition_data*", (route) => (failing ? route.fulfill({ status: 500, json: { message: "boom" } }) : route.fallback()));
    const asked = [];
    page.on("request", (r) => r.url().includes("/rest/v1/") && asked.push(new URL(r.url()).pathname.split("/").pop()));
    await page.goto("/today");
    const alerts = page.getByTestId("outer-alert-today");
    const picks = page.getByTestId("ai-picks");
    await expect(alerts.getByText(LINE)).toBeVisible({ timeout: 30000 });
    failing = !succeeds;
    asked.length = 0;
    await picks.getByRole("button", { name: "再読み込み" }).click();
    if (succeeds) {
      await expect(page.getByText(MESSAGE)).toHaveCount(0, { timeout: 30000 });
      await expect(alerts.getByText(LINE)).toHaveCount(0);
      await expect(alerts).toContainText("欠場で外したアラート 1件（津5R 6号艇）");
      await expect(picks.getByTestId("ai-picks-row")).toHaveCount(0);
      // やり直すのは欠場の読みだけ
      expect(asked.filter((t) => ["outer_alert_predictions", "races", "race_results", "race_entries"].includes(t))).toEqual([]);
    } else {
      await expect(picks.getByRole("button", { name: "再読み込み" })).toBeEnabled({ timeout: 30000 });
      await expect(page.getByText(MESSAGE)).toHaveCount(1);
      await expect(alerts.getByText(LINE)).toBeVisible();
    }
  });
}
