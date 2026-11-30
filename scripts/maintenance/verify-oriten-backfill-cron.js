// vercel.json のオリジナル展示の過去分の cron が、5分ごと・UTC 14〜20時（JST 23:00〜05:55）の窓だけで、入口のファイルがあること
/**
 * docs/design/past-data-backfill/oriten-backfill.md §5・§8（人が足す行）。夜の窓の外に起動を足すと、定時のオリジナル展示の取得と
 * 同じホストに重なる。ジョブ自身も窓（JST 23:00〜05:30）の外は取らないが、起動の数と関数の時間（費用）はこの行で決まる。
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
const rows = (vercel.crons ?? []).filter((c) => c.path === "/api/cron/boatcast-oriten-backfill");
assert.equal(rows.length, 1, "過去分の cron は1行");
assert.equal(rows[0].schedule, "*/5 14-20 * * *", "5分ごと・UTC 14〜20時（JST 23:00〜05:55）");
assert.ok(existsSync(new URL("../../api/cron/boatcast-oriten-backfill.js", import.meta.url)), "入口のファイルがある");
console.log("OK: オリジナル展示の過去分の cron は夜の窓だけ（*/5 14-20 * * *）");
