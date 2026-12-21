// 枠別情報の「この選手の枠なり進入率」に、全選手の枠ごとの率をこの選手の枠の出方で重みを付けた比べる相手を足す
// （get_waku_nari_baseline、マイグレーション 233。docs/design/waku-national-window/db-draft.md §8-3）。
// RPC は 233 の適用前は本番に無いので、返り値は 233 の形で差し替える。重みと判定の計算は verify-waku-nari-baseline.js が見る
import { test, expect } from "./fixtures.js";

test.describe.configure({ timeout: 180_000 });

// どの枠でも 50%: 選手の重みによらず比べる相手は 50％ になり、枠なりの多い選手は「全選手より多い」になる
const BY_BOAT = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((b) => [String(b), { entries: 1000, same: 500, rate: 50 }]),
);

async function openWakuTab(page, { failed }) {
  await page.route("**/rest/v1/rpc/get_waku_nari_baseline*", (route) =>
    route.fulfill(
      failed
        ? { status: 500, json: { message: "test failure" } }
        : {
            json: {
              from: "2025-12-02",
              to: "2026-08-10",
              venueCode: null,
              byBoat: BY_BOAT,
              all: { entries: 6000, same: 3000, rate: 50 },
            },
          },
    ),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  // race-detail-course-1（smoke）と同じ入り方（録画あり）
  await page.goto("/races/2026-08-11");
  await page.locator(".venue-grid-card--open").first().click();
  await page.locator(".race-card .predict-btn").first().click();
  await page.locator(".race-tabs-btn", { hasText: "枠別情報" }).click();
  await expect(page.locator(".rwit-waku-nari")).toBeVisible({ timeout: 30000 });
}

test("枠なり進入率の後ろに、全選手が同じ枠から出たときの率と、偶然の幅を超えた向きが出る", async ({ page }) => {
  await openWakuTab(page, { failed: false });
  const line = page.locator(".rwit-waku-nari");
  await expect(line).toContainText(/この選手の枠なり進入率は\d+％（直近\d+走）。全選手で枠の出方をそろえると50％/);
  // 選手の枠なり率は 50% を大きく超える（全選手の実測は約91%）ので「この選手のほうが多い」
  await expect(line.locator("strong")).toHaveText("（この選手のほうが多い）");
  await line.locator(".term-hint__button").click();
  const popover = page.locator(".term-hint__popover");
  await expect(popover.locator(".term-hint__period")).toContainText("2025/12/2〜2026/8/10");
  await expect(popover).toContainText("この選手が各枠から出た走数で重み付けした値");
});

test("全選手の枠なり進入率の取得に失敗したら、失敗を出す", async ({ page }) => {
  await openWakuTab(page, { failed: true });
  await expect(page.locator(".rwit-waku-nari")).toContainText("全選手の枠なり進入率を取得できませんでした");
});
