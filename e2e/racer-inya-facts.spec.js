import { test, expect, fetchRecorded } from "./fixtures.js";

// 選手ページの「イン屋」の札の横に根拠の事実「前付け N走中n走」を添え、札の基準は本文の注でなく「?」に入れる
// （plan.md §14、部品 P-01。レース詳細の出走6艇 race-entrants-inya-facts.spec.js と同じ形）。
// 録画の選手 4320 の走を、2〜6号艇の走が全て1コース進入（前付け）になるように加工して札を付ける
test("イン屋の札に前付けの走数を添え、基準は「?」で引ける", async ({ page }) => {
  await page.route("**/rest/v1/rpc/get_racer_scoped_race_rows*", async (route) => {
    const response = await fetchRecorded(route);
    const rows = await response.json();
    const taken = rows.map((r) =>
      r.boat_number >= 2 && Array.isArray(r.actual_courses)
        ? { ...r, actual_courses: [r.boat_number, ...r.actual_courses.filter((b) => b !== r.boat_number)] }
        : r,
    );
    return route.fulfill(response.fulfillOptions({ json: taken }));
  });
  await page.goto("/racer/4320");
  const facts = page.locator(".racer-profile-header-inya-facts");
  // 進入が分からない走があるので、全部が前付けとは限らない（N と n の一致は見ない）
  await expect(facts).toContainText(/前付け \d+走中\d+走/, { timeout: 25000 });
  const section = page.getByTestId("racer-front-taking");
  await expect(section).not.toContainText("札を付けています");
  await facts.locator("button").click();
  await expect(page.getByRole("note")).toContainText("札「イン屋」");
});
