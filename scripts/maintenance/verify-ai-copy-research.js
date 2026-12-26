#!/usr/bin/env node
/**
 * 「AI用にコピー」の「## 龍神レーダーの集計の値」の節（hooks/useAiCopyResearchRows.js）が、画面と同じ値を、値が無い節は出さず・取得の失敗は断って組むことを守る。
 * DB 接続は不要。実際の locale（ja / en / ko / zh-TW）で組み、ja は文字まで、他の言語は値と見出しの有無を確かめる。
 *
 *   - イン崩れ注意度: 段・勝率差の帯・件数・期間・1号艇が1着を逃した割合・全レースの割合。値が無ければ出さない
 *   - 差がつく材料: 範囲全体の1号艇の1着率と、項目ごとの今日の値・6艇中の順位・今日と同じ順位のときの率と件数。
 *     節の初日と優勝戦の日は今節の平均着順点を入れず、展示前は展示タイムを入れない
 *   - 進入の割合: 枠なり・前づけ・走数。前づけ0は書かず、取得済みで走が無ければ「出走なし」、選手が不明なら「—」
 *   - 今節の走: 着順の並びと得点率（節内順位）。同率・3走未満・順位の対象外・今節初戦・初日の空
 *   - 取得に失敗した節は節ごと出さずに1行で断り、値が何も無く失敗も無ければ節ごと出さない。末尾に「結果を保証しない」の断り
 *   - 出走表データだけの範囲（AI_COPY_SCOPE.TABLE）の値が定義されている
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build as bundle } from "esbuild";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LANGS = ["ja", "en", "ko", "zh-TW"];
// 訳は require で読む（fs で src/ の本文を読まない。新しい verify の静的な確かめ）
const loadLocale = (lang) => createRequire(import.meta.url)(`../../src/locales/${lang}/common.json`);
const lookup = (dict, key) =>
  key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
// i18next の t の、この節で使う範囲だけ（既定値・{{}} の差し込み）。
// recordSince は src/i18n.js の defaultVariables と同じく、呼び手が渡さなくても差し込まれる（値は固定の例）
const DEFAULT_VARIABLES = { recordSince: "2025/12/3" };
const makeT = (dict) => (key, arg) => {
  const found = lookup(dict, key);
  const template = typeof found === "string" ? found : typeof arg === "string" ? arg : key;
  const params = { ...DEFAULT_VARIABLES, ...(arg && typeof arg === "object" ? arg : {}) };
  return template.replace(/\{\{(\w+)\}\}/g, (_, n) =>
    params[n] === undefined ? `{{${n}}}` : String(params[n]));
};

// 拡張子なしの import があるので esbuild でまとめて読む（製品のファイルを entryPoints に名指しする）
const PRODUCT = "src/hooks/useAiCopyResearchRows.js";
const load = async (rel) => {
  const out = await bundle({
    entryPoints: [path.join(ROOT, rel)],
    bundle: true, write: false, platform: "node", format: "cjs", packages: "external",
  });
  const m = { exports: {} };
  new Function("require", "module", "exports", out.outputFiles[0].text)(
    createRequire(import.meta.url), m, m.exports);
  return m.exports;
};
const mod = { exports: await load(PRODUCT) };

// 6艇の表の行を並べる製品の関数（useAiCopyText.js の buildAiCopyRows）。DB を読むフック・サービスだけを偽にして実物を呼ぶ
const HOOK = "src/hooks/useAiCopyText.js";
const hookOut = await bundle({
  entryPoints: [path.join(ROOT, HOOK)],
  bundle: true, write: false, platform: "node", format: "cjs", packages: "external", jsx: "automatic",
  plugins: [{
    name: "offline-rows",
    setup(b) {
      b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "offline" }));
      b.onResolve(
        { filter: /(?:useRaceAnalysisData|useRaceEntryFlyingRows|useCurrentMeetFlyingBoats|useSixBoatCourseStats|analogyService|(?:^|\/)(?:core|[A-Za-z0-9_]*Queries)[A-Za-z0-9_]*)(?:\.js)?$/ },
        (args) => ({ path: args.path, namespace: "offline" }),
      );
      b.onLoad({ filter: /.*/, namespace: "offline" }, (args) => ({
        contents: args.path === "i18n"
          ? 'export const useTranslation = () => ({ t: (k) => k, i18n: { resolvedLanguage: "ja" } });'
          : args.path.endsWith("useRaceAnalysisData") ? "export const useRaceAnalysisData = () => ({ loading: false });"
          : args.path.endsWith("useRaceEntryFlyingRows") ? "export const useRaceEntryFlyingRows = () => new Map();"
          : args.path.endsWith("useSixBoatCourseStats") ? 'export const useSixBoatCourseStats = () => ({ status: "ready", rows: [] });'
          : args.path.endsWith("useCurrentMeetFlyingBoats") ? "export const useCurrentMeetFlyingBoats = () => new Set();"
          : 'const forbidden = () => { throw new Error("DB access forbidden"); };'
            + " export const getRaceOriginalExhibition = forbidden; export const getAnalogyFacts = forbidden;"
            + " export const getRacerScopedRaceStats = forbidden; export const getMeetScoreboard = forbidden;",
      }));
    },
  }],
});
const hookMod = { exports: {} };
new Function("require", "module", "exports", hookOut.outputFiles[0].text)(
  createRequire(import.meta.url), hookMod, hookMod.exports);
const { buildAiCopyRows } = hookMod.exports;
const {
  AI_COPY_SCOPE, inCautionLines, factsLines, entryLines, meetLines, buildResearchSection,
} = mod.exports;

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};

const RACE_ID = "2026-12-02-21-12";
const players = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, name: `選手${n}`, racerId: 1000 + n }));
const IC = { band: -1, level: "mid", pct: 37, basePct: 45, n: 57679, through: "2026-12-01", lowSample: false, round: "other" };

// 差がつく材料の集計（facts の応答の形。scripts/ml/analogy/v16_facts.py）
const bucket = (win) => ({ win });
const SIX = (pairs) => Object.fromEntries(pairs.map((p, i) => [String(i + 1), bucket(p)]));
const VC_KEY = "VC:18:2-1-3-0:1A1";
const factsData = (over = {}) => ({
  status: "exhibition_ready",
  today: {
    scope_keys: { 1: { VC: VC_KEY } }, classes: ["A1", "A2", "A1", "B1", "B1", "A1"], round: "other",
    series_runs_before_today: [3, 3, 3, 3, 3, 3],
    items: {
      nat_win: { values: [6.12, 5.51, 6.17, 4.85, 4.8, 5.77] },
      series_score: { values: [3, 5, 6, 7, 4, 8] },
    },
    ...over.today,
  },
  facts: {
    [VC_KEY]: {
      n: 5511, period: ["2019-04-01", "2026-12-01"], usual: { 1: { win: [3984, 5511] } },
      by: { 1: {
        nat_win: SIX([[900, 1000], [1235, 1752], [800, 1200], [700, 1100], [600, 1000], [200, 600]]),
        series_score: SIX([[900, 1000], [800, 1100], [700, 1100], [600, 1000], [400, 900], [285, 454]]),
        exh_time: SIX([[900, 1000], [800, 1100], [700, 1100], [600, 1000], [400, 900], [285, 454]]),
      } },
    },
  },
  exhibition: over.exhibition ?? null,
});

const rec = (boatNumber, actualCourse) => ({ boatNumber, actualCourse, raceId: "2026-11-01-21-01" });
const repeat = (n, r) => Array.from({ length: n }, () => r);

// 取得済みの節（公式の得点率一覧つき）。1001 は3走、1002・1003 は2走で同率、1004 は1走、1005 は今節初戦、1006 は賞典除外
const board = () => ({
  entries: players.map((p) => ({ racerId: p.racerId, playerName: p.name, raceId: "2026-12-01-21-01", raceStage: "予選" })),
  officialByRacer: {
    1001: { total_points: 18, placements: "453" },
    1002: { total_points: 20, placements: "11" },
    1003: { total_points: 20, placements: "11" },
    1004: { total_points: 1, placements: "6" },
    1006: { total_points: 120, placements: "11", penalty_points: 99 },
  },
  currentStage: "予選", prelimEndRaceId: null,
});

for (const lang of LANGS) {
  const dict = loadLocale(lang);
  const t = makeT(dict);
  const ja = lang === "ja";
  const at = (s) => `[${lang}] ${s}`;

  // イン崩れ注意度
  const ic = inCautionLines(t, IC)?.join("\n") ?? "";
  check(at("注意度: 段の見出し"), ic.startsWith(`### ${dict.inCaution.title}: ${dict.inCaution.level.mid}`), ic);
  check(at("注意度: 割合・全レース・件数・期間"),
    ic.includes("37%") && ic.includes("45%") && ic.includes("57,679") && ic.includes("2019/4/1") && ic.includes("2026/12/1"), ic);
  check(at("注意度: 勝率差の帯"), ic.includes("−0.5") && ic.includes("0.0"), ic);
  if (ja) check("[ja] 注意度の行", ic.includes("- 1号艇が1着を逃したのは 37%（全レース 45%）"), ic);
  check(at("注意度: 値が無ければ出さない"), inCautionLines(t, null) === null);
  check(at("注意度: 帯が壊れた値は出さない"), inCautionLines(t, { ...IC, band: null }) === null);
  const low = inCautionLines(t, { ...IC, lowSample: true, round: "junyu" }).join("\n");
  check(at("注意度: 準優の断りと件数の少なさ"),
    low.includes(dict.inCaution.noteJunyu) && low.includes(t("inCaution.noteLowSample", { n: "57,679" })), low);

  // 差がつく材料
  const facts = factsLines(t, factsData(), false)?.join("\n") ?? "";
  check(at("材料: 見出し"), facts.startsWith(`### ${dict.aiCopy.researchFactsHeading}`), facts);
  check(at("材料: 範囲全体の1号艇の率と件数と期間"),
    facts.includes("72.3%") && facts.includes("3,984/5,511") && facts.includes("2019/4/1"), facts);
  if (ja) {
    check("[ja] 材料: 全国勝率の行（今日の値・6艇中の順位・同じ順位のときの率と件数）",
      facts.includes("| 全国勝率 | 6.12（6艇中2位） | 70%（1,235/1,752件） |"), facts);
    check("[ja] 材料: 今節の着順点は単位つき・一番低いは6位", facts.includes("| 3.00点（6艇中6位） | 63%（285/454件） |"), facts);
    check("[ja] 材料: 列の見出し", facts.includes("| 項目 | 1号艇の今日 | 今日と同じ順位のときの1号艇の1着率 |"), facts);
  }
  check(at("材料: 展示前は展示タイムの行を入れない"), !facts.includes(dict.aiPredictionTab.analogy.facts.items.exh_time.label), facts);
  const post = factsLines(t, factsData({ exhibition: { exh_time: [6.7, 6.75, 6.8, 6.78, 6.76, 6.74] } }), true).join("\n");
  check(at("材料: 展示後は展示タイムの行を入れる"), post.includes(dict.aiPredictionTab.analogy.facts.items.exh_time.label), post);
  const first = factsLines(t, factsData({ today: { series_runs_before_today: [0, 0, 0, 0, 0, 0] } }), false).join("\n");
  const seriesLabel = dict.aiPredictionTab.analogy.facts.items.series_score.label;
  check(at("材料: 節の初日は今節の着順点を入れない"), !first.includes(seriesLabel) && facts.includes(seriesLabel), first);
  const fin = factsLines(t, factsData({ today: { round: "yusho" } }), false).join("\n");
  check(at("材料: 優勝戦の日は今節の着順点を入れない"), !fin.includes(seriesLabel), fin);
  const noToday = factsData();
  delete noToday.today.items.nat_win;
  check(at("材料: 今日の値が無い項目は —"),
    factsLines(t, noToday, false).join("\n").includes(`| ${dict.aiPredictionTab.analogy.facts.items.nat_win.label} | — | — |`));
  check(at("材料: 応答に今日・集計が無ければ出さない"),
    factsLines(t, null, false) === null && factsLines(t, { status: "not_saved" }, false) === null);

  // 進入の割合
  const records = {
    1001: repeat(5, rec(1, 1)),
    1002: [...repeat(7, rec(2, 2)), ...repeat(3, rec(2, 1))],
    1003: [],
  };
  const noRacer = players.map((p) => (p.number === 4 ? { ...p, racerId: null } : p));
  const entry = entryLines(t, noRacer, records, RACE_ID)?.join("\n") ?? "";
  check(at("進入: 見出しと注記"), entry.startsWith(`### ${dict.aiCopy.researchEntryHeading}\n- ${t("beforeInfo.entryDistNote")}`), entry);
  if (ja) {
    check("[ja] 進入: 前づけ0は書かない", entry.includes("- 1号艇 選手1: 枠なり 100% / 1枠で5走\n"), entry);
    check("[ja] 進入: 枠なり・前づけ・走数", entry.includes("- 2号艇 選手2: 枠なり 70% / 前づけ 30% / 2枠で10走\n"), entry);
    check("[ja] 進入: 取得済みで走が無い", entry.includes("- 3号艇 選手3: この枠での出走なし\n"), entry);
    check("[ja] 進入: 選手が不明・未取得は —", entry.includes("- 4号艇 選手4: —\n") && entry.includes("- 5号艇 選手5: —\n"), entry);
  }
  check(at("進入: 全艇が値なしなら出さない"), entryLines(t, players.map((p) => ({ ...p, racerId: null })), {}, RACE_ID) === null);

  // 今節の走
  const meet = meetLines(t, players, board(), RACE_ID)?.join("\n") ?? "";
  check(at("今節: 見出し"), meet.startsWith(`### ${dict.aiCopy.researchMeetHeading}`), meet);
  if (ja) {
    check("[ja] 今節: 列の見出し", meet.includes("| 艇・選手 | 着順 | 得点率（節内順位） |"), meet);
    check("[ja] 今節: 着順の並びと得点率・順位", meet.includes("| 1号艇 選手1 | 4・5・3 | 6.00（3位） |"), meet);
    check("[ja] 今節: 同率と3走未満", meet.includes("| 2号艇 選手2 | 1・1 | ⚠10.00（1位タイ） |"), meet);
    check("[ja] 今節: 1走", meet.includes("| 4号艇 選手4 | 6 | ⚠1.00（4位） |"), meet);
    check("[ja] 今節: 今節初戦", meet.includes("| 5号艇 選手5 | 今節初戦 | — |"), meet);
    check("[ja] 今節: 賞典除外は得点率を出さず理由を書く", meet.includes("| 6号艇 選手6 | 1・1 | —（賞典除外） |"), meet);
    check("[ja] 今節: ⚠ の説明", meet.includes("- ⚠ は3走未満（得点率がまだ荒い）。"), meet);
  }
  check(at("今節: 初日で誰も走っていなければ出さない"),
    meetLines(t, players, { ...board(), officialByRacer: {} }, RACE_ID) === null && meetLines(t, players, null, RACE_ID) === null);

  // 節をつなぐ
  const part = (name, lines, failed = false) => ({ name, lines, failed });
  const all = buildResearchSection(t, [part("a", ["### A", "- x"]), part("b", null, true), part("c", ["### C"])]);
  check(at("つなぎ: 見出し・失敗の断り・各節・保証しない断り"),
    all.startsWith(`## ${dict.aiCopy.researchHeading}\n\n${t("aiCopy.researchFailedNote", { items: "b" })}\n\n### A\n- x\n\n### C`) &&
      all.endsWith(`※${dict.inCaution.disclaimer}`), all);
  check(at("つなぎ: 値も失敗も無ければ節ごと出さない"), buildResearchSection(t, [part("a", null), part("b", null)]) === "");
  const onlyFail = buildResearchSection(t, [part("a", null, true)]);
  check(at("つなぎ: 全部失敗でも断りだけは出し、保証しない断りは付けない"),
    onlyFail.includes(t("aiCopy.researchFailedNote", { items: "a" })) && !onlyFail.includes(dict.inCaution.disclaimer), onlyFail);

  // 訳し漏れ・禁止語・的中を示唆する語
  const everything = [ic, low, facts, post, entry, meet, all, onlyFail].join("\n");
  check(at("訳し漏れ（キー・{{}}・undefined・NaN）が無い"),
    !/aiCopy\.|inCaution\.|meetTab\.|beforeInfo\.|aiPredictionTab\.|\{\{|undefined|NaN|\[object Object\]/.test(everything), everything.slice(0, 300));
  check(at("「競艇」が無い"), !everything.includes("競艇"));
  check(at("的中・回収を示唆する語が無い"),
    !/的中|当た|勝てる|儲|稼|回収率|狙い目|guaranteed|적중|명중|必中|穩賺/i.test(everything));
  if (lang === "zh-TW") check("[zh-TW] 「・」を使わない", !/・/.test(JSON.stringify(
    Object.fromEntries(Object.entries(dict.aiCopy).filter(([k]) => k.startsWith("research"))))));
}

check("渡す範囲の2段が定義されている",
  AI_COPY_SCOPE.TABLE === "table" && AI_COPY_SCOPE.RYUJIN === "ryujin" && Object.isFrozen(AI_COPY_SCOPE));

// 6艇の表から単勝回収率の行を外した（AI が「回収率が高い＝買い」と読むため）。展示前の1行は新しい文
const premise = loadLocale("ja").aiCopy.premiseExhibitionUnpublished;
check("[ja] 展示前の行: 展示前と、コピーし直すと入ることと、括弧の90日平均の説明",
  premise.startsWith("展示: 展示前（") && premise.includes("コピーし直すと入る") && premise.includes("括弧付きの過去90日平均"), premise);

// 単勝回収率の行は6艇の表に出さない（オーナー承認 2026-12-02。AI が「回収率が高い＝買い」と読むため）。
// 関数の有無でなく、製品が実際に並べる行を見る（行を足し戻す変異で落ちる）
for (const lang of LANGS) {
  const t = makeT(loadLocale(lang));
  const rows = buildAiCopyRows(t, players, {}, { rows: new Map(), currentMeet: new Set() }, RACE_ID, null, { status: "ready", rows: [] });
  check(`[${lang}] 6艇の表に単勝回収率の行が無い`, Array.isArray(rows) && rows.length > 0 &&
    !rows.some((r) => r.key === "returnRate" || r.label === t("dataTable.rowReturnRate")),
    JSON.stringify((rows ?? []).map((r) => r.key)));
}

// 新しい鍵が4言語に揃っている（追加だけで足す）
const keys = (l) => Object.keys(loadLocale(l).aiCopy).filter((k) => k.startsWith("research")).sort().join(",");
for (const l of LANGS) check(`[${l}] research* の鍵が ja と同じ`, keys(l) === keys("ja") && keys(l).length > 0);

if (failures.length > 0) {
  console.error(`❌ verify-ai-copy-research: ${failures.length}件失敗`);
  failures.forEach((f) => console.error(`  - ${f}`));
  process.exit(1);
}
console.log(`✅ verify-ai-copy-research: ${LANGS.length}言語で龍神の集計の節の検証に合格`);
