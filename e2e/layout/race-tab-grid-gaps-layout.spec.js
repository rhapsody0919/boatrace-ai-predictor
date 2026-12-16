// レース詳細の枠別情報タブ（?tab=waku）とモータ情報タブ（?tab=motor）に、使われていないグリッドの幅が無い
// （2026-12-16 の実測: .wrrs-axis の空トラック 114px・.wrrs-row の使い残し 54px・.motor-condition-container の使い残し 48px）。
// 見る関数は all-pages-layout.spec.js と同じ inspectGrids。日付は同じ録画の実データ（all-pages-layout の /race/2026-09-21-02-05）
import { test, expect } from "../fixtures.js";
import { inspectGrids, expectNoWastedGrids } from "./helpers.js";

test.describe.configure({ timeout: 120_000 });

const TABS = [
  ["waku", ".wrrs-row"],
  ["motor", ".motor-condition-container"],
];

for (const [tab, ready] of TABS) {
  test(`/race?tab=${tab} のグリッドに使われていない幅が無い`, async ({ page }) => {
    await page.goto(`/race/2026-09-21-02-05?tab=${tab}`, { waitUntil: "domcontentloaded" });
    await page.locator(ready).first().waitFor({ state: "visible", timeout: 30000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    // 枠別の6艇の行は、近走を読み込む間は右の「いつから」の列が空（読み込み中の表示）。読み終えてから測る（#5038 の CI で読み込み中を測って空トラックと数えた）
    if (tab === "waku") await expect(page.locator(".wrrs-loading")).toHaveCount(0, { timeout: 30000 });
    expectNoWastedGrids(await inspectGrids(page));
  });
}
