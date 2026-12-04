#!/usr/bin/env node
/**
 * お気に入りの会場の状態: 全レースが中止（isRaceCancelled）の会場は "cancelled"（本日は中止・順延）にし、中止の疑い（tentative）のレースは走る見込みとして次のレースに数え、"finished"（本日のレースは終了）と取り違えないこと。中止の判定は cancellationStatus で決め、結果の有無・時刻からは推さない。
 * 純関数 buildFavoritesFallback に中止の判定を渡して見、描いた会場の札（FavoriteVenueChips）の訳のキーも見る（DB・ネット不要）。
 */
import { renderJsx } from "../lib/renderJsx.js";
import { registerJsxPageStubs } from "./verifyData/jsx-page-stubs.js";
import { buildFavoritesFallback, venuesFromTodayRaces } from "../../src/pure/favoriteRuns.js";
import { isRaceCancelled } from "../../src/utils/raceCancellation.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// get_today_races の形（raceNo・startTime・cancellationStatus・result.rank1）
const race = (raceNo, startTime, extra = {}) => ({ raceNo, startTime, cancellationStatus: null, result: null, ...extra });
const cancelled = { cancellationStatus: "confirmed", result: null };
const venues = venuesFromTodayRaces([
  { placeCd: 22, races: [race(1, "10:30", cancelled), race(2, "11:00", cancelled)] }, // 全レース中止
  { placeCd: 12, races: [race(1, "10:30", { result: { rank1: 1 } }), race(2, "11:00", cancelled)] }, // 一部だけ中止、残りは終わった
  { placeCd: 5, races: [race(1, "10:30", { cancellationStatus: "confirmed", result: { rank1: 3 } })] }, // confirmed でも結果があれば行われた
  { placeCd: 6, races: [race(1, "10:30", { cancellationStatus: "tentative" })] }, // 中止の疑い（確定でない）
  { placeCd: 7, races: [race(11, "15:00"), race(12, "15:30", cancelled)] }, // まだ走る
  { placeCd: 8, races: [race(11, "11:00", cancelled), race(12, "15:00", { cancellationStatus: "tentative" })] }, // 残りが中止の疑いだけ（まだ走る見込み）
]);
const stateOf = (code, now = "12:00", opts) =>
  buildFavoritesFallback(venues, [code], now, opts).favVenues[0].state;
const judge = { isCancelled: isRaceCancelled };

check("全レース中止の会場は cancelled（本日は中止）", stateOf(22, "12:00", judge) === "cancelled", stateOf(22, "12:00", judge));
check("時刻が無くても（nowHHMM null）全レース中止なら cancelled", stateOf(22, null, judge) === "cancelled");
check("一部だけ中止で残りが走り終えた会場は finished", stateOf(12, "12:00", judge) === "finished");
check("confirmed でも結果がある（行われた）会場は finished", stateOf(5, "12:00", judge) === "finished");
check("中止の疑い（tentative）だけの会場は中止にしない", stateOf(6, "12:00", judge) === "finished");
check("まだ走るレースがある会場は open", stateOf(7, "12:00", judge) === "open");
check("中止の疑い（tentative）のレースしか残らない会場は、走る前に終了にせず open（次は 12R）", stateOf(8, "12:00", judge) === "open" && buildFavoritesFallback(venues, [8], "12:00", judge).favVenues[0].nextRaceNumber === 12);
check("中止の判定を渡さない呼び手は今までどおり（cancelled にしない）", stateOf(22) === "finished");

// 言語の設定（languages.js）が読む記事の表は import.meta.glob を使うので、写しに差し替える
registerJsxPageStubs();
// 描いた札: cancelled は訳のキー favorites.venues.cancelled、finished は favorites.venues.finished（訳の中身は読まない）
await renderJsx(new URL("../../src/components/favorites/FavoritesFallback.jsx", import.meta.url), { favVenues: [] }, { exportName: "FavoriteVenueChips" });
const { createElement } = await import("react");
const { FavoriteVenueChips } = await import("../../src/components/favorites/FavoritesFallback.jsx");
const original = console.error;
console.error = () => {}; // i18n の初期化が無い警告は試験の外の話
const v = await renderJsx(
  new URL(import.meta.resolve("react-router-dom")),
  { children: createElement(FavoriteVenueChips, { favVenues: buildFavoritesFallback(venues, [22, 12], "12:00", judge).favVenues }) },
  { exportName: "MemoryRouter" },
);
console.error = original;
const labels = [...v.container.querySelectorAll(".favorite-runs__chip small")].map((n) => n.textContent);
check("札は全中止の会場が favorites.venues.cancelled、一部中止の会場が favorites.venues.finished", labels.join("|") === "favorites.venues.cancelled|favorites.venues.finished", labels.join("|"));
await v.unmount();

if (ng.length > 0) {
  console.error(`verify-favorite-venue-cancelled: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-favorite-venue-cancelled: OK");
