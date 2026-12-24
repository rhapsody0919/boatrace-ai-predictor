// 龍神ソナーで2行に折れる見出しが、直後の説明の行に重なっていた（.af-h3 + .af-sub の負の余白が gap の無い入れ物でも
// 効く。風の見出しほか、まとめA の visual-designer とファン評価 2026-12-01）。3タブの見出しと直後の行が重ならないことを守る
import { test, expect } from "./fixtures.js";
import { routeAnalogyV16 } from "./analogy-v16-fixture.js";

const DATE = "2026-09-22";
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
      raceId: `${DATE}-09-01`,
      venueCode: 9,
      venue: "津",
      raceNumber: 1,
      startTime: "23:50",
      raceGrade: "G1",
      raceStage: "準優勝戦",
      cancellationStatus: null,
      entries,
      predictions: null,
      exhibitionData: [],
      result: null,
    },
  ],
};

async function open(page, width) {
  // 開発サーバーの初回の読み込みは手元の負荷で60秒を超えることがある
  test.slow();
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("boatai-language", "ja");
    localStorage.setItem("boatai:cookie-consent", "accepted");
    localStorage.setItem("boatai-user:analogy-finder-preview", "1");
  });
  await page.route("**/api/predictions/**", (route) => route.fulfill({ json: edgeData }));
  await page.route("**/rest/v1/**", (route) => route.fulfill({ status: 200, json: [] }));
  await routeAnalogyV16(page, { preview: true });
  await page.route("**/api/analogy/contribution*", (route) =>
    route.fulfill({ json: { available: false, stageMissing: true } }),
  );
  await page.goto(`/race/${DATE}-09-01`);
  await expect(page.getByText("テスト選手1").first()).toBeVisible({ timeout: 20000 });
  await page.locator(".race-tabs-btn", { hasText: "龍神ソナー" }).click();
  return page.getByRole("region", { name: /龍神ソナー/ });
}

// 見出しと、その直後の説明・注記の行（負の余白で詰める組）が縦に重ならない
async function overlaps(section) {
  return section.evaluate((root) => {
    const out = [];
    for (const h of root.querySelectorAll(".af-h3, .af-h4")) {
      const next = h.nextElementSibling;
      if (!next || !next.matches(".af-sub, .af-foot")) continue;
      const a = h.getBoundingClientRect();
      const b = next.getBoundingClientRect();
      if (a.height === 0 || b.height === 0) continue;
      if (a.bottom > b.top + 0.5) out.push(`${h.textContent.trim().slice(0, 30)} → ${Math.round(a.bottom - b.top)}px`);
    }
    return out;
  });
}

for (const width of [375, 768, 1440]) {
  test(`${width}px: 龍神ソナーの見出しが直後の説明に重ならない（3タブ）`, async ({ page }) => {
    const section = await open(page, width);
    await expect(section.locator(".af-cards").first()).toBeVisible();
    // 折り畳みを開いて中の見出しも測る。「AIの見立て」は読み込み中だけ折り畳みで、応答（ここでは準備中の1文）の後に消える。
    // 消える前に数えると、数えた数より少なくなって存在しない番号を待ち続ける
    await expect(section.locator("details.af-ai")).toHaveCount(0);
    for (const d of await section.locator("details.af-details").all()) {
      if (!(await d.evaluate((el) => el.open))) await d.locator("> summary").click();
    }
    expect(await overlaps(section)).toEqual([]);
    for (const tab of ["類似レース", "展開シナリオ"]) {
      await section.getByRole("tab", { name: tab }).click();
      await page.waitForTimeout(300);
      expect(await overlaps(section), tab).toEqual([]);
    }
  });
}
