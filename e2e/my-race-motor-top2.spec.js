// /my のレースボードの「モーター2連率の推移（公式の累積）」（R4、docs/design/my-dashboard/race-board.md §3）。
// 世代と走は偽の応答（motorGenerationMock.js）で決める（録画にこのレースの6基の走は無い）。
// 図が出る・2連率の札と「?」・6基の艇の一覧・取得の失敗は InlineFetchError・世代の初めから日が浅い時は空の文（「今の値へ」は出さない）
import { test, expect } from "./fixtures.js";
import { mockGeneration, raceId } from "./motorGenerationMock.js";

async function open(page, options, motorOf = (b) => 10 + b) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await mockGeneration(page, options);
  // 6艇の号機（出走表）。号機は艇番 +10
  await page.route((url) => url.pathname.endsWith("/race_entries") && url.search.includes("race_id=eq."), (route) =>
    route.fulfill({ json: [1, 2, 3, 4, 5, 6].map((b) => ({ boat_number: b, player_name: `選手 ${b}`, motor_number: motorOf(b) })) }));
  await page.route((url) => url.pathname.endsWith("/exhibition_data") && url.search.includes("race_id=eq."), (route) => route.fulfill({ json: [] }));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
  return page.getByTestId("my-race-motor-top2");
}

test("2連率の推移の図が出て、札・「?」・6基の艇の一覧が付く。「今の値へ」は無い", async ({ page }) => {
  const part = await open(page);
  await expect(part.locator(".mtc-chart")).toBeVisible({ timeout: 30000 });
  await expect(part.locator(".mtc-tag")).toHaveText(/公式/);
  await expect(part.locator(".trc-head button")).toBeVisible();
  await expect(part.locator(".mtc-boat")).toHaveCount(6);
  await expect(part.locator(".inline-fetch-error")).toHaveCount(0);
});

test("世代の初めから日が浅く20走に届かない時は、空の文を出し、今の値への案内は出さない", async ({ page }) => {
  const part = await open(page, { start: "2026-09-28" });
  await expect(part.locator(".mtc-empty")).toBeVisible({ timeout: 30000 });
  await expect(part.locator(".mtc-to-now")).toBeHidden();
  await expect(part.locator(".mtc-chart")).toHaveCount(0);
});

test("走の取得に失敗したら、データ取得エラーを出す", async ({ page }) => {
  const part = await open(page, { fail: true });
  await expect(part.locator(".inline-fetch-error")).toBeVisible({ timeout: 30000 });
});

test("号機のそろわない艇は、図に入れず、欠けた艇番を書く", async ({ page }) => {
  const part = await open(page, undefined, (b) => (b === 3 ? null : 10 + b));
  await expect(part.locator(".mtc-chart")).toBeVisible({ timeout: 30000 });
  await expect(part.getByTestId("my-race-motor-missing")).toHaveText("3号艇は号機が分からないので、図に入っていない");
  await expect(part.locator(".mtc-boat")).toHaveCount(5);
});
