#!/usr/bin/env node
/**
 * データ出走表の「級別・勝率」のセルで、級の札（RacerGradeBadge）の字の大きさを入れ物（.drt-grade）に合わせることの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級の札は共通の部品に揃える」、部品は #3771）:
 *   - .drt-grade .racer-grade-badge は font-size: inherit（1280px 以上で .drt-grade を 13px にする決まり
 *     （RaceDetailPage.css、e2e/race-detail-wide-screen.spec.js）を札にも効かせる）
 *   - .drt-grade は札と F・L の印を並べ、入らない幅では折り返す（その艇の列だけ広がらない）
 */
import { readFileSync } from "node:fs";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const css = readFileSync(new URL("../../src/components/race/DataRaceTable.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);
const rule = (selector) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";

check("札の字の大きさは .drt-grade に合わせる（font-size: inherit）", /font-size:\s*inherit/.test(rule(".drt-grade .racer-grade-badge")));
const grade = rule(".drt-grade");
check(
  ".drt-grade は札と印を横に並べ、入らない幅では折り返す（inline-flex・flex-wrap: wrap）",
  /display:\s*inline-flex/.test(grade) && /flex-wrap:\s*wrap/.test(grade),
);

// 禁じる形: .drt-grade を折り返さない（nowrap）と、F・L の印がある艇の列だけ広がり6艇の幅がそろわない
const NOWRAP_EXAMPLE = ".drt-grade{white-space:nowrap}";
const gradeRules = [...css.matchAll(/(?:^|\})\s*\.drt-grade\s*\{([^}]*)\}/g)].map((m) => m[1]);
check(
  `.drt-grade のどの規則も折り返しを止めない（${NOWRAP_EXAMPLE} の形を置かない）`,
  gradeRules.length > 0 && gradeRules.every((body) => !/white-space:\s*nowrap/.test(body)),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nデータ出走表の級の札の大きさと並び: すべて OK");
