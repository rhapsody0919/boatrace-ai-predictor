#!/usr/bin/env node
/**
 * レース詳細の今節タブが、SG と G2 の併催の節で、表示中の6艇が属する開催だけで順位・目安を出すこと（G3 の残2）を固定する。
 *
 * 守ること:
 * - 6艇全員が同じ開催の組（seriesBoards）に居れば、母集団・枠数をその組に差し替える。G2 は優勝戦の目安（6位）
 * - 両方の開催の選手が乗るレースは差し替えず、節全体のまま（jointGoal は null）
 * - 併催でない節（seriesBoards が null）は今までどおり
 * - 準優の枠数が決まらない組は節のページと同じ既定の18枠
 *
 * 使い方: node scripts/maintenance/verify-meet-tab-joint-series.js
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "OK  " : "NG  "}${name}${ok ? "" : `\n    期待 ${JSON.stringify(expected)}\n    実際 ${JSON.stringify(actual)}`}`);
}

// 今節タブの値の組み立て（.jsx）を Node で読めるよう束ねる
async function loadModel() {
  const out = await build({
    entryPoints: [path.join(here, "../../src/components/race/RaceMeetTabModel.jsx")],
    bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic",
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", out.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
  return mod.exports;
}

// 1走の行。boatNumber=1 の艇が finish 着
function run(racerId, raceNo, finish) {
  const ranks = {};
  const others = [2, 3, 4, 5, 6];
  for (let pos = 1; pos <= 6; pos++) ranks[`rank${pos}`] = pos === finish ? 1 : others.shift();
  return { racerId, playerName: `選手${racerId}`, raceId: `2026-11-27-08-${String(raceNo).padStart(2, "0")}`, raceStage: "予選", boatNumber: 1, ...ranks };
}

// SG 1〜30、G2 101〜120。各1走
const SG = Array.from({ length: 30 }, (_, i) => i + 1);
const G2 = Array.from({ length: 20 }, (_, i) => i + 101);
function boardOf(extra = {}) {
  const entries = [...SG, ...G2].map((id, i) => run(id, 1 + (i % 12), (i % 6) + 1));
  return {
    entries, semifinalSlots: 18, currentStage: "予選", notYetStartedRacerIds: [], meetEntrantIds: [...SG, ...G2],
    seriesBoards: [
      { key: "cc-sg", grade: "SG", goal: "semifinal", racerIds: SG, slots: null, prelimEndRaceId: null },
      { key: "cc-g2", grade: "G2", goal: "final", racerIds: G2, slots: 6, prelimEndRaceId: null },
    ],
    ...extra,
  };
}
const players = (ids) => ids.map((racerId, i) => ({ racerId, number: i + 1 }));
const RID = "2026-11-27-08-12";
const t = (k) => k;

const { buildMeetModel } = await loadModel();
const modelOf = (board, ids) => buildMeetModel({ board, sortedPlayers: players(ids), selectedPlayer: null, raceId: RID, t, records: [], isCancelled: false });

const g2 = modelOf(boardOf(), G2.slice(0, 6));
check("G2 の6艇: 優勝戦の目安", g2.jointGoal, "final");
check("G2 の6艇: 順位は G2 の20人の中", g2.rankedOnly.length, 20);
check("G2 の6艇: 目安は6位", g2.slots, 6);
check("G2 の6艇: 目安は G2 の6位の得点率", g2.border, g2.rankedOnly[5].rate);

const sg = modelOf(boardOf(), SG.slice(0, 6));
check("SG の6艇: 準優の目安", sg.jointGoal, "semifinal");
check("SG の6艇: 順位は SG の30人の中", sg.rankedOnly.length, 30);
check("SG の6艇: 枠数が決まらなければ既定の18", sg.slots, 18);

const mixed = modelOf(boardOf(), [...SG.slice(0, 3), ...G2.slice(0, 3)]);
check("両方が乗るレース: 差し替えない", mixed.jointGoal, null);
check("両方が乗るレース: 節全体の50人", mixed.rankedOnly.length, 50);

const plain = modelOf(boardOf({ seriesBoards: null }), G2.slice(0, 6));
check("併催でない節: 今までどおり", [plain.jointGoal, plain.rankedOnly.length, plain.slots], [null, 50, 18]);

if (failed > 0) {
  console.error(`verify-meet-tab-joint-series: NG ${failed}件`);
  process.exit(1);
}
console.log("verify-meet-tab-joint-series: OK");
