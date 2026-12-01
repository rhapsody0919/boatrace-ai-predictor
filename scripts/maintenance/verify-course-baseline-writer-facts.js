// ST・逃げの基準の書き手が facts 版の関数（219）を呼び、呼ぶ前に本体の期間（2025-12-03〜今日）の race_facts・run_facts の埋まりを確かめ、欠けなら呼ばずに止まることを守る（db-draft course-baseline-facts「書き手の切り替え」）
//   - 呼ぶのは compute_st_course_baseline_facts・compute_nige_second_by_course_facts。書き手に古い関数の名が残らない
//   - races・race_facts（race_date）と race_entries・run_facts（race_id）の件数を、窓の始めと今日の線で数えてから呼ぶ
//   - 今日より先の日の races（夜に入る翌日の出走表）は数えない。facts の欠けは throw し、関数を呼ばない
//   - 関数の失敗・0行は throw
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readCourseBaselines, ST_BASELINE_FN, NIGE_BASELINE_FN } from "../lib/courseBaselineFacts.js";

const TODAY = "2026-12-02";
const day = (d, n = 1) => Array.from({ length: n }, (_, i) => ({ race_id: `${d}-01-${String(i + 1).padStart(2, "0")}`, race_date: d }));
const boats = (races) => races.flatMap((r) => [1, 2, 3, 4, 5, 6].map((b) => ({ ...r, boat_number: b })));

/** 件数の問い合わせは行に条件を当てて数え、rpc は渡した答えを返す。呼びの順と条件を記録する */
function fakeClient(tables, rpcAnswers = {}) {
  const calls = [];
  const ops = { gte: (a, b) => a >= b, lte: (a, b) => a <= b, lt: (a, b) => a < b };
  const query = (table, conds = []) => {
    const q = {
      then: (ok, ng) => {
        calls.push({ table, conds });
        const rows = (tables[table] ?? []).filter((r) => conds.every(([op, col, v]) => ops[op](r[col], v)));
        return Promise.resolve({ count: rows.length, data: null, error: null }).then(ok, ng);
      },
    };
    for (const op of Object.keys(ops)) q[op] = (col, v) => query(table, [...conds, [op, col, v]]);
    return q;
  };
  return {
    calls,
    from: (table) => ({
      select: (cols, opt) => {
        assert.deepEqual(opt, { count: "exact", head: true }, "件数だけを問う");
        return query(table);
      },
    }),
    rpc: async (fn) => {
      calls.push({ rpc: fn });
      return rpcAnswers[fn] ?? { data: [{ ok: 1 }], error: null };
    },
  };
}

const filled = () => {
  const races = [...day("2025-12-03"), ...day("2026-12-01", 2), ...day(TODAY, 2)];
  return { races, race_facts: races, race_entries: boats(races), run_facts: boats(races) };
};

test("埋まっていれば、4つの件数を今日の線で数えてから facts 版の2本を呼ぶ", async () => {
  const c = fakeClient(filled());
  await readCourseBaselines(c, TODAY);
  assert.deepEqual(c.calls.map((x) => x.rpc ?? x.table), ["races", "race_facts", "race_entries", "run_facts", ST_BASELINE_FN, NIGE_BASELINE_FN]);
  assert.equal(ST_BASELINE_FN, "compute_st_course_baseline_facts");
  assert.equal(NIGE_BASELINE_FN, "compute_nige_second_by_course_facts");
  for (const t of ["races", "race_facts"]) {
    assert.deepEqual(c.calls.find((x) => x.table === t).conds, [["gte", "race_date", "2025-12-03"], ["lte", "race_date", TODAY]]);
  }
  for (const t of ["race_entries", "run_facts"]) {
    assert.deepEqual(c.calls.find((x) => x.table === t).conds, [["gte", "race_id", "2025-12-03"], ["lt", "race_id", `${TODAY}-99`]]);
  }
});

test("今日より先の日の races（夜に入る翌日の出走表）は数えない", async () => {
  const t = filled();
  t.races = [...t.races, ...day("2026-12-03", 12)];
  t.race_entries = [...t.race_entries, ...boats(day("2026-12-03", 12))];
  const c = fakeClient(t);
  await readCourseBaselines(c, TODAY);
  assert.ok(c.calls.some((x) => x.rpc === ST_BASELINE_FN));
});

test("race_facts が欠けていれば止まり、関数を呼ばない", async () => {
  const t = filled();
  t.race_facts = t.race_facts.slice(1);
  const c = fakeClient(t);
  await assert.rejects(readCourseBaselines(c, TODAY), /race_facts が窓を埋めていない/);
  assert.ok(!c.calls.some((x) => x.rpc));
});

test("run_facts だけが欠けていても止まり、関数を呼ばない", async () => {
  const t = filled();
  t.run_facts = t.run_facts.slice(6);
  const c = fakeClient(t);
  await assert.rejects(readCourseBaselines(c, TODAY), /run_facts が窓を埋めていない/);
  assert.ok(!c.calls.some((x) => x.rpc));
});

test("関数の失敗・0行は throw", async () => {
  await assert.rejects(readCourseBaselines(fakeClient(filled(), { [ST_BASELINE_FN]: { data: [], error: null } }), TODAY), /0行/);
  await assert.rejects(
    readCourseBaselines(fakeClient(filled(), { [NIGE_BASELINE_FN]: { data: null, error: { message: "boom" } } }), TODAY),
    /compute_nige_second_by_course_facts の実行に失敗/,
  );
});

test("書き手は readCourseBaselines を使い、古い関数の名を呼ばない", () => {
  const src = readFileSync(new URL("../daily/update-course-baseline-stats.js", import.meta.url), "utf8");
  assert.match(src, /readCourseBaselines\(supabase, today\)/);
  assert.doesNotMatch(src, /rpc\(|["'`]compute_(st_course_baseline|nige_second_by_course)["'`]/);
});
