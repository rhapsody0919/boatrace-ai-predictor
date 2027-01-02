// 先の日の日付の一覧（/races/:date）は「結果・配当」と言わず出走表と言い、戻るリンクとパンくずを過去のレース結果（/races）に結ばない
import { test, expect } from "./fixtures.js";

// 戸田8R の録画（2026-09-18）を、前の日の夜に開く（race-deadline-not-today.spec.js と同じ置き方）
test("先の日の日付の一覧は出走表の title で、戻るリンクはホームへ", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-17T21:00:00+09:00"));
  await page.goto("/races/2026-09-18", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".page-header h1")).toContainText("2026年9月18日", { timeout: 30000 });
  await expect(page).toHaveTitle("2026年9月18日(金)のボートレース出走表｜全場のレース一覧・AIデータ分析 - 龍神レーダー");
  const back = page.locator(".page-header .back-link");
  await expect(back).toHaveText("← ホームに戻る");
  await expect(back).toHaveAttribute("href", "/");
  await expect(page.getByRole("navigation", { name: /パンくず|breadcrumb/i })).not.toContainText("過去のレース結果");
});

test("過去日の日付の一覧は今までどおり（戻るリンクは日付一覧へ）", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-19T21:00:00+09:00"));
  await page.goto("/races/2026-09-18", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".page-header h1")).toContainText("2026年9月18日", { timeout: 30000 });
  await expect(page).toHaveTitle(/競艇結果・配当/);
  await expect(page.locator(".page-header .back-link")).toHaveAttribute("href", "/races");
});

test("先の日でデータが無いときも、ボタンは過去のレース結果でなくホームへ", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-17T21:00:00+09:00"));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  // 予想の直の RPC の0件は本番では {races: []}（上の [] より後に登録して優先する）
  await page.route("**/rest/v1/rpc/get_predictions_by_date*", (route) => route.fulfill({ status: 200, json: { races: [] } }));
  await page.route("**/api/**", (route) => route.fulfill({ status: 200, json: { races: [] } }));
  await page.goto("/races/2026-09-25", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("データが見つかりません")).toBeVisible({ timeout: 30000 });
  const btn = page.locator(".error-container .btn-primary");
  await expect(btn).toHaveText("ホームに戻る");
  await expect(btn).toHaveAttribute("href", "/");
});
