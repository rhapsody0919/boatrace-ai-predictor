import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

/**
 * 思考アシスト 1号艇の深掘り「差がつく材料」の札（G1 束10a、オーナー承認 2026-12-02）。
 * 題は「項目名 6艇中◯位」（間は全角の空き）、値は「{件数}件中 {率}%（全体 {率}%）」、差は「差 ±{n.n}ポイント」。凡例「▲＝…」は出さず、
 * 判定の札（差が大きい・件数が少なく差ははっきりしない）は「詳しく ›」に替える。金の縦線は、ぶれ幅が重ならない材料だけ。
 * 例のレースは 2026-10-06 徳山10R（準優勝戦）。1号艇の範囲は NCR 119件・1着 65（54.6%）で、材料はすべてぶれ幅が重なる
 * （金の出し分けは scripts/maintenance/verify-assist-fact-chip-rank.js が NC の値で見る）
 */

test.use({ viewport: { width: 375, height: 812 } });

async function openDeepFacts(page) {
  await routeThinkingAssistV16(page);
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole("button", { name: /^1号艇\s/ }).click();
  return page.getByRole("region", { name: "1号艇の詳しい情報" });
}

test("札の題に6艇中の順位、値に件数中の率と全体、差をポイントで出し、凡例は出さない", async ({
  page,
}) => {
  const region = await openDeepFacts(page);
  const top = region.locator(".ta-deep-facts").first();
  await expect(top).toBeVisible();
  const st = top.locator(".ta-chip").filter({ hasText: "平均ST" });
  await expect(st).toContainText("平均ST（直近30走）　6艇中1位");
  await expect(st).toContainText("このときの1着 22件中 59.1%（全体 54.6%）");
  await expect(st).toContainText("差 +4.5ポイント");
  // 6艇のうち値のある艇だけ（当地勝率は6号艇が記録なしで5艇）。一番下は良い悪いの語を添える
  const loc = top.locator(".ta-chip").filter({ hasText: "当地勝率" });
  await expect(loc).toContainText("当地勝率　記録のある5艇中5位（一番低い）");
  await expect(loc).toContainText("このときの1着 34件中 41.2%（全体 54.6%）");
  await expect(loc).toContainText("差 −13.4ポイント");
  await expect(region.getByText("今日6艇で一番上か一番下")).toHaveCount(0);
  await expect(region.locator(".ta-chip", { hasText: "▲" })).toHaveCount(0);
});

test("判定の札は「詳しく ›」に替わり、ぶれ幅が重なる材料は金の縦線・差の金の字を付けず、理由を灰の字で添える", async ({
  page,
}) => {
  const region = await openDeepFacts(page);
  const top = region.locator(".ta-deep-facts").first();
  const chips = top.locator(".ta-chip");
  const n = await chips.count();
  expect(n).toBeGreaterThan(0);
  await expect(chips.filter({ hasText: "詳しく ›" })).toHaveCount(n);
  // 灰の札（ぶれ幅が重なる）には、差の行の後ろに理由を小さい灰の字で添える。値のある札（hit）の数だけ
  const hits = chips.filter({ hasText: "このときの" });
  const hitN = await hits.count();
  expect(hitN).toBeGreaterThan(0);
  await expect(top.locator(".ta-chip-reason")).toHaveCount(hitN);
  await expect(hits.locator(".ta-chip-reason").first()).toHaveText(
    "件数が少なく差ははっきりしない",
  );
  // 値の無い札（値なし・使わない日）には理由を付けない
  await expect(
    chips.filter({ hasNotText: "このときの" }).locator(".ta-chip-reason"),
  ).toHaveCount(0);
  await expect(top).not.toContainText("差が大きい");
  await expect(top.locator(".ta-chip-hit")).toHaveCount(0);
  await expect(top.locator(".ta-th-hit")).toHaveCount(0);
});
