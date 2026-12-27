/**
 * 直前情報のページの札（安定板使用）が race_conditions.race_labels に足され、既にある札を消さず、読めない時は書かないことを守る
 *
 * 安定板の使用は当日の風と波で決まり、発走60分前の出走表（race_labels の元）には札が無いことがある。
 * 展示の取得（runForRaces）が同じページの札を足す。DB にも取得先にも接続しない（メモリ上の偽のクライアントと fixtures）。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { runForRaces } from "../lib/exhibitionRunForRaces.js";

const fixture = (name) =>
  fs.readFileSync(
    new URL(`../lib/__fixtures__/beforeinfo/${name}`, import.meta.url),
    "utf8",
  );
const STABILIZER = fixture("beforeinfo-2026-09-21-10-04-stabilizer-1200m.html");
const NO_LABEL = STABILIZER.replace(/<span class="label2[^<]*<\/span>/g, "");
assert.notEqual(NO_LABEL, STABILIZER);

const RACE_ID = "2026-09-21-10-04";
const RACE = { race_id: RACE_ID, venue_code: 10, race_number: 4 };

/** race_conditions の1行だけを持つ偽のクライアント。他の表は空で、書き込みは成功する */
function createClient({ labels, failLabelRead = false }) {
  const rows = [{ race_id: RACE_ID, race_labels: labels }];
  const writes = [];
  const from = (table) => {
    let cols = "";
    let upserted = null;
    const run = () => {
      if (table !== "race_conditions") return { data: [], error: null };
      if (upserted) {
        writes.push(...upserted);
        for (const r of upserted) Object.assign(rows[0], r);
        return { data: null, error: null };
      }
      // 列の有無の確認（limit(0)）ではなく、札の読み取りだけを失敗させる
      if (failLabelRead && cols.startsWith("race_id")) {
        return { data: null, error: { message: "boom" } };
      }
      return { data: rows.map((r) => ({ ...r })), error: null };
    };
    const chain = {
      select: (c) => ((cols = c), chain),
      in: () => chain,
      not: () => chain,
      limit: () => chain,
      upsert: (payload) => ((upserted = payload), chain),
      then: (res, rej) => Promise.resolve(run()).then(res, rej),
    };
    return chain;
  };
  return { from, rows, writes };
}

async function run(html, clientOptions, { mode = "live" } = {}) {
  const client = createClient(clientOptions);
  const [result] = await runForRaces([RACE], {
    date: "2026-09-21",
    mode,
    client,
    schedule: [],
    updateWeather: false,
    weightOnly: true,
    fetchFn: async () => new Response(html),
  });
  assert.notEqual(result.outcome, "error", result.error);
  return client;
}

const labelsAfter = async (...args) => (await run(...args)).rows[0].race_labels;

assert.deepEqual(await labelsAfter(STABILIZER, { labels: [] }), [
  "安定板使用",
]);
assert.deepEqual(await labelsAfter(STABILIZER, { labels: null }), [
  "安定板使用",
]);
assert.deepEqual(await labelsAfter(STABILIZER, { labels: ["進入固定"] }), [
  "進入固定",
  "安定板使用",
]);

// 取り直しで二重にならず、書き込みもしない
const again = await run(STABILIZER, { labels: ["安定板使用"] });
assert.equal(again.writes.length, 0);

// ページに札が無い時は、既にある札も NULL（未取得）も変えない
assert.deepEqual(await labelsAfter(NO_LABEL, { labels: ["進入固定"] }), [
  "進入固定",
]);
assert.equal(await labelsAfter(NO_LABEL, { labels: null }), null);

// 既存の札を読めない時は書かない（進入固定を消さない）。shadow は書かない
const unread = await run(STABILIZER, {
  labels: ["進入固定"],
  failLabelRead: true,
});
assert.equal(unread.writes.length, 0);
const shadow = await run(STABILIZER, { labels: [] }, { mode: "shadow" });
assert.equal(shadow.writes.length, 0);

console.log("✅ verify-race-labels-from-beforeinfo: すべて成功");
