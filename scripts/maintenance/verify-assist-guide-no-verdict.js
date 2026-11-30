/**
 * 思考アシストのガイドの段①（堅い？荒れる？）の1文に「高め・低め・はっきりしない」の判定語を出さないこと（plan.md §14、G1 束5）
 *
 * 堅い？荒れる？の札の ↑↓ は #3731 で外したが、ガイドの段①だけが同じ判定（rough の verdict）から
 * 「1号艇の1着は高め・万舟は低め」を出し続けていた。判定がどの組でも、段①の文が判定語を含まないことを見る。
 * 段の組み立ての本体（src/pure/predictionAssistGuide.js の guideStepsWith）を直に呼び、6段の並び・光らせる場所・
 * 展示の前後と手がかりの有無での出し分けも確かめる（assistTheory.js の guideSteps は本体に文言と表を渡すだけ）。
 *
 * 実行: node scripts/maintenance/verify-assist-guide-no-verdict.js
 */
import { guideStepsWith } from "../../src/pure/predictionAssistGuide.js";
import { ASSIST_COPY as C } from "../../src/data/thinkingAssistCopy.js";

// 攻める艇の表は形の名から艇番を引くだけなので、試験用の小さい表で足りる
const ATTACK_BOAT = { d2: 3 };
const failures = [];
const expect = (label, ok, got) => {
  if (!ok) failures.push(`${label}: ${JSON.stringify(got)}`);
};

// 1) 段①: 判定の組がどうでも、判定語の無い同じ1文（rough は渡しても使わない）
const VERDICTS = ["high", "low", "unclear", null];
for (const b1 of VERDICTS) {
  for (const m of VERDICTS) {
    const rough =
      b1 === null && m === null
        ? null
        : { b1: { verdict: b1 }, manshu: { verdict: m } };
    const sub =
      guideStepsWith(C, ATTACK_BOAT, { post: false, rough, hintTop: null })[0]
        ?.sub ?? "";
    expect(
      `b1=${b1} manshu=${m}: 段①に判定語`,
      !/高め|低め|はっきりしない|↑|↓/.test(sub),
      sub,
    );
    expect(
      `b1=${b1} manshu=${m}: 段①の文`,
      sub === "1号艇の1着と万舟を、全国の全レースと比べる",
      sub,
    );
  }
}

// 2) 6段の並び（レンズ・光らせる場所・吹き出しの位置）と、各段の1文が40字以内（D-32）
const pre = guideStepsWith(C, ATTACK_BOAT, { post: false, hintTop: null });
const post = guideStepsWith(C, ATTACK_BOAT, { post: true, hintTop: null });
const shape = (steps) =>
  steps.map((s) => `${s.lens}/${s.target}/${s.at}`).join(",");
expect(
  "6段の並び",
  shape(pre) ===
    "axis/rough/bottom,axis/axis/top,flow/board/top,power/power/top,place/board/top,bet/foot/top",
  shape(pre),
);
for (const [i, s] of pre.entries()) {
  expect(`段${i + 1}の見出し`, s.q === C.guide[i].q && s.step === C.guide[i].step, s);
  expect(`段${i + 1}の1文が空か40字を超える`, s.sub.length > 0 && s.sub.length <= 40, s.sub);
}
expect(
  "段②⑤⑥の1文",
  pre[1].sub === C.guideAxisSub &&
    pre[4].sub === C.guidePlaceSub &&
    pre[5].sub === C.guideBetSub,
  [pre[1].sub, pre[4].sub, pre[5].sub],
);

// 3) 段④は展示の前後で出し分ける
expect(
  "段④（展示前・展示後）",
  pre[3].sub === C.guidePowerSubPre &&
    post[3].sub === C.guidePowerSubPost &&
    pre[3].sub !== post[3].sub,
  [pre[3].sub, post[3].sub],
);

// 4) 段③は手がかりがあれば形の名・当たった割合・攻める艇を入れ、無ければ決まった1文
expect("段③（手がかり無し）", pre[2].sub === C.guideFlowSubNone, pre[2].sub);
const withHint = guideStepsWith(C, ATTACK_BOAT, {
  post: false,
  hintTop: { form: "d2", hit: [3, 8] },
})[2].sub;
expect(
  "段③（手がかりあり、3/8 は 38%、攻める艇は3号艇）",
  withHint === C.guideFlowSub(C.formNames.d2, 38, 3),
  withHint,
);
const noAttack = guideStepsWith(C, ATTACK_BOAT, {
  post: false,
  hintTop: { form: "zz", hit: [1, 0] },
})[2].sub;
expect(
  "段③（表に無い形は攻める艇 null、件数0は0%）",
  noAttack === C.guideFlowSub(C.formNames.zz, 0, null),
  noAttack,
);

if (failures.length > 0) {
  console.error("verify-assist-guide-no-verdict: 失敗");
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("verify-assist-guide-no-verdict: OK（判定の組 16 通り・6段の並び・出し分け）");
