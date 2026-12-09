/**
 * 朝のバッチの dispatcher が quiet_on_failure="true" を 07:10 の枠（07:00〜07:30 JST）だけに渡すこと（07:40・09:40・13:40 は渡さない）を守る。
 * DB・GitHub には繋がない（偽の fetch）。関数を import して呼ぶ。
 */
import {
  createAnalogyDispatchRun,
  morningInputs,
} from "../lib/analogyDispatch.js";

let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(
    `${ok ? "✅" : "❌"} ${label}${ok || !detail ? "" : `\n   ${detail}`}`,
  );
  if (!ok) failures++;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const at = (hhmm) => new Date(`2026-12-09T${hhmm}:00+09:00`);

const QUIET = { quiet_on_failure: "true" };
const cases = [
  ["06:59", {}],
  ["07:00", QUIET],
  ["07:10", QUIET],
  ["07:29", QUIET],
  ["07:30", {}],
  ["07:40", {}],
  ["09:40", {}],
  ["13:40", {}],
];
for (const [t, want] of cases) {
  const got = morningInputs(at(t));
  check(
    same(got, want),
    `morningInputs(${t}) = ${JSON.stringify(want)}`,
    JSON.stringify(got),
  );
}

// 起動の本体が、枠に応じた inputs を dispatch の本文に載せる
const dispatchBody = async (target, t) => {
  const calls = [];
  const run = createAnalogyDispatchRun(target, {
    fetchImpl: async (url, init) => {
      calls.push(init);
      return { ok: true, status: 204, text: async () => "" };
    },
    env: { GITHUB_ACTIONS_DISPATCH_TOKEN: "t" },
  });
  const r = await run({ now: () => at(t), client: null, mode: "live" });
  return { r, body: calls[0] ? JSON.parse(calls[0].body) : null };
};
for (const [t, want] of [
  ["07:10", QUIET],
  ["07:40", {}],
  ["09:40", {}],
  ["13:40", {}],
]) {
  const { r, body } = await dispatchBody("v16_morning", t);
  check(
    r.report?.dispatched === true &&
      same(body?.inputs, want) &&
      body?.ref === "master",
    `${t} の起動の inputs は ${JSON.stringify(want)}`,
    JSON.stringify({ r, body }),
  );
}

// 朝のバッチ以外は inputs が変わらない
{
  const { body } = await dispatchBody("in_caution_nightly", "07:10");
  check(same(body?.inputs, {}), "朝のバッチ以外は inputs を足さない");
}

if (failures) {
  console.error(`\n${failures} 件失敗`);
  process.exit(1);
}
console.log("\nOK");
