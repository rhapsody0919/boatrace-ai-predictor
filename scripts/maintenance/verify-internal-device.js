#!/usr/bin/env node
/**
 * 運営の端末の印（?internal=1）と、Direct 以外の PV の行が正しく動くことを検証する（GA4 の内部の閲覧の除外、2026-12-20）。
 * 崩れると、内部の端末が traffic_type 無しで送られ PV に混ざり続ける・印を置いていない端末が外れる・Direct の山を除いた比べが読めなくなる。
 */
import assert from "node:assert/strict";
import { INTERNAL_DEVICE_KEY, INTERNAL_TRAFFIC_TYPE, readInternalDevice } from "../../src/pure/internalDevice.js";
import { ga4DailyQueries, pvWeekLines } from "../lib/growth/ga4Daily.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

// 印: 付けなければ外さない・=1 で覚え次の読み込み（クエリ無し）でも残る・=0 で忘れる
const s = memory();
assert.equal(readInternalDevice("", s), false, "印が無い端末は内部にしない");
assert.equal(readInternalDevice("?internal=1", s), true);
assert.equal(readInternalDevice("?other=1", s), true, "クエリが無くても覚えている");
assert.equal(readInternalDevice("?internal=0", s), false);
assert.equal(readInternalDevice("", s), false, "=0 で忘れる");
assert.equal(readInternalDevice("?internal=yes", s), false, "1 以外では置かない");
assert.equal(s.getItem(INTERNAL_DEVICE_KEY), null);
assert.match(INTERNAL_DEVICE_KEY, /^boatai-user:/, "キャッシュの全削除で消えない名前空間");
assert.notEqual(INTERNAL_TRAFFIC_TYPE, "internal", "IP 条件の既存のフィルタの値と分ける");

// 保存が使えない環境では、その読み込みの URL の指定だけで判定する
const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); } };
assert.equal(readInternalDevice("?internal=1", broken), true);
assert.equal(readInternalDevice("", broken), false);

// Direct 以外の PV と Direct の PV の行（山は Direct に入るので、閾値なしで除いた比べになる）
const days = (n) => Array.from({ length: n }, (_, i) => new Date(Date.parse("2026-11-18T00:00:00Z") + i * 86400000).toISOString().slice(0, 10).replaceAll("-", ""));
const series = Object.fromEntries(ga4DailyQueries("h").map((q) => [q.name, []]));
series.pv_total = days(7).flatMap((d) => [
  { date: d, sessionDefaultChannelGroup: "Organic Search", screenPageViews: 10 },
  { date: d, sessionDefaultChannelGroup: "Direct", screenPageViews: d === "20261120" ? 500 : 5 },
]);
const lines = pvWeekLines({ meta: { from: "2026-11-18", to: "2026-11-24", ga4_timezone: null }, series }, []).join("\n");
assert.match(lines, /- Direct 以外のチャネルの PV[^:]*: 70（/, lines);
assert.match(lines, /- Direct の PV: 530（/, lines);
assert.match(lines, /- 全体 PV: 600（/, lines);

console.log("verify-internal-device: ok");
