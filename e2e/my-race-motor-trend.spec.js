// /my のレースボードの部品「モーターの推移（2連率・3連率を切り替え）」。押した率は部品の保存の view に残り、再読み込みでも保たれる。
// 切り替えると図の札の testid・題が替わる。個別の2つは切り替えの無いまま残る。世代と走は偽の応答（motorGenerationMock.js）
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

const KEY = "boatai-user:layout:myRace";

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    // 再読み込みでも走る init script が、押した選びを消さないよう、保存が無いときだけ入れる
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await mockGeneration(page);
  await page.route((url) => url.pathname.endsWith("/race_entries") && url.search.includes("race_id=eq."), (route) =>
    route.fulfill({ json: [1, 2, 3, 4, 5, 6].map((b) => ({ boat_number: b, player_name: `選手 ${b}`, motor_number: 10 + b })) }));
  await page.route((url) => url.pathname.endsWith("/exhibition_data") && url.search.includes("race_id=eq."), (route) => route.fulfill({ json: [] }));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
}

test("モーターの切り替え: 見出しは訳された名で、押した率で図が替わり、保存の view に残る", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.motor.trend" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("h2").first()).toHaveText("モーターの推移（2連率・3連率を切り替え）");
  const two = part.getByRole("button", { name: "2連率", exact: true });
  const three = part.getByRole("button", { name: "3連率", exact: true });
  await expect(two).toHaveAttribute("aria-pressed", "true");
  await expect(part.getByTestId("my-race-motor-top2")).toBeVisible();
  await expect(part.locator(".mtc-chart")).toBeVisible({ timeout: 30000 });
  await expect(part.locator(".mtc-tag")).toHaveText("2連率 公式");
  await three.click();
  await expect(three).toHaveAttribute("aria-pressed", "true");
  await expect(two).toHaveAttribute("aria-pressed", "false");
  await expect(part.getByTestId("my-race-motor-top3")).toBeVisible();
  await expect(part.locator(".mtc-tag")).toHaveText("3連率 公式");
  await expect(part.getByTestId("my-race-motor-top2")).toHaveCount(0);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items[0], KEY);
  expect(saved).toMatchObject({ card: "myRace.motor.trend", view: "top3Rate" });
  await page.reload({ waitUntil: "domcontentloaded" });
  const again = page.locator("section.my-part").first();
  await expect(again.getByRole("button", { name: "3連率", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 30000 });
  await expect(again.getByTestId("my-race-motor-top3")).toBeVisible();
});

test("モーターの個別の2つ: 切り替えは出さない（1つずつ見る人のため、残す）", async ({ page }) => {
  await open(page, [{ card: "myRace.motor.top3Rate" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.getByTestId("my-race-motor-top3")).toBeVisible({ timeout: 30000 });
  await expect(part.getByRole("button", { name: "2連率", exact: true })).toHaveCount(0);
});
