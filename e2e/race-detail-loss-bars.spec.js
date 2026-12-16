// 枠別情報タブ「まくられ・差され」の本人と全国を、同じ 0〜100% の横棒で並べる（案P、オーナー 12/16「全部推奨どおり」）
import { test, expect } from "./fixtures.js";
import { stubRacerScopedRuns, runDates } from "./racer-scoped-stub.js";

const RACE = "/race/2026-09-27-02-11";

function runs() {
  const kinds = [
    ...Array(25).fill({ course: 1, rank1: 1, technique: "逃げ" }),
    ...Array(5).fill({ course: 1, rank1: 3, technique: "まくり" }),
    ...Array(4).fill({ course: 1, rank1: 2, technique: "差し" }),
  ];
  const dates = runDates(kinds.length);
  return kinds.map((k, i) => ({ ...k, date: dates[i], venue: 5 }));
}

async function open(page) {
  await page.goto(RACE);
  await page.locator(".race-tabs-btn", { hasText: /^枠別情報$/ }).click();
  return page.getByTestId("course1-loss");
}

// 棒の長さ（棒の幅 / 枠の幅）が、行の % と同じ目盛り（0〜100%）になっている
async function barShares(card) {
  return card.locator(".loss-bar").evaluateAll((bars) =>
    bars.map((bar) => {
      const fill = bar.querySelector(".loss-bar-fill");
      return {
        share: (fill.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100,
        national: fill.classList.contains("is-national"),
        trackWidth: bar.getBoundingClientRect().width,
      };
    }),
  );
}

for (const width of [375, 1280]) {
  test(`まくられ・差されの本人と全国が同じ目盛りの横棒で並ぶ ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubRacerScopedRuns(page, runs());
    const card = await open(page);
    await expect(card.locator(".loss-bar")).toHaveCount(4, { timeout: 30000 });
    const bars = await barShares(card);
    // 本人2本（まくられ・差され）と全国2本
    expect(bars.map((b) => b.national)).toEqual([false, true, false, true]);
    const text = await card.locator(".course1-loss-pct").allTextContents();
    const pcts = text.map((s) => parseFloat(s.replace(/[^0-9.]/g, "")));
    bars.forEach((b, i) => expect(b.share).toBeCloseTo(pcts[i], 0));
    if (width >= 768) for (const b of bars) expect(b.trackWidth).toBeLessThanOrEqual(361);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
