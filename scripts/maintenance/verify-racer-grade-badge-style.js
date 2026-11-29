#!/usr/bin/env node
/**
 * 選手の級の札（RacerGradeBadge）の見た目が、オーナー承認の形（A級は金・B級は灰、塗るのは A1 だけ）で、ダークでも白い札にならないことの検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-11-29「級ごとの色が良い」「級の札の見た目はそれで良い」）:
 *   - 4つの級（a1・a2・b1・b2）にそれぞれ規則がある
 *   - 色は意味トークン（--brand-accent-primary・--text-*・--surface-*）だけ。生の灰 --color-gray-* は
 *     ダークで切り替わらず白い札になるので使わない
 *   - 不透明に塗るのは A1 だけ（金の地に、ページ背景の色の字）。B1 は字の色を薄く混ぜた地だけ
 *   - A級は金（--brand-accent-primary）、B級は灰（--text-secondary）の字
 *   - 枠は box-shadow の内側の線（border にすると級によって札の大きさが変わる）
 * 字のコントラスト（ページ背景 × 金・補助テキスト）は check-token-contrast.js が見る。
 */
import { readFileSync } from "node:fs";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const css = readFileSync(
  new URL("../../src/components/racer/RacerGradeBadge.css", import.meta.url),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

const rule = (cls) => {
  const m = css.match(new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : null;
};
const prop = (body, name) =>
  body?.match(new RegExp(`(?:^|;|\\s)${name}\\s*:\\s*([^;]+);`))?.[1].trim() ?? null;

const grades = ["a1", "a2", "b1", "b2"];
const bodies = Object.fromEntries(grades.map((g) => [g, rule(`racer-grade-${g}`)]));

check("4つの級（a1・a2・b1・b2）にそれぞれ規則がある", grades.every((g) => bodies[g] !== null));
check("生の灰 --color-gray-* を使わない（ダークで白い札になる）", !/--color-gray-/.test(css));
check("border を使わない（枠は box-shadow の内側の線）", !/(^|[;{\s])border\s*:/.test(css));

const a1 = bodies.a1;
check(
  "A1 は金の地（--brand-accent-primary）にページ背景の色の字",
  prop(a1, "background") === "var(--brand-accent-primary)" &&
    prop(a1, "color") === "var(--surface-page)",
);
check(
  "A2 は金の字と金の枠で、地を塗らない",
  prop(bodies.a2, "color") === "var(--brand-accent-primary)" &&
    /inset[^;]*var\(--brand-accent-primary\)/.test(prop(bodies.a2, "box-shadow") ?? "") &&
    prop(bodies.a2, "background") === null,
);
check(
  "B1・B2 は補助テキストの灰の字と枠",
  ["b1", "b2"].every(
    (g) =>
      prop(bodies[g], "color") === "var(--text-secondary)" &&
      /inset[^;]*--text-secondary/.test(prop(bodies[g], "box-shadow") ?? ""),
  ),
);
check(
  "B1 の地は字の色を薄く（20%以下）混ぜただけで、B2 は地を塗らない",
  (() => {
    const pct = Number(prop(bodies.b1, "background")?.match(/(\d+)%\s*,\s*transparent/)?.[1]);
    return pct > 0 && pct <= 20 && prop(bodies.b2, "background") === null;
  })(),
);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n選手の級の札の見た目: すべて OK");
