import { test, expect } from "./fixtures.js";

/**
 * /api/predictions が Supabase の 5xx の印（x-sb-relay-upstream）を付けて失敗したら、同じ RPC を直に呼ばず、
 * 取得の失敗の表示を出す（ADR-0116 決定4）。印の無い失敗・届かないときは、今までどおり直の RPC に落ちる。
 */

const DATE = "2026-09-22";

async function open(page, predictions) {
  const rpcCalls = [];
  await page.addInitScript(() => localStorage.setItem("boatai-language", "ja"));
  await page.route("**/api/predictions/**", predictions);
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await page.route("**/rest/v1/rpc/get_predictions_by_date*", (route) => {
    rpcCalls.push(new URL(route.request().url()).pathname.split("/").pop());
    return route.fulfill({ status: 200, json: { races: [] } });
  });
  await page.goto(`/race/${DATE}-09-01`);
  return rpcCalls;
}

test("上流の 5xx の印があれば、直の RPC を呼ばず失敗を出す", async ({ page }) => {
  const rpcCalls = await open(page, (route) =>
    route.fulfill({ status: 500, headers: { "x-sb-relay-upstream": "500" }, json: { success: false } }),
  );
  await expect(page.locator(".data-fetch-error").first()).toBeVisible({ timeout: 15000 });
  expect(rpcCalls).toEqual([]);
});

for (const [label, predictions] of [
  ["印の無い 500", (route) => route.fulfill({ status: 500, json: { success: false } })],
  ["届かない", (route) => route.abort()],
]) {
  test(`${label}は、直の RPC を1回ずつ呼ぶ`, async ({ page }) => {
    const rpcCalls = await open(page, predictions);
    await expect.poll(() => rpcCalls.length, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
    expect([...rpcCalls].sort()).toEqual(["get_predictions_by_date", "get_predictions_by_date_light"]);
  });
}
