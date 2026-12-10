// /my のレースボードの上の札（R1b の1、docs/design/my-dashboard/race-board.md §2）。録画の日（2026-12-05、時計 18:15 JST）の住之江で、
// 場・R・締切・状態・注意度と断り・「＋気になる」（今日だけ）・「レース詳細へ」・前後の R（端は押せない）・その日に無いレースの文を見る
import { test, expect } from "./fixtures.js";

const head = (page) => page.getByTestId("my-race-head");

async function open(page, raceId) {
  await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
  await page.goto(`/my?race=${raceId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("tab", { name: "レース" })).toHaveAttribute("aria-selected", "true", { timeout: 20000 });
}

test("終わった 1R は 1着と注意度・断りを出し、前の R は押せない。次の R で 2R を開く", async ({ page }) => {
  await open(page, "2026-12-05-12-01");
  await expect(head(page)).toContainText("住之江 1R", { timeout: 20000 });
  await expect(head(page)).toContainText("締切 15:27");
  await expect(head(page).locator(".my-race-head__tag")).toHaveText("1着 1号艇");
  await expect(head(page).locator(".in-caution-badge")).toContainText("崩れやすい");
  await expect(head(page).locator(".my-race-head__disc")).toHaveText("イン崩れ注意度は過去の実績の割合で、結果を保証するものではありません。");
  await expect(head(page).getByRole("link", { name: /前のレース/ })).toHaveCount(0);
  await expect(head(page).getByRole("button", { name: "＋気になる" })).toBeVisible();
  await expect(head(page).getByRole("link", { name: "レース詳細へ" })).toHaveAttribute("href", "/race/2026-12-05-12-01");
  await head(page).getByRole("link", { name: "次のレース（2R）" }).click();
  await expect(page).toHaveURL(/\/my\?race=2026-12-05-12-02$/);
  await expect(head(page)).toContainText("住之江 2R");
  await expect(page.getByTestId("my-race-board")).toHaveAttribute("data-race-id", "2026-12-05-12-02");
});

test("締切前の最終 R は展示前。注意度が無ければ札も断りも出さず、次の R は押せない", async ({ page }) => {
  await open(page, "2026-12-05-12-12");
  await expect(head(page)).toContainText("住之江 12R", { timeout: 20000 });
  await expect(head(page).locator(".my-race-head__tag")).toHaveText("展示前");
  await expect(head(page).locator(".in-caution-badge")).toHaveCount(0);
  await expect(head(page).locator(".my-race-head__disc")).toHaveCount(0);
  await expect(head(page).getByRole("link", { name: /次のレース/ })).toHaveCount(0);
  await expect(head(page).getByRole("link", { name: "前のレース（11R）" })).toHaveAttribute("href", "/my?race=2026-12-05-12-11");
});

test("その日に開催の無い場のレースは、札の代わりに確かめる文を出す", async ({ page }) => {
  await open(page, "2026-12-05-01-01");
  await expect(page.getByTestId("my-race-none")).toHaveText("このレースの情報が見つかりません。日付・会場・R を確かめてください。", { timeout: 20000 });
  await expect(head(page)).toHaveCount(0);
});
