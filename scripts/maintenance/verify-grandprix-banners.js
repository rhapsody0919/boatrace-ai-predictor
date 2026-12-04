#!/usr/bin/env node
/**
 * グランプリの帯: トップの帯は開催中、何日目かを暦でなく番組（今日の大村のレースの seriesDay）から出し、副題に今日のグランプリのレースを出す（番組が無い間は日目を出さない）。大村の会場ページの帯は、番組がグランプリの日のときだけ ja で出す。
 * 描いた部品（GrandPrixTopBanner・GrandPrixVenueBanner）で見る。時計は固定する（今の時刻に依らない）。DB・ネット・訳の中身は読まない。
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { grandPrixTodayLine } from "../../src/pure/grandPrixToday.js";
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
const omuraOnDay = (seriesDay) => {
  const data = structuredClone(TODAY_RACES_SAMPLE);
  data.data[0].place_cd = 24;
  for (const r of data.data[0].races) Object.assign(r, { placeCd: 24, seriesDay });
  return transformTodayRaces(data).data;
};

check("副題: 1st の日・2nd の日・最終日", grandPrixTodayLine({ day: 1 }) === "今日のトライアル1st 第11R・第12R" && grandPrixTodayLine({ day: 4 }) === "今日のトライアル2nd 第11R・第12R" && grandPrixTodayLine({ day: 6 }) === "今日は優勝戦 第12R・順位決定戦 第10R");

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
check("開催中は番組の日目と副題（暦の4日目でなく番組の3日目）", during.text.includes("グランプリ開催中（大村）") && during.text.includes("3日目") && !during.text.includes("4日目") && during.text.includes("今日のトライアル2nd 第11R・第12R"), during.text);
const noProgram = await draw(mod.default, { venuesData: [] });
check("開催中でも番組が無い間は日目と副題を出さない", noProgram.text.includes("グランプリ開催中（大村）") && !/\d日目/.test(noProgram.text) && !noProgram.text.includes("今日の"), noProgram.text);

const races = omuraOnDay(6)[0].races;
const venue = await draw(mod.GrandPrixVenueBanner, { venueCode: 24, races });
check("大村の会場ページ: 番組がグランプリの日は帯を出し、特集へ", venue.text.includes("今日はグランプリ") && venue.text.includes("6日目") && venue.text.includes("今日は優勝戦 第12R・順位決定戦 第10R") && venue.href === "/grandprix", venue.text);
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
