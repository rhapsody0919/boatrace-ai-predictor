// get_racer_runs の冷えた1回目が 3 秒の打ち切り（57014）で落ちたとき、1回だけ取り直し、それ以外は取り直さず投げることを守る（ADR-0113 の追記・db-draft の U）。
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { retryOnStatementTimeout, isStatementTimeout } from "../../src/pure/retryOnStatementTimeout.js";

const timeout = () => Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
const denied = () => Object.assign(new Error("permission denied"), { code: "42501" });

/** 呼ばれた回数を数え、呼び出しごとに results の次を返す（Error なら投げる） */
function sequence(results) {
  let calls = 0;
  const fn = async () => {
    const r = results[calls++];
    if (r instanceof Error) throw r;
    return r;
  };
  return { fn, calls: () => calls };
}

test("初回が成功なら取り直さない", async () => {
  const s = sequence(["ok"]);
  assert.equal(await retryOnStatementTimeout(s.fn), "ok");
  assert.equal(s.calls(), 1);
});

test("初回が 57014 なら1回取り直して、2回目の値を返す", async () => {
  const s = sequence([timeout(), "ok2"]);
  assert.equal(await retryOnStatementTimeout(s.fn), "ok2");
  assert.equal(s.calls(), 2);
});

test("2回目も 57014 なら投げる（3回目は呼ばない）", async () => {
  const s = sequence([timeout(), timeout(), "ok3"]);
  await assert.rejects(() => retryOnStatementTimeout(s.fn), (e) => e.code === "57014");
  assert.equal(s.calls(), 2);
});

test("57014 以外のコードは取り直さずそのまま投げる", async () => {
  const s = sequence([denied(), "ok"]);
  await assert.rejects(() => retryOnStatementTimeout(s.fn), (e) => e.code === "42501");
  assert.equal(s.calls(), 1);
});

test("コードの無い失敗・文字だけの例外は取り直さない", async () => {
  const s = sequence([new Error("network"), "ok"]);
  await assert.rejects(() => retryOnStatementTimeout(s.fn), /network/);
  assert.equal(s.calls(), 1);
  assert.equal(isStatementTimeout("57014"), false);
  assert.equal(isStatementTimeout(null), false);
  assert.equal(isStatementTimeout({ code: 57014 }), false);
});
