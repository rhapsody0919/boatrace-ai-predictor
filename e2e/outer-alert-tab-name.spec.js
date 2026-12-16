import { test, expect } from "./fixtures.js";

/**
 * レース詳細の AI予想タブの名前と見出しの札（outer-boats-alert spec FR-4、モック版15、オーナー承認 2026-12-10）。
 *   - タブ名のフラグを true にした（2026-12-16）ので、クエリ無しでも ja は「AI予想」。ほかの言語は注意度の訳のまま（着順の見込みの節が ja だけのため）
 *   - 「着順の見込み」の見出しに「新しい」の札と「?」、「1着・2着の見込み」の見出しに「?」
 * 表はまだ空なので、DB に依存しないよう outer_alert_predictions と予想の API を差し替える（e2e/outer-alert-tab.spec.js と同じ形）。
 */

test.describe.configure({ timeout: 120_000 });

const DATE = "2026-09-22";
const RACE_ID = `${DATE}-09-01`;
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({
  number: i,
  name: `テスト選手${i}`,
  grade: "B1",
  age: 30,
  winRate: 5.0,
  localWinRate: 5.0,
  motorNumber: i,
  motor2Rate: 35,
  boatNumber: i,
  boat2Rate: 35,
}));
const edgeData = {
  generatedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  races: [
    {
      raceId: RACE_ID,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "一般",
      raceStage: "予選",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

// 6艇とも同じ見込み（1着 1/6、3連単120通りは 1/120）。値はこの試験では見ない
const ROW = {
  race_id: RACE_ID,
  racer_ids: [4001, 4002, 4003, 4004, 4005, 4006],
  p_win: Array(6).fill(1 / 6),
  p_top2: Array(6).fill(2 / 6),
  p_top3: Array(6).fill(3 / 6),
  p_top3_rookie: Array(6).fill(null),
  p_trifecta: Array(120).fill(1 / 120),
  alert5_band: null,
  alert6_band: null,
  model_version: "outer_alert_v2",
};

async function serve(page) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "rejected");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/outer_alert_predictions*", (route) => {
    const single = (route.request().headers()["accept"] ?? "").includes("vnd.pgrst.object");
    return route.fulfill({ json: single ? ROW : [ROW] });
  });
}

const tab = (page, name) => page.getByRole("tab", { name, exact: true });
const open = (page, q) => page.goto(`/race/${RACE_ID}?tab=aiPrediction${q}`);

test("クエリ無しでも ja のタブ名は「AI予想」", async ({ page }) => {
  await serve(page);
  await open(page, "");
  await expect(tab(page, "AI予想")).toHaveAttribute("aria-selected", "true", { timeout: 30000 });
  await expect(tab(page, "イン崩れ")).toHaveCount(0);
});

test("英語のタブ名は注意度の訳（Lane-1 Upset）のまま", async ({ page }) => {
  await serve(page);
  await page.addInitScript(() => localStorage.setItem("boatai-language", "en"));
  await page.goto(`/en/race/${RACE_ID}?tab=aiPrediction`);
  await expect(tab(page, "Lane-1 Upset")).toHaveAttribute("aria-selected", "true", { timeout: 30000 });
  await expect(tab(page, "AI Prediction")).toHaveCount(0);
});

test("?outer=1 でタブ名は「AI予想」、見出しに「新しい」と「?」", async ({ page }) => {
  await serve(page);
  await open(page, "&outer=1");
  await expect(tab(page, "AI予想")).toHaveAttribute("aria-selected", "true", { timeout: 30000 });
  await expect(tab(page, "イン崩れ")).toHaveCount(0);

  const finish = page.getByTestId("oapc-finish").getByRole("heading", { name: /着順の見込み/ });
  await expect(finish.locator(".oapc-new")).toHaveText("新しい");
  const second = page.getByTestId("oapc-first-second").getByRole("heading", { name: /1着・2着の見込み/ });
  await expect(second.locator(".oapc-new")).toHaveCount(0);

  await finish.getByRole("button").click();
  await expect(page.getByRole("note")).toContainText("各艇が1着・2着以内・3着以内に入る");
  await page.keyboard.press("Escape");
  await second.getByRole("button").click();
  await expect(page.getByRole("note")).toContainText("横が1着、縦が2着");
});
