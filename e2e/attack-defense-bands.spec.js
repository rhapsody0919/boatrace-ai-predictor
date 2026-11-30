// 超展開データは6艇の帯で出し、帯の区間の和は1着数・負け数と同じ（畳んだ表と1以内）。スマホでも横スクロールしない（G4 T-28 案B）
import { test, expect } from "./fixtures.js";
import { gotoAnalysisTabOnFixedDate } from "./smoke/helpers.js";

// 表の tbody の行: 選手・1着/出走・逃げ・差し・まくり・まくり差し・その他
const TABLE_ROW = { nige: 2, sashi: 3, makuri: 4, makurizashi: 5, other: 6 };

async function openBands(page) {
  await gotoAnalysisTabOnFixedDate(page, "attackdefense");
  const section = page.locator(".ad-section");
  await expect(section.locator(".adb-row")).toHaveCount(6, { timeout: 20000 });
  return section;
}

test.describe("超展開データの帯（G4 T-28）", () => {
  test("6艇の帯の区間の和が1着数・負け数と同じで、畳んだ表のセルと1以内", async ({
    page,
  }) => {
    const section = await openBands(page);
    const read = await section.evaluate((root, ROW) => {
      const rows = [...root.querySelectorAll(".ad-table-desktop tbody tr")];
      const td = (r, i) => rows[r].querySelectorAll("td")[i + 1].textContent;
      const segOf = (s) => ({
        key: [...s.classList].find((c) => c !== "adb-seg").slice(4),
        count: Number(s.dataset.count),
      });
      return [...root.querySelectorAll(".adb-row")].map((row, i) => {
        const all = [...row.querySelectorAll(".adb-seg")].map(segOf);
        // 1号艇は区切り（.adb-gap）の右が負けの区間。2〜6号艇は全部が1着の区間
        const gap = row.querySelector(".adb-gap");
        const tail = gap
          ? [...row.querySelectorAll(".adb-gap ~ .adb-seg")].map(segOf)
          : all;
        const cells = Object.fromEntries(
          Object.entries(ROW).map(([k, r]) => [k, td(r, i).replace("※", "")]),
        );
        return { kind: row.dataset.kind, winsCell: td(1, i), all, tail, cells };
      });
    }, TABLE_ROW);
    expect(read.map((r) => r.kind)).not.toContain("none");
    const banded = read.filter(
      (r) => r.kind === "attack" || r.kind === "defense",
    );
    expect(banded.length, "固定のレースは内訳を出す艇がある").toBeGreaterThan(
      0,
    );
    for (const [i, r] of read.entries()) {
      if (r.kind !== "attack" && r.kind !== "defense") continue;
      const total = Number(r.winsCell.split("/")[1]);
      const sum = r.all.reduce((a, s) => a + s.count, 0);
      expect(sum, `${i + 1}号艇: 区間の和は出走以下`).toBeLessThanOrEqual(
        total,
      );
      // 区間の和は1着数（1号艇は区切りの右が負け数）とぴったり同じ（最大剰余法）
      const wins = Number(r.winsCell.split("/")[0]);
      const tailSum = r.tail.reduce((a, s) => a + s.count, 0);
      expect(tailSum, `${i + 1}号艇: 区間の和`).toBe(
        r.kind === "defense" ? total - wins : wins,
      );
      // 表のセルは区間ごとに丸めるので、帯とは1以内でずれうる
      for (const s of r.tail.filter((x) => x.key !== "unsplit")) {
        const cell = Number(r.cells[s.key].split("/")[0]);
        expect(
          Math.abs(cell - s.count),
          `${i + 1}号艇の ${s.key}`,
        ).toBeLessThanOrEqual(1);
      }
      if (r.kind === "defense") {
        const nige = r.all.find((s) => s.key === "nige")?.count ?? 0;
        expect(r.cells.nige, "1号艇の逃げ").toBe(`${nige}/${total}`);
      }
    }
  });

  test("回数の表は畳んであり、「数字の表で見る」で開く", async ({ page }) => {
    const section = await openBands(page);
    await expect(section.locator(".ad-table-desktop .ad-table")).toBeHidden();
    await section
      .locator("details > summary", { hasText: "数字の表で見る" })
      .click();
    await expect(section.locator(".ad-table-desktop .ad-table")).toBeVisible();
  });

  test("375px で帯は横にはみ出さない", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const section = await openBands(page);
    const over = await section
      .locator(".adb-bands")
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    const box = await section.locator(".adb-track").first().boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  });
});
