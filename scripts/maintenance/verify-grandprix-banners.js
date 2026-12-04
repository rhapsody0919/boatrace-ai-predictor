#!/usr/bin/env node
/**
 * グランプリの帯: トップの帯は開催中、何日目かを暦でなく番組（今日の大村のレースの seriesDay）から出し（初日・最終日の呼び方）、副題に今日のグランプリのレースを出す（番組が無い間は日目を出さない、順延で暦の後でも番組がグランプリなら出す）。大村の会場ページの帯は、番組が SG で開催の窓の中のときだけ ja で出し、ふつうの節には出さない。
 * 描いた部品（GrandPrixTopBanner・GrandPrixVenueBanner）で見る。時計は固定する（今の時刻に依らない）。DB・ネット・訳の中身は読まない。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { grandPrixTodayLine, grandPrixVenueLine } from "../../src/pure/grandPrixToday.js";
import { TODAY_RACES_SAMPLE } from "./verifyData/today-races-sample.js";
import { transformTodayRaces } from "../../src/utils/todayRaces.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// 時計を固定する（getTodayJST は new Date() を読む）
const RealDate = Date;
const setClock = (iso) => {
  const fixed = new RealDate(iso).getTime();
  globalThis.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [fixed]));
    }
    static now() {
      return fixed;
    }
  };
};

// 録画から切り出した本物の形の今日のレースを、大村（24）の n 日目に見立てる
const omuraOnDay = (seriesDay, { raceGrade = "SG", cancellationStatus = null } = {}) => {
  const data = structuredClone(TODAY_RACES_SAMPLE);
  data.data[0].place_cd = 24;
  for (const r of data.data[0].races) Object.assign(r, { placeCd: 24, seriesDay, raceGrade, cancellationStatus, ...(cancellationStatus ? { result: null } : {}) });
  return transformTodayRaces(data).data;
};

const noRaces = { races: [] };
check("副題: 1st の日・2nd の日・最終日", grandPrixTodayLine({ day: 1, ...noRaces }) === "今日のトライアル1st 第11R・第12R" && grandPrixTodayLine({ day: 4, ...noRaces }) === "今日のトライアル2nd 第11R・第12R" && grandPrixTodayLine({ day: 6, ...noRaces }) === "今日は優勝戦 第12R・順位決定戦 第10R" && grandPrixVenueLine({ day: 3, ...noRaces }) === "第11R・第12R はトライアル2nd");

await i18next.use(initReactI18next).init({ lng: "ja", resources: { ja: { common: {} } }, defaultNS: "common", react: { useSuspense: false } });
const FILE = new URL("../../src/components/meet/GrandPrixTopBanner.jsx", import.meta.url);
// 先に描かない形で1回読み、.jsx を読む仕組みを登録する（リンクは MemoryRouter の中で描く）
setClock("2026-12-21T12:00:00+09:00");
const after = await renderJsx(FILE, {});
check("終わった後（暦の上）は出さない", after.container.textContent === "");
await after.unmount();
const { createElement } = await import("react");
const mod = await import("../../src/components/meet/GrandPrixTopBanner.jsx");
const draw = async (Comp, props) => {
  const v = await renderJsx(new URL(import.meta.resolve("react-router-dom")), { children: createElement(Comp, props) }, { exportName: "MemoryRouter" });
  const text = v.container.textContent;
  const href = v.container.querySelector("a")?.getAttribute("href") ?? null;
  await v.unmount();
  return { text, href };
};

setClock("2026-12-12T12:00:00+09:00");
const before = await draw(mod.default, {});
check("開幕前は開幕までの日数", before.text.includes("グランプリ特集（大村）") && before.text.includes("開幕まで3日") && before.href === "/grandprix", before.text);

// 暦は 12/18（4日目）でも、番組が 3日目なら 3日目（順延に強い）
setClock("2026-12-18T12:00:00+09:00");
const during = await draw(mod.default, { venuesData: omuraOnDay(3) });
const d1 = await draw(mod.default, { venuesData: omuraOnDay(1) });
const d6 = await draw(mod.default, { venuesData: omuraOnDay(6) });
check("1日目は「初日」、6日目は「最終日」と書く", d1.text.includes("初日") && !d1.text.includes("1日目") && d6.text.includes("最終日") && !d6.text.includes("6日目"), `${d1.text} / ${d6.text}`);
const stopped = await draw(mod.default, { venuesData: omuraOnDay(3, { cancellationStatus: "confirmed" }) });
check("その日のレースが全部中止・順延なら副題もそう言う", stopped.text.includes("今日のグランプリのレースは中止・順延") && !stopped.text.includes("今日のトライアル"), stopped.text);
check("開催中は番組の日目と副題（暦の4日目でなく番組の3日目）", during.text.includes("グランプリ開催中（大村）") && during.text.includes("3日目") && !during.text.includes("4日目") && during.text.includes("今日のトライアル2nd 第11R・第12R"), during.text);
const noProgram = await draw(mod.default, { venuesData: [] });
check("開催中でも番組が無い間は日目と副題を出さない", noProgram.text.includes("グランプリ開催中（大村）") && !/\d日目/.test(noProgram.text) && !noProgram.text.includes("今日の"), noProgram.text);

// 暦の上で終わった後（12/22）でも、順延で番組がまだグランプリ（SG・6日目）ならトップの帯を出す
setClock("2026-12-22T12:00:00+09:00");
const postponed = await draw(mod.default, { venuesData: omuraOnDay(6) });
check("暦の後でも、順延で番組がグランプリなら帯を出す", postponed.text.includes("グランプリ開催中（大村）") && postponed.text.includes("最終日"), postponed.text);
setClock("2026-12-18T12:00:00+09:00");

const races = omuraOnDay(6)[0].races;
const venue = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races });
check("大村の会場ページ: 番組がグランプリの日は帯を出し、特集へ", venue.text.includes("今日はグランプリ") && venue.text.includes("最終日") && venue.text.includes("第12R は優勝戦、第10R は順位決定戦") && venue.href === "/grandprix", venue.text);
// 会場ページのレースは予想の形（raceNumber で raceNo が無い）。その形でも中止の日は「中止・順延」と出す
const venueShape = omuraOnDay(4, { cancellationStatus: "confirmed" })[0].races.map(({ raceNo, ...r }) => ({ ...r, raceNumber: raceNo }));
const venueStopped = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races: venueShape });
check("会場ページの形（raceNumber）でも、全部中止の日は「中止・順延」と出す", venueStopped.text.includes("グランプリのレースは中止・順延") && !venueStopped.text.includes("トライアル"), venueStopped.text);
const ippan = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races: omuraOnDay(3, { raceGrade: "ippan" })[0].races });
setClock("2026-12-04T12:00:00+09:00");
const outside = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races: omuraOnDay(3)[0].races });
setClock("2027-03-10T12:00:00+09:00");
const nextYear = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races: omuraOnDay(2)[0].races });
setClock("2026-12-18T12:00:00+09:00");
check("大村のふつうの節（SG でない）と、開催の窓の外（12/4・翌年3月）には出さない（ファン評価 P0）", ippan.text === "" && outside.text === "" && nextYear.text === "", `${ippan.text}|${outside.text}|${nextYear.text}`);
const other = await draw(mod.GrandPrixVenueBanner, { venueCode: 2, races });
const noDay = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races: omuraOnDay(null)[0].races });
check("大村でない会場・番組の日目が無い日は出さない", other.text === "" && noDay.text === "");
await i18next.changeLanguage("en");
const en = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races });
check("ja でないときは出さない（遷移先が ja 専用）", en.text === "");
globalThis.Date = RealDate;

if (ng.length > 0) {
  console.error(`verify-grandprix-banners: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-grandprix-banners: OK");
