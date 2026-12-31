import { test, expect } from "./fixtures.js";

/**
 * 予想（/api/predictions）と会場の勝率（venues）を並べて読む。片方が失敗した時の表示と、要求の数は変えない
 */
const DATE = "2026-09-22";
const entries = [1, 2, 3, 4, 5, 6].map((i) => ({ number: i, name: `テスト選手${i}`, grade: "B1", age: 30, winRate: 5, localWinRate: 5, motorNumber: i, motor2Rate: 35, boatNumber: i, boat2Rate: 35 }));
const edge = { races: [{ raceId: `${DATE}-09-01`, venueCode: 9, venue: "津", raceNumber: 1, startTime: "23:50", entries, predictions: {}, exhibitionData: [], result: null }] };

async function open(page, { predictions = (r) => r.fulfill({ json: edge }), venues = (r) => r.fulfill({ json: [] }) } = {}) {
  const calls = [];
  // 予想の本文は、会場の読みが始まるまで渡さない（5秒で諦める）。始まった順を残す
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    window.__order = [];
    const original = window.fetch.bind(window);
    let venueAsked;
    const asked = new Promise((resolve) => (venueAsked = resolve));
    window.fetch = async (input, init) => {
      const url = String(input?.url ?? input);
      if (url.includes("/rest/v1/venues")) {
        window.__order.push("venues");
        venueAsked();
      }
      const response = await original(input, init);
      if (response.ok && url.includes("/api/predictions/")) {
        const json = response.json.bind(response);
        response.json = async () => {
          await Promise.race([asked, new Promise((resolve) => setTimeout(resolve, 5000))]);
          window.__order.push("body");
          return json();
        };
      }
      return response;
    };
  });
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/venues*", (route) => {
    calls.push("venues");
    return venues(route);
  });
  await page.route("**/api/predictions/**", predictions);
  await page.goto(`/race/${DATE}-09-01`);
  return calls;
}

test("会場の読みは、予想の本文を受け取る前に始まる", async ({ page }) => {
  await open(page);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  expect((await page.evaluate(() => window.__order))[0]).toBe("venues");
});

test("会場の読みだけが失敗しても、出走表は出て、取得の失敗にしない", async ({ page }) => {
  await open(page, { venues: (route) => route.fulfill({ status: 500, json: { message: "x" } }) });
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".data-fetch-error")).toHaveCount(0);
});

test("予想が上流の失敗の時は、会場の読みを足さない", async ({ page }) => {
  const calls = await open(page, {
    predictions: (route) => route.fulfill({ status: 500, headers: { "x-sb-relay-upstream": "500" }, json: { success: false } }),
  });
  await expect(page.locator(".data-fetch-error").first()).toBeVisible({ timeout: 15000 });
  expect(calls).toEqual([]);
});
