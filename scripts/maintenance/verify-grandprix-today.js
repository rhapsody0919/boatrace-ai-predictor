#!/usr/bin/env node
/**
 * グランプリの開催中の「今日のグランプリ」: 何日目かを暦でなく番組の seriesDay から取り、その日のグランプリのレース（1〜5日目は第11R・第12R、最終日は優勝戦・順位決定戦）だけを艇番の順に出し、2nd の日だけ組の札（2ndから・1st勝ち抜け）、結果（1着）は入ったレースだけに出すこと。
 * 純関数 grandPrixTodayOf に録画の本物の /api/races/today の応答を通して見、描いた部品（GrandPrixToday）も見る（DB・ネット不要）。
 */
import { createRequire } from "node:module";
import { renderJsx } from "../lib/renderJsx.js";
import { grandPrixTodayOf, stageLabelOfDay } from "../../src/pure/grandPrixToday.js";
import { DAYS, PRIZE_RANKING } from "../../src/data/grandPrixFeature.js";
import { transformTodayRaces } from "../../src/utils/todayRaces.js";
import { isRaceCancelled } from "../../src/utils/raceCancellation.js";

const VIEW = new URL("../../src/components/meet/GrandPrixToday.jsx", import.meta.url);

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// 材料は e2e の録画にある本物の /api/races/today の応答（RPC get_today_races の形: raceNo・racers・result.rank1 だけ）。
// 先頭の会場を大村（24）の n 日目に見立てる。作り物の形で回すと、本物と欄の名がずれても通ってしまう（ファン評価 1周目の P0）
const RECORDED = createRequire(import.meta.url)("../../e2e/recordings/bodies/9e406ee093e4683e4d2005c79403746e9867019f.json");
const SEEDS = PRIZE_RANKING.racers.map((r) => r.name);
const omuraOnDay = (seriesDay, edit = () => {}) => {
  const data = structuredClone(RECORDED);
  const venue = data.data[0];
  venue.place_cd = 24;
  for (const r of venue.races) Object.assign(r, { placeCd: 24, seriesDay });
  edit(venue.races);
  return transformTodayRaces(data).data;
};
const raceOf = (races, no) => races.find((r) => r.raceNo === no);
const today = (seriesDay, edit) => grandPrixTodayOf(omuraOnDay(seriesDay, edit), 24, SEEDS, isRaceCancelled);

// 3日目: 第11R の1〜3号艇を賞金1〜6位の選手（DB の名は空白入り）にし、1着が入った形にする
const day3 = today(3, (races) => {
  const r = raceOf(races, 11);
  ["峰　　竜太", "池田　浩二", "白井　英治"].forEach((name, i) => (r.racers[i].name = name));
  r.racers[0].winRate = 6;
  r.result = { rank1: 1 };
});
const r11 = day3?.races[0];
check("何日目かは番組の seriesDay から取る（3日目・トライアル2nd 1走目）", day3?.day === 3 && day3.stage === "トライアル2nd 1走目（2ndは3走）", JSON.stringify(day3 && { day: day3.day, stage: day3.stage }));
check("本物の応答の形で、その日のグランプリのレース（第11R・第12R）が取れる", day3.races.map((r) => r.raceNumber).join(",") === "11,12", JSON.stringify(day3.races.map((r) => r.raceNumber)));
check("レースの ID は日付・会場・番号から作る", r11.raceId === `${RECORDED.data[0].races[0].date}-24-11`, r11.raceId);
check("出走表は艇番の順で6艇、名前は空白を詰め、勝率は小数2桁", r11.entries.map((e) => e.number).join("") === "123456" && r11.entries[0].name === "峰竜太" && r11.entries[0].winRate === "6.00", JSON.stringify(r11.entries[0]));
check("3日目の組の札は公式の決まり（1〜3号艇が2ndから、4〜6号艇が1st勝ち抜け）", r11.entries.map((e) => e.group).join("/") === "2ndから/2ndから/2ndから/1st勝ち抜け/1st勝ち抜け/1st勝ち抜け", r11.entries.map((e) => e.group).join("/"));
check("結果は1着が入ったレースだけ（1号艇 峰竜太）", JSON.stringify(r11.result) === JSON.stringify({ cancelled: false, winnerLane: 1, winnerName: "峰竜太" }) && day3.races[1].result === null);

// 4日目は艇番が抽選: 名前で照らす。賞金1〜6位は「2ndから」、7〜18位は「1st勝ち抜け」、どちらでもなければ札なし
const day4 = today(4, (races) => {
  const r = raceOf(races, 11);
  ["茅原　悠紀", "峰　　竜太", "知らない　選手"].forEach((name, i) => (r.racers[i].name = name));
});
const day4Groups = day4.races[0].entries.slice(0, 3).map((e) => String(e.group)).join("/");
check("4・5日目の組の札は名前で照らし、表に無い名前には札を出さない", day4Groups === "1st勝ち抜け/2ndから/null", day4Groups);

const day1 = today(1);
check("1st の日は組の札を出さない", day1.races[0].entries.every((e) => e.group === null) && day1.stage === "トライアル1st 1走目（1stは2走）");
const day6 = today(6, (races) => Object.assign(raceOf(races, 12), { cancellationStatus: "confirmed", result: null }));
check("最終日は優勝戦を先に（第12R・第10R 順位決定戦）、組の札なし、中止は中止の札", day6.races.map((r) => `${r.raceNumber}${r.name}`).join(",") === "12優勝戦,10順位決定戦" && day6.races[1].entries.every((e) => e.group === null) && day6.races[0].result?.cancelled === true && stageLabelOfDay(6) === "優勝戦");
check("大村のレースが無い・seriesDay が無い・範囲の外の日は出さない（null）", grandPrixTodayOf(transformTodayRaces(RECORDED).data.filter((v) => v.placeCd !== 24), 24, SEEDS, isRaceCancelled) === null && today(null) === null && today(7) === null && grandPrixTodayOf(undefined, 24, SEEDS, isRaceCancelled) === null);

// 3日目の2レースとも中止・順延の日
const allStoppedDay = () => today(3, (races) => [11, 12].forEach((no) => Object.assign(raceOf(races, no), { cancellationStatus: "confirmed", result: null })));

// 描いた部品（リンクがあるので MemoryRouter の中で描く）。先に null を描いて .jsx を読む仕組みを登録する
const none = await renderJsx(VIEW, { today: null, days: DAYS, venueCode: 24 });
check("番組が無い日は何も出さない", none.container.textContent === "");
await none.unmount();
const { createElement } = await import("react");
const GrandPrixToday = (await import("../../src/components/meet/GrandPrixToday.jsx")).default;
const draw = (props) =>
  renderJsx(new URL(import.meta.resolve("react-router-dom")), { children: createElement(GrandPrixToday, { days: DAYS, venueCode: 24, ...props }) }, { exportName: "MemoryRouter" });

// 日の札・カード2枚・結果の行・次の開催日・断り
const v = await draw({ today: day3 });
const text = v.container.textContent;
const cards = [...v.container.querySelectorAll("[data-testid=gp-today-race]")];
check("日の札は「3日目」とその日の段階", v.container.querySelector("[data-testid=gp-today-day]")?.textContent.startsWith("3日目トライアル2nd 1走目"), text.slice(0, 80));
check("カードは2枚で、出走表とデータへのリンクがレース詳細", cards.length === 2 && v.container.querySelector(`a[href="/race/${r11.raceId}"]`) !== null);
check("結果の行は1着が入った第11R だけで、そのカードには締切を出さない", [...v.container.querySelectorAll("[data-testid=gp-today-result]")].map((n) => n.textContent).join("|") === "結果 1着 1号艇 峰竜太" && !cards[0].textContent.includes("締切予定") && cards[1].textContent.includes("締切予定"));
check("勝率は全国勝率と書き、小数2桁で出す", text.includes("全国勝率 6.00"));
check("次の開催日は日程の次の日（4日目）で、「明日」と書かない", text.includes("次の開催日（4日目） トライアル2nd。") && !text.includes("明日"));
check("断り「結果を保証するものではありません」がある", text.includes("結果を保証するものではありません"));
await v.unmount();

const stopped = await draw({ today: allStoppedDay() });
check("全レースが中止・順延の日は「中止・順延」の札で、次の開催日を出さない", stopped.container.textContent.includes("中止・順延") && !stopped.container.textContent.includes("次の開催日"));
await stopped.unmount();
const empty = await draw({ today: { ...day3, races: [] } });
check("その日のレースが取れていないときは、公式の番組へのリンクを出す", empty.container.querySelector('a[href="https://www.boatrace.jp/owpc/pc/race/raceindex?jcd=24"]') !== null);
await empty.unmount();
const failed = await draw({ today: null, failed: true, onRetry: () => {} });
check("取得の失敗は「無い」と分けて失敗の札を出す", failed.container.textContent.includes("今日のグランプリの番組を取れませんでした"));
await failed.unmount();

if (ng.length > 0) {
  console.error(`verify-grandprix-today: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-grandprix-today: OK");
