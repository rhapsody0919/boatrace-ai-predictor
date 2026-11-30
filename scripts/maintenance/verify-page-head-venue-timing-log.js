#!/usr/bin/env node
/**
 * 会場の head の関数（api/_lib/pageHeadApi.js）が関数の中の時間を1行ずつログに出し、/api/races/today の取り直し（botPage.js の createTodayRacesSource の onLoad）の ms・状態・x-vercel-cache を出すこと。
 *
 * 2026-11-29 の本番で、節の行を外した後も会場の head の CDN の MISS が 1000ms を越えた（裏の本当の時間 1074〜1451ms）。
 * 遅いのが races/today の取り直しか、その CDN の MISS か、関数の冷えた起動かを分けるために出す。
 * 1. 200 の時、{page_head_fn: "venue", venue, status, ms, today_ms, up_ms} を1行出す。today_ms は races/today を待った ms
 * 2. 材料が取れない 503 の時も同じ行を status 503 で出す
 * 3. onLoad は取り直したときだけ ms・status・cache（x-vercel-cache）を受け、60秒の使い回しの間は呼ばれない
 * 4. 取得そのものが失敗したときも onLoad は status・cache を null で受ける
 */
import assert from "node:assert/strict";
import { createTodayRacesSource, getLocaleT } from "../../api/_lib/botPage.js";
import { respondVenueHead } from "../../api/_lib/pageHeadApi.js";

const TODAY = {
  success: true,
  scrapedAt: "2026-10-08T01:00:00.000Z",
  data: [{
    place_cd: 2, place_name: "戸田", races: [{
      raceNo: 1, startTime: "11:00", date: "2026-10-08", placeCd: 2, raceGrade: "ippan", cancellationStatus: null,
      seriesDay: 3, isFinalDay: false, raceTitle: "一般戦", raceStage: "予選",
    }],
  }],
};
const HOST = { host: "www.boat-ai.jp" };
const T0 = Date.UTC(2026, 9, 8, 3, 0); // JST 2026-10-08 12:00

let failures = 0;
const check = async (name, fn) => {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}\n     ${error.message}`);
  }
};

// 呼ぶたびに進む時計。getTodayJson の中で 700ms、その後で 50ms 進める
async function venueLog(getTodayJsonResult) {
  let clock = T0;
  const lines = [];
  const res = await respondVenueHead(
    { method: "GET", url: "/api/page-head/v1/venue/2", headers: HOST },
    {
      getTodayJson: async () => {
        clock += 700;
        return getTodayJsonResult();
      },
      getT: async () => {
        const t = await getLocaleT("ja");
        return t;
      },
      now: () => {
        const v = clock;
        clock += 25;
        return v;
      },
      log: (f) => lines.push(f),
      loadedAt: T0 - 4000,
    },
  );
  return { res, lines };
}

await check("1. 200 の時、関数の中の時間を1行出す", async () => {
  const { res, lines } = await venueLog(() => structuredClone(TODAY));
  assert.equal(res.status, 200, res.body);
  assert.equal(lines.length, 1, JSON.stringify(lines));
  const [f] = lines;
  assert.deepEqual(Object.keys(f), ["page_head_fn", "venue", "status", "ms", "today_ms", "up_ms"]);
  assert.deepEqual([f.page_head_fn, f.venue, f.status, f.up_ms], ["venue", 2, 200, 4000]);
  assert.ok(f.today_ms >= 700, `today_ms が races/today を待った時間を含まない: ${f.today_ms}`);
  assert.ok(f.ms > f.today_ms, `ms が today_ms より長くない: ${f.ms} ${f.today_ms}`);
});

await check("2. 材料が取れない 503 の時も status 503 で出す", async () => {
  const { res, lines } = await venueLog(() => {
    throw new Error("races/today が HTTP 500");
  });
  assert.equal(res.status, 503);
  assert.equal(lines.length, 1, JSON.stringify(lines));
  assert.deepEqual([lines[0].page_head_fn, lines[0].status], ["venue", 503]);
  assert.ok(lines[0].today_ms >= 700, String(lines[0].today_ms));
});

await check("3. onLoad は取り直したときだけ ms・status・x-vercel-cache を受ける", async () => {
  let clock = T0;
  const loads = [];
  const source = createTodayRacesSource({
    now: () => clock,
    fetchImpl: async () => {
      clock += 900;
      return new Response(JSON.stringify(TODAY), { status: 200, headers: { "x-vercel-cache": "MISS" } });
    },
    onLoad: (f) => loads.push(f),
  });
  await source("https://www.boat-ai.jp");
  clock += 30_000;
  await source("https://www.boat-ai.jp"); // 60秒の内は使い回す
  assert.deepEqual(loads, [{ ms: 900, status: 200, cache: "MISS" }]);
  clock += 31_000;
  await source("https://www.boat-ai.jp");
  assert.equal(loads.length, 2, "60秒を過ぎて取り直したのに onLoad が呼ばれない");
});

await check("4. 取得が失敗したときも onLoad は status・cache を null で受ける", async () => {
  const loads = [];
  const source = createTodayRacesSource({
    fetchImpl: async () => {
      throw new Error("timeout");
    },
    onLoad: (f) => loads.push(f),
  });
  await assert.rejects(source("https://www.boat-ai.jp"));
  assert.equal(loads.length, 1);
  assert.deepEqual([loads[0].status, loads[0].cache], [null, null]);
});

if (failures > 0) {
  console.error(`\n${failures} 件の失敗`);
  process.exit(1);
}
console.log("\n会場の head の関数の時間のログ: 全て通った");
