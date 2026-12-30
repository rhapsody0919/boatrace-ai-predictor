// レース詳細の束（ADR-0122）の読み一覧が素の Node で読み込め、読み以外と1日分の予想の RPC を呼ばないことを守る
import assert from "node:assert/strict";

process.env.VITE_SUPABASE_URL = "http://supabase.invalid";
process.env.VITE_SUPABASE_ANON_KEY = "anon-dummy";

const RACE = "2026-01-01-12-01";
let predictionsOk = true;
let raceResult = null;
const urls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  urls.push(`${init.method ?? "GET"} ${url}`);
  if (url.includes("/api/predictions/")) {
    const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, name: `p${n}`, grade: "A1", racerId: 4000 + n, motorNumber: n }));
    return new Response(JSON.stringify({ date: "2026-01-01", races: [{ raceId: RACE, players, result: raceResult }] }), {
      status: predictionsOk ? 200 : 500,
      headers: predictionsOk ? {} : { "x-sb-relay-upstream": "500" },
    });
  }
  return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
};
console.log = console.warn = console.error = () => {};
const out = (text) => process.stdout.write(`${text}\n`);

const { currentRequest, runBundleRequest } = await import("../../api/_lib/raceBundleContext.js");
const { loadRaceDetail, setRequestScope } = await import("../../api/_lib/raceBundleLoad.js");
setRequestScope(currentRequest);
const run = (raceId) =>
  runBundleRequest(
    { origin: "http://site.invalid", supabaseOrigin: "http://supabase.invalid", deadlineMs: 5000 },
    // 2本の束の読みを合わせて見る
    () => Promise.all(["first", "rest"].map((part) => loadRaceDetail(raceId, part))),
  );

const result = await run(RACE);
assert.equal(result.error, null, result.error?.message);
assert.deepEqual(result.refused, [], "読み以外を呼んだ");
assert.ok(result.reads.size > 20, `読みが少ない: ${result.reads.size}`);
assert.ok(!urls.some((u) => u.includes("get_predictions_by_date")), "1日分の予想の RPC を呼んだ");

// 結果の出たレースは結果側の読みを足し、下のタブの走の一覧は読まない
const asked = (name) => urls.some((u) => u.includes(name));
raceResult = { rank1: 1 };
urls.length = 0;
assert.equal((await run(RACE)).error, null);
assert.ok(asked("race_odds_final"), "確定オッズを読まない");
assert.ok(!asked("get_racer_scoped_race_rows"), "下のタブの走の一覧を読んだ");
raceResult = null;

const missing = await run("2026-01-01-12-02");
assert.equal(missing.error?.code, "RACE_NOT_FOUND");

predictionsOk = false;
urls.length = 0;
const down = await run("2026-01-02-12-01");
assert.equal(down.error?.code, "PREDICTIONS_FAILED");
assert.ok(!urls.some((u) => u.includes("get_predictions_by_date")), "予想の失敗で RPC に落ちた");

// 1本目は少なく、重い走の一覧を含まない
predictionsOk = true;
urls.length = 0;
await runBundleRequest(
  { origin: "http://site.invalid", supabaseOrigin: "http://supabase.invalid", deadlineMs: 5000 },
  () => loadRaceDetail(RACE, "first"),
);
assert.ok(asked("get_racer_front_taking_counts"), "1本目の読みが無い");
assert.ok(!asked("get_racer_scoped_race_rows"), "1本目が重い読みを待つ");

out(`OK: 束の読み一覧（読み ${result.reads.size} 本）`);
process.exit(0);
