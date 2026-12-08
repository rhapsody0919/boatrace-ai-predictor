/**
 * 思考アシストのガイドの段②（1号艇）の1文が、札（「項目名 6艇中◯位」）を今日の6艇での順位と案内し、画面から消えた「▲」を案内しないことを守る
 *
 * 差がつく材料の札は G1 束10a・11 で「▲6艇で一番…」から「6艇中◯位」に替わったが、段②の1文だけが
 * 「▲は今日6艇で一番上か一番下」と古い印を案内していた（レース詳細の部品化の数え直し 2026-12-08）。
 * 本物の文言（ASSIST_COPY）で段の組み立て（guideStepsWith）を呼び、段②の1文を見る。DB 接続は不要。
 * 実行: node scripts/maintenance/verify-assist-guide-axis-rank.js
 */
import { ASSIST_COPY } from "../../src/data/thinkingAssistCopy.js";
import { guideStepsWith } from "../../src/pure/predictionAssistGuide.js";

const failures = [];
const check = (label, ok, got) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(`${label}: ${JSON.stringify(got)}`);
};

for (const post of [false, true]) {
  const steps = guideStepsWith(
    ASSIST_COPY,
    {},
    { post, rough: null, hintTop: null },
  );
  const axis = steps.find((s) => s.target === "axis");
  const sub = axis?.sub ?? "";
  check(`${post ? "展示後" : "展示前"}: 段②の1文がある`, sub.length > 0, sub);
  check(
    `${post ? "展示後" : "展示前"}: 段②は画面に無い「▲」「一番上か一番下」を案内しない`,
    !/▲|一番上か一番下/.test(sub),
    sub,
  );
  check(
    `${post ? "展示後" : "展示前"}: 段②は札が今日の6艇での順位だと案内する`,
    sub.includes("6艇での順位"),
    sub,
  );
  check(
    `${post ? "展示後" : "展示前"}: 段②の1文は40字以内（D-32）`,
    [...sub].length <= 40,
    [...sub].length,
  );
}

if (failures.length) {
  console.error(
    `verify-assist-guide-axis-rank: NG（${failures.length} 件）\n${failures.join("\n")}`,
  );
  process.exit(1);
}
console.log("verify-assist-guide-axis-rank: OK");
