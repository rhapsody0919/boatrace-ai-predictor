// 結果タブの PC の割り付け（pc-zero、オーナー承認 2026-12-05・12-07）: 1200px 以上は左の列に 着順→隊形、右の列に 払戻→水面傾向 を独立に積む
// 並べ方は src/components/race/RaceResultLayout.jsx の ResultBody、列の幅は RaceTabs.css の .race-split--fit
import { viewportSkipReason } from "../viewport-skip.js";
import { test, expect } from "../fixtures.js";

const RACE = "/race/2026-10-09-20-09?tab=result";
const NEAR_PX = 2;

test.describe("レイアウト: 結果タブの PC の列", () => {
  test("1200px 以上は 着順の下に隊形、払戻の下に水面傾向、右の列は 320px 以上", async ({ page }) => {
    test.skip(
      page.viewportSize().width < 1200,
      viewportSkipReason("1200px 以上だけの並び（1199px 以下は今の縦の順）"),
    );
    await page.goto(RACE, { waitUntil: "domcontentloaded" });
    const panel = page.locator(".race-tabs-panel");
    for (const sel of [".rr-head", ".rr-formation", ".rr-section-title", ".vds-card"]) {
      await expect(panel.locator(sel).first(), sel).toBeVisible({ timeout: 30000 });
    }
    // 読み込みで高さが変わるので、中身がそろってから測る
    await page.waitForTimeout(1500);
    const m = await panel.evaluate((root) => {
      const box = (el) => el.getBoundingClientRect();
      // 列の直の子のうち、sel を含む子より前の子の下端の最大
      const above = (col, sel) => {
        const kids = [...col.children];
        const i = kids.findIndex((k) => k.matches(sel) || k.querySelector(sel));
        return {
          found: i,
          top: i >= 0 ? box(kids[i]).top : NaN,
          bottom: Math.max(...kids.slice(0, Math.max(i, 0)).map((k) => box(k).bottom)),
        };
      };
      const main = root.querySelector(".race-split--fit > .race-split__main");
      const side = root.querySelector(".race-split--fit > .race-split__side");
      if (!main || !side) return null;
      return {
        rankLeft: box(root.querySelector(".rr-head")).left,
        formationLeft: box(root.querySelector(".rr-formation")).left,
        payoutLeft: box(root.querySelector(".rr-section-title")).left,
        waterLeft: box(root.querySelector(".vds-card")).left,
        formation: above(main, ".rr-formation"),
        water: above(side, ".vds-card"),
        sideWidth: box(side).width,
        sideLeft: box(side).left,
        mainRight: box(main).right,
      };
    });
    expect(m, "主｜対の囲み（.race-split--fit）がある").not.toBeNull();
    expect(Math.abs(m.formationLeft - m.rankLeft), "隊形の左端≒着順の左端").toBeLessThanOrEqual(NEAR_PX);
    expect(Math.abs(m.waterLeft - m.payoutLeft), "水面傾向の左端≒払戻の左端").toBeLessThanOrEqual(NEAR_PX);
    expect(m.formation.found, "隊形は左の列で着順の後").toBeGreaterThan(0);
    expect(m.formation.top, "隊形の上端≥着順の下端").toBeGreaterThanOrEqual(m.formation.bottom - 0.5);
    expect(m.water.found, "水面傾向は右の列で払戻の後").toBeGreaterThan(0);
    expect(m.water.top, "水面傾向の上端≥払戻の下端").toBeGreaterThanOrEqual(m.water.bottom - 0.5);
    expect(m.sideWidth, "右の列の幅").toBeGreaterThanOrEqual(320);
    expect(m.sideLeft, "右の列は左の列の右").toBeGreaterThan(m.mainRight);
  });
});
