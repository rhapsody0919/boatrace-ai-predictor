// 展示1位の前集計の歯止めが今日の線（until）で数え、夜に翌日の出走表が races・race_entries に入っても止まらないことを守る（#4029 と同じ線）
//   - races・race_facts は race_date <= today、race_entries・run_facts は race_id < `${today}-99` で数える
//   - 今日までが埋まっていなければ今までどおり throw する
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchExhibitionTopInputsFromFacts } from "../lib/exhibitionTopFacts.js";

const TODAY = "2026-12-02";
// 今日までの行は facts と古い表で同じ数、翌日の行は古い表（races・race_entries）にだけある
const ROWS = {
  races: [{ race_date: "2026-12-02", race_id: "2026-12-02-01-01" }, { race_date: "2026-12-03", race_id: "2026-12-03-01-01" }],
  race_facts: [{ race_date: "2026-12-02", race_id: "2026-12-02-01-01" }],
  race_entries: [{ race_id: "2026-12-02-01-01" }, { race_id: "2026-12-03-01-01" }],
  run_facts: [{ race_id: "2026-12-02-01-01" }],
};

function fakeClient(rows) {
  const calls = [];
  return {
    calls,
    from(table) {
      const preds = [];
      let head = false;
      const q = {
        select(_c, opts) { head = Boolean(opts?.head); return q; },
        gte(col, v) { preds.push((r) => r[col] >= v); calls.push([table, "gte", col, v]); return q; },
        lte(col, v) { preds.push((r) => r[col] <= v); calls.push([table, "lte", col, v]); return q; },
        lt(col, v) { preds.push((r) => r[col] < v); calls.push([table, "lt", col, v]); return q; },
        eq() { return q; }, or() { return q; }, not() { return q; }, order() { return q; }, range() { return q; },
        then(res, rej) {
          const hit = (rows[table] ?? []).filter((r) => preds.every((p) => p(r)));
          return Promise.resolve(head ? { count: hit.length, error: null } : { data: [], error: null }).then(res, rej);
        },
      };
      return q;
    },
  };
}

test("今日の線を渡せば、翌日の出走表が入っていても止まらずに読む", async () => {
  const c = fakeClient(ROWS);
  await fetchExhibitionTopInputsFromFacts(c, "2026-09-03", TODAY);
  assert.ok(c.calls.some((x) => x[0] === "races" && x[1] === "lte" && x[3] === TODAY));
  assert.ok(c.calls.some((x) => x[0] === "race_entries" && x[1] === "lt" && x[3] === `${TODAY}-99`));
});

test("線を渡さなければ翌日の行で止まる（今日の線が効いていることの裏）", async () => {
  await assert.rejects(fetchExhibitionTopInputsFromFacts(fakeClient(ROWS), "2026-09-03"), /窓を埋めていない/);
});

test("今日までが埋まっていなければ、線を渡しても止まる", async () => {
  await assert.rejects(
    fetchExhibitionTopInputsFromFacts(fakeClient({ ...ROWS, run_facts: [] }), "2026-09-03", TODAY),
    /run_facts が窓を埋めていない/,
  );
});
