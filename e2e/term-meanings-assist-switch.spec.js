// 思考アシストの切り替え（出走表とタブ｜思考アシスト）の注記の末尾に、意味の段だけの「?」を足す
// （「?」の無かった7語、オーナー 2026-12-03。置き場は term-seven-placements の案）
import { test, expect } from "./fixtures.js";

// 上部の切り替えが出る録画のレース（assist-entry.spec.js）
const ASSIST_RACE = "/race/2026-10-09-20-09";

async function expectMeaningOnly(page, button, heading, text) {
  await button.click();
  const stages = page.locator(".term-hint__popover > .term-hint__stage");
  // 説明（termHints）の無い「?」は意味の段だけで、区切り線も出さない
  await expect(stages, heading).toHaveCount(1);
  await expect(stages.first().locator(".term-hint__heading"), heading).toHaveText(heading);
  await expect(stages.first(), heading).toContainText(text);
  await button.click();
  await expect(page.locator(".term-hint__popover")).toHaveCount(0);
}

for (const width of [360, 375, 1440]) {
  test(`思考アシストの切り替えの注記の「?」は意味の段を出し、注記と同じ行に並ぶ ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(ASSIST_RACE);
    const row = page.locator(".assist-view-switch__note-row");
    await expect(row).toBeVisible({ timeout: 30000 });
    const button = row.locator(".term-hint__button");
    // 「?」が注記の最後の行の右に並ぶ（次の行へ1つだけ落ちない）
    const [note, hint] = await Promise.all([
      row.locator(".assist-view-switch__note").boundingBox(),
      button.boundingBox(),
    ]);
    expect(hint.x).toBeGreaterThanOrEqual(note.x + note.width - 1);
    expect(hint.y).toBeLessThan(note.y + note.height);
    // 注記が2行に折れても「?」は最後の行の横（2行の真ん中に浮かない）
    expect(hint.y + hint.height).toBeGreaterThan(note.y + note.height - 20);
    // 上の切り替えボタンから離す（「?」の押せる範囲は上下に5px広い。押し間違いで思考アシストへ移らないように）
    const seg = await page.locator(".assist-view-switch__seg").boundingBox();
    expect(hint.y - (seg.y + seg.height)).toBeGreaterThanOrEqual(8);
    await expectMeaningOnly(page, button, "思考アシストとは", "軸・展開・機力・相手の順に");
  });
}
