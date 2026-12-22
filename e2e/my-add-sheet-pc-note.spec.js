// ＋パネルの板で並べ替えたあとの「PC のボードは並べ直す」案内は、格子のある幅（1200px 以上）でだけ出す（スマホでは PC の話になる）
import { test, expect } from "./fixtures.js";

const CARDS = ["my.upcomingDeadline", "my.todayInCaution"];
const row = (page, card) => page.getByTestId("my-add-board").locator(`[data-key="${card}"]`);

for (const [width, shown] of [[375, false], [768, false], [1440, true]]) {
  test(`${width}px: 並べ替えたあとの PC 向けの案内は ${shown ? "出る" : "出ない"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem("boatai:cookie-consent", "rejected"));
    await page.goto("/my", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "＋ パネル", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20000 });
    const a = await row(page, CARDS[0]).getByRole("button", { name: "並びを動かす" }).boundingBox();
    const b = await row(page, CARDS[1]).boundingBox();
    await page.mouse.move(a.x + 22, a.y + 22);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + b.height - 6, { steps: 6 });
    await page.mouse.up();
    const note = page.getByText("ドラッグで動かした場所は消える");
    if (shown) await expect(note).toBeVisible();
    else await expect(note).toBeHidden();
    await expect(page.getByRole("button", { name: "決定" })).toBeVisible(); // 下書きは出ている（案内だけが無い）
  });
}
