import { test, expect } from "./fixtures.js";

/**
 * 今節の調子の艇の札で選んだ艇の印は共通の .ind-selected-chip（M 規則3、オーナー 2026-12-08 の b）。
 * 札の外側に --text-primary の線（2px、2px 離す）を引き、ほかの札は薄くしない。艇の色に溶ける
 * ライトの2号艇（黒）・ダークの1号艇（白）でも、外側の線は地の上に出るので見える。録画にある福岡12R。
 */
const cases = [
  { theme: "light", boat: "2" },
  { theme: "dark", boat: "1" },
];

for (const { theme, boat } of cases) {
  test(`${theme}: 今節の調子で ${boat}号艇を選ぶと札の外側に本文色の線、ほかの札は薄くしない`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((t) => document.documentElement.setAttribute("data-theme", t), theme);
    await page.goto(`/race/2026-10-14-22-12?tab=beforeInfo&boat=${boat}`, { waitUntil: "domcontentloaded" });
    const card = page.getByTestId("meet-form-trend");
    await expect(card.locator("svg")).toBeVisible({ timeout: 60000 });
    const selected = card.locator("button[data-boat][aria-pressed=true]");
    await expect(selected).toHaveText(boat);

    const looks = await card.locator("button[data-boat]").evaluateAll((els) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--text-primary)";
      document.body.appendChild(probe);
      const text = getComputedStyle(probe).color;
      probe.remove();
      return els.map((el) => {
        const cs = getComputedStyle(el);
        return {
          pressed: el.getAttribute("aria-pressed") === "true",
          opacity: cs.opacity,
          outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} ${cs.outlineOffset}`,
          text,
        };
      });
    });
    for (const l of looks) {
      expect(l.opacity).toBe("1");
      if (l.pressed) expect(l.outline).toBe(`solid 2px ${l.text} 2px`);
      else expect(l.outline).not.toContain("solid 2px");
    }
  });
}

test("キーボードの焦点が選んだ札に乗っても外側の線は残り、焦点は内側の2色の輪で示す（隣の札の焦点は外側の線を使わない）", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/race/2026-10-14-22-12?tab=beforeInfo&boat=2", { waitUntil: "domcontentloaded" });
  const card = page.getByTestId("meet-form-trend");
  await expect(card.locator("svg")).toBeVisible({ timeout: 60000 });
  const look = (loc) =>
    loc.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { fv: el.matches(":focus-visible"), outline: cs.outlineStyle, outlineColor: cs.outlineColor, ring: cs.boxShadow };
    });
  const selected = card.locator("button[data-boat='2']");
  const other = card.locator("button[data-boat='3']");
  const before = await look(selected);
  // キーボードの操作の後の焦点（:focus-visible が付く）
  await selected.focus();
  await page.keyboard.press("Shift");
  const onSelected = await look(selected);
  expect(onSelected.fv).toBe(true);
  expect(onSelected.outline).toBe("solid");
  // 焦点が乗っても選んだ線の色は本文色のまま（全体の button:focus-visible の空色に負けない）
  expect(onSelected.outlineColor).toBe(before.outlineColor);
  expect(before.ring).toBe("none");
  // 金茶の 2px と、地の色の 4px の帯（艇の色と分ける）
  expect(onSelected.ring).toMatch(/0px 0px 0px 2px inset.*0px 0px 0px 4px inset/);
  await page.keyboard.press("Tab");
  await expect(other).toBeFocused();
  const onOther = await look(other);
  expect(onOther.fv).toBe(true);
  // 隣の札の焦点は外側に色の付いた線を出さない（ハイコントラスト表示のための透明の線だけ）
  expect(onOther.outlineColor).toBe("rgba(0, 0, 0, 0)");
  expect(onOther.ring).toBe(onSelected.ring);
  expect((await look(selected)).outline).toBe("solid");
});
