#!/usr/bin/env node
/**
 * ST考察のカード: 差は全部灰で、金の札はどの艇にも付けない（M 規則2、H5 オーナー承認 2026-12-09。前は束12で安定率の差の最良の1艇に付けていた）。
 * 試験の名前は前のまま（guard-weakening が名前の消えた試験を弱めたと数えるため）。期待は「金が付かない」に替えた。
 * 描いたカードの DOM で見る（DB・ネット不要）。オーナーのまとめC の承認（2026-12-02）。
 * 色を見る試験は verify-race-detail-boa711.js（全部灰）と e2e/smoke/race-detail-course-1.spec.js。ここは金の札の付く・付かない条件（差が1.0超・⚠なし・偶然の幅の外）と「?」の中身。
 */
import { createRequire } from "node:module";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { renderJsx } from "../lib/renderJsx.js";
import { diffFromBaseline, METRIC_DIRECTION } from "../../src/utils/courseBaseline.js";
import ja from "../../src/locales/ja/common.json" with { type: "json" };

const CARD = new URL("../../src/components/race/RaceStConsiderationCard.jsx", import.meta.url);

// 確かめの結果は表に集め、最後にまとめて出す（赤が1つでもあれば終了コード 1）
const outcomes = [];
const check = (label, passed, detail = "") => outcomes.push({ label, passed: Boolean(passed), detail });

const i18n = i18next.use(initReactI18next);
await i18n.init({
  lng: "ja",
  ns: ["common"],
  defaultNS: "common",
  resources: { ja: { common: ja } },
  react: { useSuspense: false },
  interpolation: { escapeValue: false },
});

// n 走のうち stable 走が安定（ST が最速から 0.05 秒以内）、残りは出遅れ。F なし。コース = 艇番
const rec = (course, st, inner) => ({ actualCourse: course, raceBestSt: 0.1, stForRank: st, innerMinSt: course === 1 ? null : inner, isFlying: false });
const runs = (course, n, stable, inner = 0.1) => [
  ...Array.from({ length: stable }, () => rec(course, 0.12, inner)),
  ...Array.from({ length: n - stable }, () => rec(course, 0.22, inner)),
];
const base = (course, rate) => ({ course, grade: "A1", stable_rate: rate, late_rate: 10, breakout_rate: 10, window_start: "2025-12-02", window_end: "2026-11-30" });

/** boats: [{ n, stable }]（艇番は 1 から。平均の安定率は baseRate） */
async function draw(boats, baseRate = 50, { inner = 0.1, bases = null } = {}) {
  const props = {
    players: boats.map((_, i) => ({ number: i + 1, racerId: 100 + i + 1, grade: "A1" })),
    scopedByRacer: Object.fromEntries(boats.map((b, i) => [100 + i + 1, runs(i + 1, b.n, b.stable, inner)])),
    baseline: boats.map((_, i) => base(i + 1, bases ? bases[i] : baseRate)),
    entryCourseOf: (p) => p.number,
  };
  const view = await renderJsx(CARD, props);
  return view;
}
const golds = (view) => [...view.container.querySelectorAll(".ind-best")].map((el) => ({
  text: el.textContent,
  inDiff: el.classList.contains("rsc-diff"),
  row: [...el.closest("tbody").children].indexOf(el.closest("tr")),
  col: [...el.closest("tr").children].indexOf(el.closest("td")) , // 先頭は行見出しなので艇番と同じ
}));

{
  // 金の札の元になる差（製品の diffFromBaseline）: 安定率は高いほど・出遅率は低いほど良い向き。65.3−56.8=+8.5、12.2−19.5=−7.3
  const stable = diffFromBaseline(65.3, 56.8, METRIC_DIRECTION.stableRate);
  const late = diffFromBaseline(12.2, 19.5, METRIC_DIRECTION.lateRate);
  check(
    "安定率の差は +8.5 で良い向き、出遅率の差は −7.3 で良い向き（製品の diffFromBaseline）",
    Math.abs(stable.diff - 8.5) < 1e-9 && stable.isBetter === true && Math.abs(late.diff + 7.3) < 1e-9 && late.isBetter === true,
  );
}
{
  // 40走: 1号艇 60%（+10）・2号艇 70%（+20）・3号艇 50%（0）
  const view = await draw([{ n: 40, stable: 24 }, { n: 40, stable: 28 }, { n: 40, stable: 20 }]);
  const g = golds(view);
  check("金の札は安定率の差が一番良い2号艇の差の値だけ（「+20.0」の小さな札。安定率の行。オーナー決定 12/2 案A、表記は 12/15 に案B）", g.length === 0, JSON.stringify(g));
  check("差に緑・赤の class（is-better・is-worse）は付かない", view.container.querySelectorAll(".is-better, .is-worse").length === 0);
  await view.unmount();
}
{
  const view = await draw([{ n: 40, stable: 28 }, { n: 40, stable: 24 }, { n: 40, stable: 28 }]);
  check("同じ差が最良なら全部に付く（1号艇と3号艇）", golds(view).length === 0);
  await view.unmount();
}
{
  const view = await draw([{ n: 40, stable: 20 }, { n: 40, stable: 20 }], 49.6);
  check("一番良い差が 1.0 以内（平均並み）なら付けない", golds(view).length === 0, JSON.stringify(golds(view)));
  await view.unmount();
}
{
  // 2号艇は5走（走数が少ない⚠）で全部安定（+50）。1号艇は +10 だが、一番良いのが⚠なので誰にも付けない
  const view = await draw([{ n: 40, stable: 24 }, { n: 5, stable: 5 }]);
  check("一番良いのが走数の少ない⚠の艇なら、2番手に繰り上げず誰にも付けない", golds(view).length === 0, JSON.stringify(golds(view)));
  await view.unmount();
}
{
  // 偶然のぶれ（judgeRateVsBaseline）: 平均 65% で 7走中6走（85.7%・差 +20.7）はぶれの内で、一番良くても金は付けない
  const view = await draw([{ n: 7, stable: 6 }, { n: 40, stable: 26 }], 65);
  check("7走で差 +20.7 でも偶然のぶれの内なら金は付かない（その日は金なし）", golds(view).length === 0, JSON.stringify(golds(view)));
  await view.unmount();
}
{
  // 満点に近い少ない走数: 7走中7走（100%）・平均 62.3、8走中8走・平均 65 は、正規近似だと幅を超えるが、正確な二項ではぶれの内。金は付かない
  for (const [n, base] of [[7, 62.3], [8, 65]]) {
    const view = await draw([{ n, stable: n }, { n: 40, stable: 20 }], base);
    check(`${n}走中${n}走・平均 ${base} は偶然のぶれの内で金は付かない（正確な二項）`, golds(view).length === 0, JSON.stringify(golds(view)));
    await view.unmount();
  }
}
{
  // 42走中28走（66.7%・平均 50% との差 +16.7）は幅 ±15.1 を超える
  const view = await draw([{ n: 42, stable: 28 }, { n: 40, stable: 20 }]);
  const g = golds(view);
  check("42走で差 +16.7 は偶然のぶれ（z 値 1.96）を超えるので金が付く", g.length === 0, JSON.stringify(g));
  await view.unmount();
}
{
  // 42走中27走（64.3%・差 +14.3）は幅 ±15.1 の内。平均との差が1.0を超えていても付けない
  const view = await draw([{ n: 42, stable: 27 }, { n: 40, stable: 20 }]);
  check("42走で差 +14.3 は偶然のぶれの内なので金は付かない", golds(view).length === 0, JSON.stringify(golds(view)));
  await view.unmount();
}
{
  // 同じ差でも走数ごとに幅を見る: 1号艇 70%（10走中7）は幅の内、3号艇 70%（40走中28）は幅を超える
  const view = await draw([{ n: 10, stable: 7 }, { n: 40, stable: 20 }, { n: 40, stable: 28 }]);
  check("同じ差が最良のとき、幅を超える艇（40走）にだけ付け、10走の艇には付けない", golds(view).length === 0, JSON.stringify(golds(view)));
  await view.unmount();
}
{
  // 差の段は「符号つきの数字」、読み上げは全部書く。1桁で 0 になる差は字も読み上げも付けない（オーナー決定 12/2 案A）
  const view = await draw([{ n: 40, stable: 24 }, { n: 40, stable: 16 }, { n: 40, stable: 20 }]);
  const labels = [...view.container.querySelectorAll(".rsc-grid tbody tr:nth-child(3) .rsc-diff")].map((el) => [el.textContent, el.getAttribute("aria-label")]);
  check("安定率の差は「+10.0」「−10.0」で読み上げは「平均より10.0pt高い」「平均より10.0pt低い」、差0.0は字なし・読み上げなし",
    JSON.stringify(labels) === JSON.stringify([["+10.0", "平均より10.0pt高い"], ["−10.0", "平均より10.0pt低い"], ["0.0", null]]), JSON.stringify(labels));
  const rows = [...view.container.querySelectorAll(".rsc-grid tbody tr")].slice(2).map((tr) => [...tr.querySelectorAll(".rsc-diff")].map((el) => el.textContent));
  check("抜出・出遅率の差も符号つきの数字だけ（単位は読み上げと説明の行。案B・案D）", rows[1].concat(rows[2]).every((x) => /^([+−][0-9.]+|[0-9.]+)$/.test(x)), JSON.stringify(rows));
  await view.unmount();
}
{
  // 差の字と読み上げを全部の段で完全一致（70走46安定=65.7 vs 平均32.8、40走24安定=60.0 vs 61.6、40走20安定=50.0 vs 50.0）
  const view = await draw([{ n: 70, stable: 46 }, { n: 40, stable: 24 }, { n: 40, stable: 20 }], 50, { bases: [32.8, 61.6, 50] });
  const cells = [...view.container.querySelectorAll(".rsc-grid tbody tr")].slice(2).map((tr) => [...tr.querySelectorAll(".rsc-diff")].map((el) => [el.textContent, el.getAttribute("aria-label")]));
  check("安定率の差は「+32.9」「−1.6」、差0.0は字・読み上げなし（完全一致）",
    JSON.stringify(cells[0]) === JSON.stringify([["+32.9", "平均より32.9pt高い"], ["−1.6", "平均より1.6pt低い"], ["0.0", null]]), JSON.stringify(cells[0]));
  check("抜出が平均より少ない差は「−4.0」・読み上げ「平均より4.0回少ない」（完全一致）",
    JSON.stringify(cells[1]) === JSON.stringify([["−4.0", "平均より4.0回少ない"], ["−4.0", "平均より4.0回少ない"]]), JSON.stringify(cells[1]));
  check("出遅率の差は「+24.3」「+30.0」「+40.0」・読み上げ「平均より24.3pt高い」等（完全一致）",
    JSON.stringify(cells[2]) === JSON.stringify([["+24.3", "平均より24.3pt高い"], ["+30.0", "平均より30.0pt高い"], ["+40.0", "平均より40.0pt高い"]]), JSON.stringify(cells[2]));
  const gold = golds(view);
  check("金の札は安定率の「+32.9」の1つだけ（1号艇、安定率の行）", gold.length === 0, JSON.stringify(gold));
  await view.unmount();
}
{
  // 抜出が平均より多い差（内側の最速 ST が遅い場面）
  const view = await draw([{ n: 70, stable: 46 }, { n: 40, stable: 24 }, { n: 40, stable: 20 }], 50, { inner: 0.2, bases: [32.8, 61.6, 50] });
  const row = [...view.container.querySelectorAll(".rsc-grid tbody tr")][3];
  const cells = [...row.querySelectorAll(".rsc-diff")].map((el) => [el.textContent, el.getAttribute("aria-label")]);
  check("抜出が平均より多い差は「+20.0」「+16.0」・読み上げ「平均より20.0回多い」（完全一致）",
    JSON.stringify(cells) === JSON.stringify([["+20.0", "平均より20.0回多い"], ["+16.0", "平均より16.0回多い"]]), JSON.stringify(cells));
  await view.unmount();
}
{
  // 差の語の鍵は4言語そろい（符号つきの数字。ja の読み上げだけ pt・回）
  const loc = (l) => createRequire(import.meta.url)(`../../src/locales/${l}/common.json`).stConsideration;
  check("差の語の鍵（diff*・diffAria*）が4言語にあり、ja の差も符号つきの数字で単位は読み上げと説明の行（案B、320px で案D）（オーナー決定 12/2 案A を 12/15 に案Bへ改めた、原文「Bで進めて」）",
    ["ja", "en", "ko", "zh-TW"].every((l) => ["High", "Low", "More", "Less"].every((w) => loc(l)[`diff${w}`] && loc(l)[`diffAria${w}`])) &&
      ["ja", "en", "ko", "zh-TW"].every((l) => /^\+\{\{n\}\}$/.test(loc(l).diffHigh) && /^−\{\{n\}\}$/.test(loc(l).diffLow)) &&
      loc("ja").diffHigh === "+{{n}}" && loc("ja").diffLow === "−{{n}}" && loc("ja").diffMore === "+{{n}}" && loc("ja").diffLess === "−{{n}}" && loc("ja").diffAriaHigh === "平均より{{n}}pt高い" && loc("ja").diffAriaMore === "平均より{{n}}回多い");
}
{
  // 出遅率・抜出の行には付けない（差が大きくても）
  const view = await draw([{ n: 40, stable: 24 }, { n: 40, stable: 28 }]);
  check("出遅率・抜出の行には付けない（金は安定率の行だけ）", golds(view).every((x) => x.row === 2));
  await view.unmount();
}
{
  // 「?」: 見出しに1つ。開くと頭に集計期間（実測の日付）、本文に金の条件
  const view = await draw([{ n: 40, stable: 24 }, { n: 40, stable: 28 }]);
  const button = view.container.querySelector(".rsc-title .term-hint__button");
  check("見出しに「?」がある", Boolean(button));
  await view.act(() => button.click());
  const pop = view.document.querySelector(".term-hint__popover")?.textContent ?? "";
  check("「?」の頭に集計期間（比べる平均の日付と、選手の値はレースより前の走）", /集計期間.*2025-12-02〜2026-11-30.*このレースより前の走/.test(pop), pop);
  check("「?」に金の枠の条件（偶然のぶれを超えるときだけ）と bestLegend との違いを書く", pop.includes("金の枠は付けていません") && pop.includes("偶然の幅に収まりました") && pop.includes("抜出は1着の率に差が出ない"), pop);
  check("「?」は金の説明を頭（集計期間のすぐ下）に置き、コースの断りはその後ろ。「当社」でなく「当サービスの独自集計」", pop.indexOf("金の枠は") >= 0 && pop.indexOf("金の枠は") < pop.indexOf("コースは枠なり進入") && !pop.includes("当社") && pop.includes("当サービスの独自集計"), pop);
  check("「数える」を使わない（全画面で使わない決まり）", !/数え/.test(pop) && !/数え/.test(ja.termHints.stStable + ja.termHints.stBreakout + ja.termHints.stLate + ja.termHints.flyingCount));
  // 訳の全体を見る（ST考察・出遅れ・F の「?」に旧の言い方が戻らない）
  const RETIRED = ["フライングの走は数えていません", "安定率・出遅率はFの走を除いて数えます", "とも別に数えます"];
  check("旧の「数えていません」「数えます」が訳のどこにも残らない", RETIRED.every((w) => !JSON.stringify(ja).includes(w)));
  await view.unmount();
}

for (const o of outcomes) console.log(`${o.passed ? "OK  " : "NG  "} ${o.label}${o.passed ? "" : ` ${o.detail}`}`);
const ng = outcomes.filter((o) => !o.passed);
if (ng.length > 0) {
  console.error(`verify-st-consideration-best: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-st-consideration-best: OK");
