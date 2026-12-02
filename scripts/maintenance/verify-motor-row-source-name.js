#!/usr/bin/env node
/**
 * データ出走表のモーター2連率の行は、値の出所（自社の過去90日／公式の節の時点）と名前・「?」・札を同じ所から出すことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §1.2 の1・§1.3・§7 の1）。前は名前が「（過去90日）」で固定で、
 * 終わったレース（自社の再計算をしない）・自社の値が取れない艇では公式の値を同じ名前で出していた。
 *   - 全艇が公式の値なら名前は rowMotorOfficial、「?」は motorOfficial、狭い幅の札は「公式」
 *   - 自社の値の行で、窓の走が0で公式の値に落ちた艇は、値の下に「公式」と書き、最良（金の枠）から外す
 *   - 取得中は名前を自社のままにし、値は骨組み（公式の値を出してから名前ごと入れ替えない）
 *   - 値そのものは変えない。AI 用のコピーの名前も同じに出し分ける
 * DB 接続は不要。使い方: node scripts/maintenance/verify-motor-row-source-name.js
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
const { buildRowContext, buildMotorRow } = await import(
  new URL("../../src/components/race/raceIndicatorsRowDefs.jsx", import.meta.url).href
);
const { buildMotorRow: buildAiMotorRow } = await import(
  new URL("../../src/hooks/useAiCopyTextRows.js", import.meta.url).href
);

const t = (k) => k;
const players = [1, 2, 3].map((n) => ({ number: n, motor2Rate: String(30 + n) }));
const official = (n, rate) => ({ boat_number: n, rate_source: "official", motor_2rate: rate, official_2rate: rate, motor_number: 10 + n });
const own = (n, rate, samples) => ({ boat_number: n, rate_source: "recalc", motor_2rate: rate, official_2rate: 30 + n, sample_count: samples, motor_number: 10 + n });

const row = (motor, pending = {}) => {
  const c = buildRowContext({ t, players, analysis: { motor }, pending });
  const r = buildMotorRow(c)[0];
  const cells = players.map((p) => {
    const v = r.render(p);
    return typeof v === "string" ? v : renderToStaticMarkup(v);
  });
  return { ...r, cells };
};

// 終わったレース: 全艇が公式
const past = row([official(1, 31), official(2, 45.5), official(3, 33)]);
check("全艇が公式の値なら名前は公式（rowMotorOfficial）", past.label === "dataTable.rowMotorOfficial");
check("全艇が公式の値なら「?」は motorOfficial", past.hintKey === "motorOfficial");
check("全艇が公式の値なら狭い幅の札は「公式」", past.note === "dataTable.periodOfficial" && past.noteNarrowOnly === true);
check("全艇が公式の値なら値の下に「公式」を重ねない（名前で分かる）", past.cells.every((c) => !c.includes("drt-sub")));
check("公式の行の値は今までどおり", past.cells[1].includes("45.5"));
check("公式の行の最良は2号艇", [...past.best].join() === "2");

// 当日: 自社の値と、窓の走0で公式に落ちた艇が混ざる
const mixed = row([own(1, 52.1, 20), own(2, 33, 0), own(3, 40, 12)]);
check("自社の値がある行の名前は rowMotor（過去90日）", mixed.label === "dataTable.rowMotor" && mixed.hintKey === undefined);
check("公式に落ちた艇（2号艇）だけ値の下に「公式」", mixed.cells[1].includes('<span class="drt-sub">dataTable.periodOfficial</span>') && !mixed.cells[0].includes("drt-sub") && !mixed.cells[2].includes("drt-sub"));
check("公式に落ちた艇は最良から外す（自社の値の中の最良は1号艇）", [...mixed.best].join() === "1");
check("札は今までどおり（DataRaceTable の過去90日に任せる）", mixed.note === null);

// 取得中: 名前は自社のまま、値は骨組み
const loading = row(null, { motor: true });
check("取得中は名前を自社のまま", loading.label === "dataTable.rowMotor");
check("取得中は値を出さず骨組み", loading.cells.every((c) => c.includes("drt-skeleton")) && loading.best.size === 0);

// 取得に失敗・行が無い: 全艇が出走表の公式の値
const failedFetch = row(null);
check("取れないときは名前も公式", failedFetch.label === "dataTable.rowMotorOfficial");

// 未使用の新モーターの注記は今までどおり、名前は公式
const unused = row([{ ...official(1, 0), race_count: 0 }, official(2, 40), official(3, 35)]);
check("未使用の新モーターの注記は残す", unused.note === "dataTable.motorUnusedNote" && unused.noteNarrowOnly === false);

// AI 用のコピー
const ai = (motor) => buildAiMotorRow(t, { players, analysis: { motor } }).label;
check("AI 用のコピー: 全艇が公式なら公式の名前", ai([official(1, 31), official(2, 45), official(3, 33)]) === "dataTable.rowMotorOfficial");
check("AI 用のコピー: 自社の値があれば過去90日の名前", ai([own(1, 52, 20), own(2, 33, 0), own(3, 40, 12)]) === "dataTable.rowMotor");

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\nモーター2連率の行の出所と名前: すべて OK");
