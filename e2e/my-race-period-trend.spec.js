// /my のレースボードの部品「期別の成績（指標を切り替え）」。選んだ指標は部品の保存の view に残り、再読み込みでも保たれる。
// 切り替えると図の札（題の下の aria-label）が替わる。個別の4つは切り替えの無い表のまま残る。録画にある若松9R
import { test, expect } from "./fixtures.js";

const RACE = "2026-12-05-12-12";
const KEY = "boatai-user:layout:myRace";
// 出走表・期別成績は my-race-parts-rates.spec.js と同じ偽の応答（録画にこのレースの期別成績は無い）
const RACER_IDS = [2538, 3747, 3857, 4466, 4832, 4982];
const PERIOD_ROWS = RACER_IDS.flatMap((racer_id, i) =>
  [2023, 2024, 2025, 2026].flatMap((period_year, y) =>
    [1, 2].map((period_no) => ({
      racer_id, period_year, period_no, calc_from: `${period_year}-0${period_no === 1 ? 5 : 11}-01`, calc_to: "x",
      win_rate: 4 + i * 0.4 + y * 0.1, top2_rate: 30 + i * 3 + y, avg_st: 0.14 + i * 0.01 + y * 0.005, starts: 100, finals: 2, wins: 3, grade: i < 3 ? "A1" : "B1",
      first_count: 20, second_count: 20, c1_p3: 3, c2_p3: 3, c3_p3: 3, c4_p3: 3, c5_p3: 3, c6_p3: 3,
    })),
  ),
);

async function open(page, items) {
  await page.addInitScript(({ KEY, items }) => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify({ version: 1, scene: "myRace", items }));
  }, { KEY, items });
  await page.route(/\/rest\/v1\/racer_period_stats\?select=racer_id/, (route) => route.fulfill({ json: PERIOD_ROWS }));
  await page.route(/\/rest\/v1\/race_entries\?select=boat_number%2Cracer_id/, (route) =>
    route.fulfill({ json: RACER_IDS.map((racer_id, i) => ({ boat_number: i + 1, racer_id })) }));
  await page.goto(`/my?race=${RACE}`, { waitUntil: "domcontentloaded" });
}

test("期別の切り替え: 見出しは訳された名で、押した指標で図の札が替わり、保存の view に残る", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.period.trend" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("h2").first()).toHaveText("期別の成績（指標を切り替え）");
  const win = part.getByRole("button", { name: "全国勝率", exact: true });
  await expect(win).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
  const before = await part.locator("section.rcpl").getAttribute("aria-label");
  await part.getByRole("button", { name: "全国3連率", exact: true }).click();
  await expect(part.getByRole("button", { name: "全国3連率", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(win).toHaveAttribute("aria-pressed", "false");
  expect(await part.locator("section.rcpl").getAttribute("aria-label")).not.toBe(before);
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).items[0], KEY);
  expect(saved).toMatchObject({ card: "myRace.period.trend", view: "top3Rate" });
  await page.reload({ waitUntil: "domcontentloaded" });
  const again = page.locator("section.my-part").first();
  await expect(again.getByRole("button", { name: "全国3連率", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 60000 });
});

test("期別の個別の4つ: 切り替えは出さない（1つずつ見る人のため、残す）", async ({ page }) => {
  test.slow();
  await open(page, [{ card: "myRace.period.top2Rate" }]);
  const part = page.locator("section.my-part").first();
  await expect(part.locator("section.rcpl")).toBeVisible({ timeout: 60000 });
  await expect(part.getByRole("button", { name: "全国3連率", exact: true })).toHaveCount(0);
});
