#!/usr/bin/env node
/**
 * グランプリの開催中の「今日のグランプリ」: 何日目かを暦でなく番組の series_day から取り、その日のグランプリのレース（1〜5日目は第11R・第12R、最終日は第10R・第12R）だけを艇番の順に出し、2nd の日だけ組の札（2ndから・1st勝ち抜け）、結果は終わったレースだけに出すこと。
 * 純関数 grandPrixTodayOf と、描いた部品（GrandPrixToday）で見る（DB・ネット不要）。
 */
import { renderJsx } from "../lib/renderJsx.js";
import { grandPrixTodayOf, stageLabelOfDay } from "../../src/pure/grandPrixToday.js";
import { DAYS } from "../../src/data/grandPrixFeature.js";

const VIEW = new URL("../../src/components/meet/GrandPrixToday.jsx", import.meta.url);

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

const SEEDS = [4320, 4500, 3941, 5121, 4686, 3897];
const entry = (number, racerId, name) => ({ number, racerId, name, grade: "A1", winRate: "7.50" });
// 2nd の日: 1〜3号艇は賞金1〜6位、4〜6号艇は 1st の勝ち抜け。並びは崩して渡す
const entries2nd = [entry(4, 4418, "茅原悠紀"), entry(1, 4320, "峰竜太"), entry(2, 3941, "池田浩二"), entry(3, 3897, "白井英治"), entry(5, 4445, "宮地元輝"), entry(6, 4371, "西山貴浩")];
const race = (raceNumber, seriesDay, extra = {}) => ({ raceId: `2026-12-17-24-${raceNumber}`, raceNumber, seriesDay, startTime: "20:10", entries: entries2nd, result: null, ...extra });
const omura = (races) => [{ placeCd: 1, races: [race(11, 1)] }, { placeCd: 24, races }];

// 番組の series_day が 3 なら、暦（12/18 でも）に依らず 3日目（順延で暦とずれても番組どおり）
const day3 = grandPrixTodayOf(omura([race(1, 3), race(11, 3, { result: { finished: true, rank1: 1, rank2: 4, rank3: 2 } }), race(12, 3)]), 24, SEEDS);
check("何日目かは番組の series_day から取る（3日目・トライアル2nd 1走目）", day3?.day === 3 && day3.stage === "トライアル2nd 1走目（2ndは3走）", JSON.stringify(day3 && { day: day3.day, stage: day3.stage }));
check("その日のグランプリのレースだけ（1R は出さない）", day3.races.map((r) => r.raceNumber).join(",") === "11,12");
check("出走表は艇番の順", day3.races[0].entries.map((e) => e.number).join("") === "123456");
check("2nd の日は組の札: 賞金1〜6位は「2ndから」、ほかは「1st勝ち抜け」", day3.races[0].entries.map((e) => e.group).join("/") === "2ndから/2ndから/2ndから/1st勝ち抜け/1st勝ち抜け/1st勝ち抜け");
check("結果は終わったレースだけ（1-4-2・1着の名前）", JSON.stringify(day3.races[0].result) === JSON.stringify({ cancelled: false, order: [1, 4, 2], winnerName: "峰竜太" }) && day3.races[1].result === null);

const day1 = grandPrixTodayOf(omura([race(11, 1), race(12, 1)]), 24, SEEDS);
check("1st の日は組の札を出さない", day1.races[0].entries.every((e) => e.group === null) && day1.stage === "トライアル1st 1走目（1stは2走）");
const day6 = grandPrixTodayOf(omura([race(10, 6), race(11, 6), race(12, 6, { result: { finished: true, isCancelled: true } })]), 24, SEEDS);
check("最終日は第10R 順位決定戦・第12R 優勝戦、組の札なし、中止は中止の札", day6.races.map((r) => `${r.raceNumber}${r.name}`).join(",") === "10順位決定戦,12優勝戦" && day6.races[0].entries.every((e) => e.group === null) && day6.races[1].result?.cancelled === true && stageLabelOfDay(6) === "優勝戦");
check("大村のレースが無い・series_day が無い・範囲の外の日は出さない（null）", grandPrixTodayOf([{ placeCd: 1, races: [race(11, 3)] }], 24, SEEDS) === null && grandPrixTodayOf(omura([race(11, null)]), 24, SEEDS) === null && grandPrixTodayOf(omura([race(11, 7)]), 24, SEEDS) === null && grandPrixTodayOf(undefined, 24, SEEDS) === null);

// 描いた部品（リンクがあるので MemoryRouter の中で描く）。先に null を描いて .jsx を読む仕組みを登録する
const none = await renderJsx(VIEW, { today: null, days: DAYS, venueCode: 24, venueName: "大村" });
check("番組が無い日は何も出さない", none.container.textContent === "");
await none.unmount();
const { createElement } = await import("react");
const GrandPrixToday = (await import("../../src/components/meet/GrandPrixToday.jsx")).default;
const draw = (props) =>
  renderJsx(new URL(import.meta.resolve("react-router-dom")), { children: createElement(GrandPrixToday, { days: DAYS, venueCode: 24, venueName: "大村", ...props }) }, { exportName: "MemoryRouter" });

// 日の札・カード2枚・結果の行・次の開催日・断り
const v = await draw({ today: day3 });
const text = v.container.textContent;
check("日の札は「3日目」とその日の段階", v.container.querySelector("[data-testid=gp-today-day]")?.textContent.startsWith("3日目トライアル2nd 1走目"), text.slice(0, 80));
check("カードは2枚で、出走表とデータへのリンクがレース詳細", v.container.querySelectorAll("[data-testid=gp-today-race]").length === 2 && v.container.querySelector('a[href="/race/2026-12-17-24-11"]') !== null);
check("結果の行は終わった第11R だけ", [...v.container.querySelectorAll("[data-testid=gp-today-result]")].map((n) => n.textContent).join("|") === "結果 1-4-2（1着 峰竜太）");
check("次の開催日は日程の次の日（4日目）で、「明日」と書かない", text.includes("次の開催日（4日目） トライアル2nd。") && !text.includes("明日"));
check("断り「結果を保証するものではありません」がある", text.includes("結果を保証するものではありません"));
await v.unmount();

const failed = await draw({ today: null, failed: true, onRetry: () => {} });
check("取得の失敗は「無い」と分けて失敗の札を出す", failed.container.textContent.includes("今日のグランプリの番組を取れませんでした"));
await failed.unmount();

if (ng.length > 0) {
  console.error(`verify-grandprix-today: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-grandprix-today: OK");
