/**
 * verify-analysis-tab-emoji.js - 分析ツールの道具名（analysisPage.tabs）の頭の絵文字が、言語ごとに別の道具と重ならないことを守る。
 * ファイルを読むだけで、ネットワークにも DB にも接続しない。読むのは src/locales/<言語>/common.json だけ。
 *
 * 道具を絵で探す人が取り違えないように（ファン評価 2026-11-30: 📊 が出目分布と会場×グレード分析の2つにあった）。
 * 例外: 📈 の選手調子（racer）と展示タイム推移（extrend）は、ブログ記事（public/blog/racer-form-guide.md・
 * exhibition-time-trend-guide.md）が「📈 選手調子」「📈 展示タイム推移」を文字どおり引いているので、記事を直すまで残す。
 * 出目分布はタブと中身の見出し（analysis.outcome.title）の絵文字もそろえる。例外は減らす向きだけ（増やさない）。volatilityInCaution は volatility の差し替えのラベルなので数えない。
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ALLOWED_SHARED = [["racer", "extrend"]];
const SKIP = new Set(["volatilityInCaution"]);

const headEmoji = (label) => label.split(" ")[0];

// 純関数: { key: label } から、同じ絵文字を持つ道具の組（例外を除く）を返す
export function sharedEmoji(tabs) {
  const byEmoji = new Map();
  for (const [key, label] of Object.entries(tabs)) {
    if (SKIP.has(key)) continue;
    const e = headEmoji(label);
    byEmoji.set(e, [...(byEmoji.get(e) ?? []), key]);
  }
  const allowed = new Set(ALLOWED_SHARED.map((keys) => [...keys].sort().join(",")));
  return [...byEmoji.entries()]
    .filter(([, keys]) => keys.length > 1 && !allowed.has([...keys].sort().join(",")))
    .map(([emoji, keys]) => ({ emoji, keys }));
}

function selfTest() {
  const bad = sharedEmoji({ a: "📊 甲", b: "📊 乙", c: "🔧 丙" });
  if (bad.length !== 1 || bad[0].keys.join() !== "a,b") throw new Error("自己試験: 重なりを見つけられない");
  if (sharedEmoji({ racer: "📈 甲", extrend: "📈 乙" }).length !== 0) throw new Error("自己試験: 例外を落とした");
  if (sharedEmoji({ volatility: "🌪️ 甲", volatilityInCaution: "🌪️ 乙" }).length !== 0) throw new Error("自己試験: 差し替えのラベルを数えた");
}

selfTest();
const dir = path.join(ROOT, "src/locales");
const failures = readdirSync(dir).flatMap((lang) => {
  const json = JSON.parse(readFileSync(path.join(dir, lang, "common.json"), "utf8"));
  const tabs = json.analysisPage?.tabs;
  if (!tabs) throw new Error(`${lang}/common.json に analysisPage.tabs が無い`);
  const panelTitle = json.analysis?.outcome?.title ?? "";
  // タブで 🔢 を押した先の見出しが別の絵文字だと、重なりを無くした意味が無い（ファン評価 #3861）
  const mismatch =
    headEmoji(tabs.outcome ?? "") === headEmoji(panelTitle)
      ? []
      : [`${lang}: 出目分布のタブ（${tabs.outcome}）と見出し（${panelTitle}）の絵文字が違う`];
  return [...sharedEmoji(tabs).map((f) => `${lang}: ${f.emoji} が ${f.keys.join("・")} で重なる`), ...mismatch];
});
if (failures.length > 0) {
  console.error(`NG: 分析ツールの道具の絵文字の重なり\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("OK: 分析ツールの道具の絵文字は言語ごとに重ならない（例外 📈 racer・extrend）");
