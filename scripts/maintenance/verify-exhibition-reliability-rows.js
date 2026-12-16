#!/usr/bin/env node
/**
 * 直前情報の「展示と本番の合い方」3行（src/components/race/exhibitionReliabilityRows.jsx）と、表示中のレースより前の走だけを数える
 * reliabilityViewOf（src/pure/exhibitionReliability.js）の振る舞いを守る。DB 接続は不要。
 *
 * 守ること:
 *   - そのレース自身と後日の走は数えない（結果が分かる前の判定に後の値を使わない）
 *   - 母数が足りない側は率でなく「—」と走数、取得失敗は「取得できません」（「走なし」に化けさせない）、取得中は骨組み
 *   - 行は上位・下位・STの3行で、金枠・色（best/tiers）を持たない。入口（tab）は上位の行だけ
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { reliabilityViewOf } from "../../src/pure/exhibitionReliability.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = await build({
  entryPoints: [path.join(here, "../../src/components/race/exhibitionReliabilityRows.jsx")],
  bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic",
});
const mod = { exports: {} };
new Function("require", "module", "exports", out.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { buildReliabilityRows } = mod.exports;

const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push(`${name}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`);
};

// 走を作る: 上位の走 n 本のうち in3 本が3着以内、下位も同様。ST は本番が展示より 0.02 遅い
const runs = (idPrefix, tier, n, in3) =>
  Array.from({ length: n }, (_, i) => ({
    raceId: `${idPrefix}${String(i).padStart(2, "0")}`,
    exhibitionRank: tier === "upper" ? 1 : 6,
    finishRank: i < in3 ? 2 : 5,
    finishMark: null,
    exhibitionSt: 0.1,
    startTiming: 0.12,
  }));

const past = [...runs("20260101-", "upper", 20, 14), ...runs("20260201-", "lower", 20, 6)];
const view = reliabilityViewOf(past, "20260301-x");
check("上位の率", view.tiers.upper.rate, 14 / 20);
check("下位の率", view.tiers.lower.rate, 6 / 20);
check("STの符号つき平均（本番が遅め）", Math.round(view.st.meanSigned * 100), 2);

const withFuture = [...past, ...runs("20260401-", "upper", 20, 20)];
check("表示中のレースより後の走は数えない", reliabilityViewOf(withFuture, "20260301-x").tiers.upper.n, 20);
check("そのレース自身は数えない", reliabilityViewOf([{ ...past[0], raceId: "20260301-x" }], "20260301-x").tiers.upper.n, 0);

const t = (k, v) => `${k}${v ? JSON.stringify(v) : ""}`;
const players = [{ number: 1, racerId: 10 }, { number: 2, racerId: 11 }, { number: 3, racerId: null }];
const html = (node) => renderToStaticMarkup(createElement("div", null, node));
const rowsOf = (runsByRacer) => buildReliabilityRows({ t, raceId: "20260301-x", sortedPlayers: players, runsByRacer });

const rows = rowsOf(new Map([[10, past], [11, runs("20260101-", "upper", 5, 2)]]));
check("3行", rows.map((r) => r.key), ["exReliabilityUpper", "exReliabilityLower", "exStGap"]);
check("入口（行見出しのリンク）は置かない（推移の図に着順の点が付くまで）", rows.map((r) => r.tab), [null, null, null]);
check("金枠・順位の印を持たない", rows.map((r) => [r.best, r.tiers]), [[null, undefined], [null, undefined], [null, undefined]]);
check("率と◯/◯走", html(rows[0].render(players[0])).includes("70%") && html(rows[0].render(players[0])).includes("14"), true);
check("母数不足は—と走数", html(rows[0].render(players[1])).includes("—") && html(rows[0].render(players[1])).includes("reliabilityRunsOnly"), true);
check("選手が特定できない艇は—", rows[0].render(players[2]), "—");
check("取得失敗は取得できませんと書く", html(rowsOf(null)[0].render(players[0])).includes("reliabilityFailed"), true);
check("取得中は骨組み", html(rowsOf(undefined)[0].render(players[0])).includes("drt-skeleton"), true);
check("選手が1人も特定できなければ行を出さない", buildReliabilityRows({ t, raceId: "x", sortedPlayers: [{ number: 1, racerId: null }], runsByRacer: new Map() }), []);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("OK: 展示と本番の合い方の3行と、前の走だけを数える線");
