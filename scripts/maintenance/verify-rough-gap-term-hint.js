/**
 * 「堅い？荒れる？」の1着のバーの名前は「1号艇の1着」のまま、勝率差の例は枠の下の裏返しの1行の後の「?」（用語「勝率差」）に置くことを守る
 *
 * 定義の統一（docs/design/definition-unify/inventory.md §7 の7、オーナー 2026-12-01 案1）。「勝率差が近いレースの1号艇の1着」は
 * 例が無いと分かりにくい（オーナー）ので、名前は短いまま、範囲の行「勝率差が同じくらい」の意味と例を「?」の用語のシートへ移した。
 * 枠は全体がボタンなので「?」は枠の外（裏返しの1行の後）に置く。例の数（差・段・件数・割合）が互いに合うことも見る。DB 接続は不要。
 * 使い方: node scripts/maintenance/verify-rough-gap-term-hint.js
 */
import { createElement } from "react";
import { renderJsx } from "../lib/renderJsx.js";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const scope = { kind: "NC", cell: { n: 812, b1_win: 420, manshu: 90, payout_known: 800 }, few: false };
const rate = (r, base) => ({ rate: r, base, verdict: null });
const inCaution = { pct: 58, n: 1234, nonWin: 716, basePct: 45, lowSample: false, round: null, level: "high" };
const rough = { b1: rate(0.42, 0.55), manshu: rate(0.11, 0.09), few: false, inCaution };
const marker = createElement("button", { type: "button", "data-testid": "gap-term" }, "?");

const card = async (inCautionMode, termSlot) => {
  const r = await renderJsx(new URL("../../src/components/race/assist/RoughCard.jsx", import.meta.url), {
    rough: inCautionMode ? rough : { ...rough, inCaution: undefined },
    scope,
    lineup: null,
    classes: null,
    status: "ready",
    onOpen: () => {},
    inCautionMode,
    termSlot,
  });
  const out = { ...buttonFacts(r.container), ...flipFacts(r.container) };
  await r.unmount();
  return out;
};

/** 枠のボタン: 名前と範囲の行の文、「?」を中に持たないか */
function buttonFacts(container) {
  const btn = container.querySelector(".ta-rough-btn");
  return {
    name: btn?.textContent ?? "",
    btnHasTerm: Boolean(btn?.querySelector('[data-testid="gap-term"]')),
    anyTerm: Boolean(container.querySelector('[data-testid="gap-term"]')),
  };
}

/** 裏返しの1行: 「?」は文の要素（e2e が完全一致で見る）の中でなく、同じ段落の文の後ろの兄弟に置く */
function flipFacts(container) {
  const flip = container.querySelector('[data-testid="rough-in-caution-flip"]');
  if (!flip) return { flipText: "", flipHasTerm: false, termAfterFlip: false };
  return {
    flipText: flip.textContent,
    flipHasTerm: Boolean(flip.querySelector('[data-testid="gap-term"]')),
    termAfterFlip: Boolean(flip.parentElement.querySelector('[data-testid="rough-in-caution-flip"] ~ [data-testid="gap-term"]')),
  };
}

const on = await card(true, marker);
check("1着のバーの名前は「1号艇の1着」で始まり、「勝率差が近いレース」の長い名前を使わない", on.name.startsWith("1号艇の1着") && !on.name.includes("勝率差が近いレースの1号艇の1着"));
check("範囲の行は「勝率差が同じくらい 1,234件」", on.name.includes("勝率差が同じくらい 1,234件"));
check("「?」は枠（ボタン）の中に置かない（ボタンの入れ子にしない）", !on.btnHasTerm);
check("「?」は裏返しの1行の段落の中、文の要素の後ろの兄弟に置く（文の要素には入れない）", on.termAfterFlip && !on.flipHasTerm && /の裏返し$/.test(on.flipText));
check("裏返しの1行は「1号艇の1着 42% は、イン崩れ注意度 58%」", on.flipText.startsWith("1号艇の1着 42% は、イン崩れ注意度 58%"));
const off = await card(false, null);
check("注意度の無い形は「?」を出さない", !off.anyTerm && off.flipText === "");

// 用語のシート「勝率差」: 意味と例。例の数が互いに合うこと
const sheet = await renderJsx(new URL("../../src/components/race/assist/GlossarySheet.jsx", import.meta.url), {
  term: "勝率差",
  lineup: null,
  classNote: null,
  finalRound: false,
  onClose: () => {},
});
const lead = sheet.document.querySelector(".ta-gl-lead")?.textContent ?? "";
const items = [...sheet.document.querySelectorAll(".ta-gl .ta-list li")].map((li) => li.textContent);
await sheet.unmount();
check("用語「勝率差」の意味がある（他の艇で一番高い全国勝率との差、1着のバーの割合）", lead.includes("他の艇で一番高い全国勝率") && lead.includes("1号艇が1着だった割合"));
const ex = items.find((t) => t.startsWith("例:")) ?? "";
const m = ex.match(/1号艇が(\d+\.\d+)、他の艇で一番高いのが(\d+\.\d+)なら差は(\d+\.\d+)。.*（(\d+\.\d+)〜(\d+\.\d+)未満）.*?([\d,]+)件のうち ([\d,]+)件で1号艇が1着なら (\d+)%/);
check("例の文の形が読める", Boolean(m));
if (m) {
  const [a, b, d, lo, hi, n, k, pct] = m.slice(1).map((s) => Number(s.replace(/,/g, "")));
  const gapCents = Math.round((a - b) * 100);
  check("例の差は2つの勝率の差", gapCents === Math.round(d * 100));
  // 段 = floor(差の1/100 の整数 / 50)（src/constants/inCautionConfig.js の bandWidthCents 50）
  check("例の差は書いた段（0.5刻み）に入る", Math.floor(gapCents / 50) * 50 === Math.round(lo * 100) && Math.round(hi * 100) - Math.round(lo * 100) === 50);
  check("例の割合は件数の比", Math.round((k / n) * 100) === pct);
}
check("注意度の裏返しであること・結果を約束しないことを書く", items.some((t) => t.includes("裏返し")) && items.some((t) => t.includes("約束するものではない")));

if (failures.length) {
  console.error(`\n失敗 ${failures.length}件`);
  process.exit(1);
}
console.log("\n全ての検証に成功しました");
