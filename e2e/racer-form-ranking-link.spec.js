// 6選手の勝率の変化タブの下から「勝率の変化」ランキング（?tab=formranking）へ1行のリンクが張られ、押すと遷移する（オーナー 2026-12-16「選手調子もランキングがあったほうが面白そう」）
import { test, expect } from "./fixtures.js";

const URL = "/winning-technique?venue_code=4&race_id=2026-07-30-04-01&tab=racer";
const NOW = [[1, "上原 崚", 1001, 5.95], [2, "楠 将太郎", 1002, 4.97], [3, "滝沢 芳行", 1003, 5.07], [4, "今泉 澪", 1004, 1.76], [5, "南 佑典", 1005, 5.71], [6, "安河内 将", 1006, 7.05]];

test("6選手の勝率の変化タブの注の下に勝率の変化ランキングへのリンクがあり、押すと formranking タブへ移る", async ({ page }) => {
  await page.route("**/rest/v1/race_entries*", (route) => {
    const url = decodeURIComponent(route.request().url());
    if (url.includes("race_id=eq.")) {
      return route.fulfill({ json: NOW.map(([boat_number, player_name, racer_id, win_rate]) => ({ boat_number, player_name, racer_id, win_rate, local_win_rate: win_rate })) });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(URL);
  const link = page.getByRole("link", { name: /勝率の変化.*見る/ });
  await expect(link).toBeVisible({ timeout: 30000 });
  await expect(link).toHaveAttribute("href", /tab=formranking/);
  await link.click();
  await expect(page).toHaveURL(/tab=formranking/);
});
