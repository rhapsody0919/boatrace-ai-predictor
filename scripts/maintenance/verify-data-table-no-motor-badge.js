#!/usr/bin/env node
/**
 * データ出走表のモーター2連率の行に「機力↑／機力↓」の札（判定の言葉と緑・赤）を出さないことを守る（R-17、オーナー 12/8 決定）
 *
 * 前は当日のレースで機力指数（power_index）が0でない艇に、モーターの詳細へのリンクの札を出していた（BOA-265）。
 * plan.md §14 の判定語・偶然の幅を見ない色に当たるので外した。値と「公式」の札は今までどおり出す。
 * DB 接続は不要。使い方: node scripts/maintenance/verify-data-table-no-motor-badge.js
 */
import { register } from "node:module";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// .jsx を読めるように、renderJsx の module hooks（.jsx の変換・CSS の差し替え）を登録する
register(new URL("../lib/renderJsx.js", import.meta.url));
const { renderToStaticMarkup } = await import("react-dom/server");
const { MemoryRouter } = await import("react-router-dom");
const { createElement } = await import("react");
const { buildRowContext, buildMotorRow } = await import(
  new URL("../../src/components/race/raceIndicatorsRowDefs.jsx", import.meta.url).href
);

const t = (k) => k;
const players = [1, 2, 3].map((n) => ({ number: n, motor2Rate: String(30 + n) }));
// 当日の自社の値（機力指数が +・−・0 の3艇）
const own = (n, rate, powerIndex) => ({
  boat_number: n, rate_source: "recalc", motor_2rate: rate, official_2rate: 30 + n,
  sample_count: 20, motor_number: 10 + n, power_index: powerIndex,
});
// 前の呼び出しの形（motorDeepLink を渡す）でも札を出さない
const c = buildRowContext({
  t, players, analysis: { motor: [own(1, 52.1, 4.2), own(2, 33, -3.1), own(3, 40, 0)] }, pending: {},
  motorDeepLink: (m) => `/winning-technique?tab=motor&motor=${m}`,
});
const r = buildMotorRow(c)[0];
const cells = players.map((p) => {
  const v = r.render(p);
  return typeof v === "string" ? v : renderToStaticMarkup(createElement(MemoryRouter, null, v));
});

check("機力指数が + の艇（1号艇）にも札を出さない", !cells[0].includes("motorBadge") && !cells[0].includes("<a"));
check("機力指数が − の艇（2号艇）にも札を出さない", !cells[1].includes("motorBadge") && !cells[1].includes("<a"));
check("緑・赤の札の class を出さない", cells.every((x) => !x.includes("drt-motor-badge")));
check("値は今までどおり出す", cells[0].includes("52.1") && cells[1].includes("33.0") && cells[2].includes("40.0"));

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nデータ出走表のモーターの行に機力の札が無い: すべて OK");
