#!/usr/bin/env node
/**
 * 展示の取得（直前情報ページ）で見えた締切予定時刻が、races.start_time の日中の追従に回ること。
 * 守ること: 公式が締切を動かした（実ページの fixture の 5R を 10:18→10:15）とき、展示の取得だけで 5R の start_time の更新が決まり、
 * 同じ時刻のレースは更新しない・取得に失敗したページは使わない・書き込みの失敗は投げずにログへ出す（江戸川 2026-12-17 9R の
 * 14:38→14:35 を発走の2分後に拾った不具合の再現）
 */
import { readFileSync } from "node:fs";
import { fetchExhibitionDetailed } from "../lib/exhibitionRunForRaces.js";
import {
  planDeadlineUpdatesFromFetched,
  syncDeadlinesFromFetched,
} from "../lib/exhibitionDeadlineSync.js";

const FIXTURE = "scripts/lib/__fixtures__/beforeinfo/beforeinfo-2026-09-21-10-08-before-exhibition.html";
const DATE = "2026-09-21";
const VENUE = 10;
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name} ${detail}`);
};

// fixture（実ページ）の締切の表は 10:18（5R）。公式が 10:15 に動かした形にする
const html = readFileSync(FIXTURE, "utf8");
check("fixture に 5R の 10:18 がある", html.split(">10:18<").length === 2);
const moved = html.replace(">10:18<", ">10:15<");
const fetchFn = async () => ({ ok: true, status: 200, text: async () => moved });
const detail = await fetchExhibitionDetailed(DATE, VENUE, 5, { fetchFn });
const fetched = [{ race: { race_id: `${DATE}-10-05`, venue_code: VENUE, race_number: 5 }, detail }];

const times = ["08:32", "08:58", "09:24", "09:50", "10:18", "10:50", "11:19", "11:51", "12:25", "13:00", "13:31", "14:09"];
// races.start_time は朝の値（10:18 のまま）
const schedule = times.map((t, i) => ({
  race_id: `${DATE}-10-${String(i + 1).padStart(2, "0")}`,
  venue_code: VENUE,
  race_no: i + 1,
  start_time: new Date(`${DATE}T${t}:00+09:00`),
}));
const updates = planDeadlineUpdatesFromFetched(fetched, schedule);
check("動いたレースだけ更新", updates.length === 1, `件数 ${updates.length}`);
check("5R を 10:15 へ", updates[0]?.race_id === `${DATE}-10-05` && updates[0]?.start_time === "10:15:00" && updates[0]?.previous === "10:18", JSON.stringify(updates[0]));
check("他会場の予定は触らない", planDeadlineUpdatesFromFetched(fetched, schedule.map((r) => ({ ...r, venue_code: 3 }))).length === 0);
check("取得に失敗したページは使わない", planDeadlineUpdatesFromFetched([{ race: fetched[0].race, detail: { status: "http_error" } }], schedule).length === 0);

// 書き込み: 偽クライアントに start_time だけの update が1回出る。失敗しても投げない
const calls = [];
const fakeClient = (error) => ({
  from: (table) => ({
    update: (patch) => ({
      eq: async (col, val) => {
        calls.push({ table, patch, col, val });
        return { error };
      },
    }),
  }),
});
const log = console.log;
const err = console.error;
console.log = () => {};
console.error = () => {};
const ok = await syncDeadlinesFromFetched(fetched, schedule, fakeClient(null));
const ng = await syncDeadlinesFromFetched(fetched, schedule, fakeClient({ message: "boom" }));
console.log = log;
console.error = err;
check("races の start_time だけを更新", calls.length === 2 && calls[0].table === "races" && JSON.stringify(calls[0].patch) === '{"start_time":"10:15:00"}' && calls[0].val === `${DATE}-10-05`, JSON.stringify(calls[0]));
check("成功は1件", ok.updated === 1, JSON.stringify(ok));
check("失敗は投げず0件", ng.updated === 0, JSON.stringify(ng));

if (failures.length > 0) {
  console.error(`verify-exhibition-deadline-sync: ${failures.length} 件の失敗\n${failures.map((f) => ` - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log("verify-exhibition-deadline-sync: OK");
