// venue-next-race.spec.js の通信の固定。Edge API を差し替え、録画に無い固定の日（2026-09-28）の部品の読みを空にする。
// 会場カード・出走表の下の部品（outer_alert_predictions・race_conditions）は、録画に無いと本番へ素通しし、
// 本番の応答が遅れると高さの変化が遅れて着地の位置が揺れる（#5353 の 4/8 で holderTop が -689.4）。
// この spec の期待はこれらのデータの有無に依らない（strict で abort にしても全件通る）ので、空の応答に固定する。
export async function stubVenueDay(page, edgeData) {
  await page.route("**/api/predictions/**", (route) =>
    route.fulfill({ json: edgeData }),
  );
  for (const table of ["outer_alert_predictions", "race_conditions"]) {
    await page.route(new RegExp(`/rest/v1/${table}(\\?|$)`), (route) =>
      route.fulfill({ json: [] }),
    );
  }
}
