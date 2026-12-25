// 直前情報の展示の表で、行の名の下の札は出さず（説明は「?」へ）、印の付く行の各値の下に一番速い艇との差を出す
// （前は表の下の6艇の位置の数直線。オーナー 2026-12-16「全部推奨どおり」の案A で差の数字に替えた）。
// 試験の名前は前のまま（guard-weakening が名前の消えた試験を弱めたと数えるため）
import { test, expect } from "./fixtures.js";

// オリジナル展示（一周・まわり足・直線）がそろう録画のレース（race-before-info-tiers.spec.js と同じ）
const RACE = "/race/2026-09-29-16-12";

const labelCell = (table, label) =>
  table
    .locator("tbody tr")
    .locator(".drt-label-cell")
    .filter({ hasText: new RegExp(`^${label}`) })
    .first();

for (const width of [375, 1440]) {
  test(`色を付けない行に札、展示タイムの6艇の位置を左ほど速い順に出す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(RACE);
    await page.locator('.race-tabs-btn[data-tab-id="beforeInfo"]').click();
    const table = page.locator(".drt-table").first();
    await expect(table.locator("tbody tr")).toHaveCount(20, { timeout: 30000 });

    // 札（事実のみ・1位だけ）は外し、説明は各行の「?」の中へ（plan.md §14、オーナー 2026-11-30 承認）
    for (const label of ["展示進入", "当日体重", "チルト", "調整重量", "部品交換", "展示ST", "直線", "展示タイム", "一周", "まわり足"]) {
      await expect(labelCell(table, label).locator(".drt-row-note"), label).toHaveCount(0);
    }
    // 金枠の効き目: 展示ST・直線は確かめたが金の基準に届かなかった（12/9 の検証）、展示T・一周・まわり足は確かめた、と「?」が言う
    for (const [label, text] of [["展示ST", "金の枠を付ける基準には届きませんでした"], ["直線", "金の枠を付ける基準には届きませんでした"]]) {
      await labelCell(table, label).locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover"), label).toContainText(text);
      await labelCell(table, label).locator(".term-hint__button").click();
    }
    for (const label of ["展示タイム", "一周", "まわり足"]) {
      await labelCell(table, label).locator(".term-hint__button").click();
      await expect(page.locator(".term-hint__popover"), label).toContainText("当社の過去データで確かめています");
      await labelCell(table, label).locator(".term-hint__button").click();
    }

    // 差: 印の付く行（展示T・一周・まわり足）は各値の下に一番速い艇との差を出し、一番速い値（同タイムは全部）は「最速」（金の枠のセルは枠が印なので字なし）。
    // 表の下の6艇の位置の図は外した（オーナー 2026-12-16「全部推奨どおり」の案A。差は引き算せずに読む）
    await expect(page.getByTestId("rbi-position-dots")).toHaveCount(0);
    const rowOf = (label) =>
      table.locator("tbody tr").filter({ has: page.locator(".drt-label-cell", { hasText: label }) }).first();
    for (const label of ["展示T", "一周", "まわり足"]) {
      const cells = await rowOf(label).locator("td.drt-cell").evaluateAll((els) =>
        els.map((el) => ({
          value: Number.parseFloat((el.querySelector(".drt-value")?.textContent ?? "").replace(/[()]/g, "")),
          gap: el.querySelector(".rbi-gap")?.textContent ?? null,
          gold: el.classList.contains("drt-best"),
          color: el.querySelector(".rbi-gap") ? getComputedStyle(el.querySelector(".rbi-gap")).color : null,
        })),
      );
      const shown = cells.filter((c) => Number.isFinite(c.value));
      const colored = shown.filter((c) => c.color !== null);
      expect(shown.length, label).toBeGreaterThanOrEqual(5);
      const min = Math.min(...shown.map((c) => c.value));
      for (const c of shown) {
        const gap = (Math.round(c.value * 100) - Math.round(min * 100)) / 100;
        // 金の枠のセルは枠が最速の印なので差の字を出さない。金の無い最速は「最速」
        const want = gap === 0 ? (c.gold ? null : "最速") : `+${gap.toFixed(2)}`;
        expect(c.gap, `${label} ${c.value}`).toBe(want);
      }
      cells.filter((c) => !Number.isFinite(c.value)).forEach((c) => expect(c.gap, `${label} の値の無い艇`).toBeNull());
      // 金の無い艇（最速でない艇）には全部差が出る
      expect(colored.length, `${label} の差の数`).toBeGreaterThanOrEqual(shown.filter((c) => !c.gold).length);
      // 金の枠は一番速い値の艇にだけ付く（「最速」の字を省いた艇は必ず最速）
      expect(shown.filter((c) => c.gold).every((c) => c.value === min), `${label} の金の枠`).toBe(true);
      // 差は値の下の段に置く（値の横に並べて値の字と混ぜない）
      const place = await rowOf(label).locator("td.drt-cell").filter({ has: page.locator(".rbi-gap") }).first().evaluate((el) => ({
        valueBottom: el.querySelector(".drt-value").getBoundingClientRect().bottom,
        gapTop: el.querySelector(".rbi-gap").getBoundingClientRect().top,
        nums: getComputedStyle(el.querySelector(".rbi-gap")).fontVariantNumeric,
      }));
      expect(place.gapTop, `${label} の差の段`).toBeGreaterThanOrEqual(place.valueBottom - 1);
      // 差の桁をそろえる（+0.10 と +0.83 の小数点が縦にそろう）
      expect(place.nums, `${label} の差の数字の幅`).toContain("tabular-nums");
      // 差は値より大きい字にしない（強弱が逆にならない）。スマホは値も 12px なので同じ大きさで、灰の色と細い字で分ける
      const sizes = await rowOf(label).locator("td.drt-cell").first().evaluate((el) => ({
        value: parseFloat(getComputedStyle(el.querySelector(".drt-value")).fontSize),
        gap: el.querySelector(".rbi-gap") ? parseFloat(getComputedStyle(el.querySelector(".rbi-gap")).fontSize) : 0,
      }));
      expect(sizes.gap, `${label} の差の字の大きさ`).toBeLessThanOrEqual(sizes.value);
      // 差の字は良し悪しの色（緑・赤）に塗り分けない
      expect(new Set(colored.map((c) => c.color)).size, `${label} の差の色`).toBe(1);
    }
    // 印の無い行（展示ST・直線）には差を出さない
    for (const label of ["展示ST", "直線"]) {
      await expect(rowOf(label).locator(".rbi-gap"), label).toHaveCount(0);
    }
    // 上位2・下位2の印の凡例（「1位だけ」の行の説明を含む）は印とともに外した（plan.md §14、オーナー 2026-11-28 案A）。
    // 札の説明は札を「?」へ移す次の PR（#3590 の部品）で「?」の中に書く
    await expect(page.getByTestId("rbi-tier-legend")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
