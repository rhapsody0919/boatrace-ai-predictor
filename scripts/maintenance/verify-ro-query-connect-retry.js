/**
 * verify-ro-query-connect-retry.js - ro-query の接続の確立（client.connect）の回し直しの振る舞い。本番には繋がない。
 *
 * 確認すること:
 *   (a) 回し直すのは TLS の握手の途中の切断・ECONNRESET・Connection terminated unexpectedly だけ
 *   (b) 認証の失敗・権限の拒否・SQL のエラー（SQLSTATE）・名前の解決・接続の拒否・時間切れは回し直さない
 *   (c) 1〜2回の失敗は回し直して通る。試行ごとに新しい client を作り、失敗した client は end する
 *   (d) 3回とも落ちたら元の文に「接続を 3 回試した」を添えて落とす。回し直しの間隔は 0.5秒・1.5秒
 *   (e) 回し直さない失敗は1回で落とし、元のエラーをそのまま投げる
 */
import assert from "node:assert/strict";
import {
  CONNECT_RETRY_DELAYS_MS,
  connectWithRetry,
  isRetryableConnectError,
} from "../lib/roQuery.js";

const err = (message, code) => Object.assign(new Error(message), code ? { code } : {});

const RETRYABLE = [
  err("Client network socket disconnected before secure TLS connection was established", "ECONNRESET"),
  err("Client network socket disconnected before secure TLS connection was established"),
  err("read ECONNRESET", "ECONNRESET"),
  err("Connection terminated unexpectedly"),
];
const NOT_RETRYABLE = [
  err("password authentication failed for user \"claude_ro\"", "28P01"),
  err("permission denied for table races", "42501"),
  err("syntax error at or near \"SELEC\"", "42601"),
  err("(EAUTHQUERY) unsupported or invalid secret format"),
  err("getaddrinfo ENOTFOUND db.example.com", "ENOTFOUND"),
  err("connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED"),
  err("Connection terminated due to connection timeout"),
  err("timeout expired", "ETIMEDOUT"),
  // SQLSTATE が付いていれば、文が似ていても回し直さない
  err("Connection terminated unexpectedly", "57P01"),
];

for (const e of RETRYABLE) assert.equal(isRetryableConnectError(e), true, e.message);
for (const e of NOT_RETRYABLE) assert.equal(isRetryableConnectError(e), false, e.message);
assert.equal(isRetryableConnectError("Connection terminated unexpectedly"), false);
assert.equal(isRetryableConnectError(undefined), false);

/** 順に failures を投げ、尽きたら成功する偽の client の作り手 */
function fake(failures) {
  const made = [];
  const queue = [...failures];
  const create = () => {
    const c = { ended: false, connects: 0 };
    c.connect = async () => {
      c.connects++;
      const f = queue.shift();
      if (f) throw f;
    };
    c.end = async () => {
      c.ended = true;
    };
    made.push(c);
    return c;
  };
  return { create, made };
}
const sleeps = [];
const sleep = async (ms) => void sleeps.push(ms);

assert.deepEqual(CONNECT_RETRY_DELAYS_MS, [500, 1500]);

// (c) 1回・2回の失敗の後に通る
{
  const f = fake([RETRYABLE[0]]);
  sleeps.length = 0;
  const c = await connectWithRetry(f.create, { sleep });
  assert.equal(f.made.length, 2);
  assert.equal(c, f.made[1]);
  assert.equal(f.made[0].ended, true, "失敗した client は end する");
  assert.equal(f.made[1].ended, false);
  assert.deepEqual(sleeps, [500]);
}
{
  const f = fake([RETRYABLE[2], RETRYABLE[3]]);
  sleeps.length = 0;
  const c = await connectWithRetry(f.create, { sleep });
  assert.equal(c, f.made[2]);
  assert.deepEqual(sleeps, [500, 1500]);
}

// (d) 3回とも落ちる
{
  const f = fake([RETRYABLE[2], RETRYABLE[2], RETRYABLE[2], RETRYABLE[2]]);
  sleeps.length = 0;
  await assert.rejects(
    connectWithRetry(f.create, { sleep }),
    (e) => e.message === "read ECONNRESET（接続を 3 回試した）" && e.cause.message === "read ECONNRESET",
  );
  assert.equal(f.made.length, 3, "試行は3回まで");
  assert.ok(f.made.every((c) => c.ended));
  assert.deepEqual(sleeps, [500, 1500]);
}

// (e) 回し直さない失敗は1回で、元のエラーのまま
for (const e of NOT_RETRYABLE) {
  const f = fake([e]);
  sleeps.length = 0;
  await assert.rejects(connectWithRetry(f.create, { sleep }), (got) => got === e);
  assert.equal(f.made.length, 1, e.message);
  assert.deepEqual(sleeps, []);
}

// end の失敗が元のエラーを隠さない
{
  const e = err("password authentication failed", "28P01");
  const create = () => ({
    connect: async () => {
      throw e;
    },
    end: async () => {
      throw new Error("end failed");
    },
  });
  await assert.rejects(connectWithRetry(create, { sleep }), (got) => got === e);
}

console.log("verify-ro-query-connect-retry: OK");
