// 思考アシストの会場の特徴シートの「1着 X%（全国 Y%）」が、1号艇の1着を母集団 F（朝のバッチの b1_f）で数えることを守る
// F は 6艇・欠場なし・上位3着に返還なし・1着1艇で、イン崩れ注意度・軸の箱と同じ数え方（E-13、オーナー 2026-12-09）。
// b1_f の無い snapshot（足す前の日）は、今までどおり展開シナリオの母集団 S の全体のセルで数える
import { test, expect } from "./fixtures.js";
import {
  THINKING_ASSIST_RACE,
  routeThinkingAssistV16,
} from "./thinking-assist-fixture.js";

test.use({ viewport: { width: 375, height: 812 } });

// 固定データの S は 徳山（VA:18）10,910/17,278＝63%、全国（NA）222,398/402,576＝55%。F は丸めても S と違う値にする
const B1_F = {
  "VA:18": { n: 1000, b1_win: 700 },
  NA: { n: 1000, b1_win: 500 },
};

async function openVenueSheet(page, withF) {
  await page.route("**/rest/v1/venue_technique_period_stats*", (route) =>
    route.fulfill({ json: [] }),
  );
  await routeThinkingAssistV16(page, {
    preview: true,
    overrides: withF
      ? {
          scenario: (body) => {
            const f = B1_F[body.scenario?.key];
            return f
              ? { ...body, scenario: { ...body.scenario, b1_f: f } }
              : body;
          },
        }
      : {},
  });
  await page.goto(`/race/${THINKING_ASSIST_RACE}/assist`);
  await expect(page.getByRole("tablist", { name: "見方" })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole("button", { name: "徳山の特徴" }).click();
  return page.getByRole("dialog", { name: "徳山の特徴" });
}

test("会場の型は b1_f（母集団 F）の1号艇の1着で数える", async ({ page }) => {
  const sheet = await openVenueSheet(page, true);
  await expect(
    sheet.getByText("1着 70%（全国 50%）", { exact: true }),
  ).toBeVisible();
});

test("b1_f の無い snapshot は S の全体のセルで数える", async ({ page }) => {
  const sheet = await openVenueSheet(page, false);
  await expect(
    sheet.getByText("1着 63%（全国 55%）", { exact: true }),
  ).toBeVisible();
});
