#!/usr/bin/env node
/**
 * ボット向け /today の選手の節（逃げ・まくり・逃がし）のカードが、締切のずれ・中止があった日も人の画面と同じ行・締切・件数・並びになることを守る。
 *
 * 人の側は画面の部品と hook（useDigestResultLines・DigestRateSections）を esbuild で束ねて静的に描く。結果の取得と訳だけ偽物。
 * 材料は合成で、ネットワークに繋がない。2027-01-02 に本番の照合が「締切 15:30」（ボットだけ朝の締切）で落ちた。
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { respondTodayPage } from "../../api/_lib/botToday.js";

const DATE = "2026-11-20";
const NOW = Date.parse(`${DATE}T08:00:00+09:00`);
const t = (key) => key;
const pad = (n) => String(n).padStart(2, "0");
const id = (v, n) => `${DATE}-${pad(v)}-${pad(n)}`;

const row = (section, rank, [venue_code, race_number], start_time, course) => ({
  section, rank, race_id: id(venue_code, race_number), venue_code, race_number, start_time, course, boat_number: course, racer_id: 4000 + rank, racer_name: "試験　選手", grade: "A1",
  metric_value: 70, metric_skill_delta: 5, metric_venue_baseline: 50, sample_size: 50, is_small_sample: false, rate_90d: 70, sample_size_90d: 6, motor_2rate: 30, motor_race_count: 10,
  volatility_percentile: null, in_caution_pct: null, in_caution_n: null, in_caution_level: null, detail: {},
});
// 逃げは8件（初期表示の6枚を超える）。今の締切では 1R と 2R の順が入れ替わる
const rows = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => row("nige", n, [2, n], `1${n}:00:00`, 1)),
  row("makuri", 1, [19, 12], "15:30:00", 3),
  row("nigashi", 1, [4, 1], "10:30:00", 2),
  row("nigashi", 2, [4, 2], "11:00:00", 3), // 3号艇は折りたたみの中
  row("nigashi", 3, [4, 3], "11:30:00", 2),
];
// 今の races。宮島12R（19-12）は本番で落ちた形。2-3 は今の行が無い（朝の値のまま）
const live = [
  { race_id: id(2, 1), start_time: "12:40", cancelled: false },
  { race_id: id(2, 2), start_time: "12:03", cancelled: true },
  { race_id: id(19, 12), start_time: "15:42", cancelled: false },
  { race_id: id(4, 1), start_time: "10:30", cancelled: true },
  { race_id: id(4, 3), start_time: "11:35", cancelled: false },
];
const day = {
  digest_date: DATE, generated_at: `${DATE}T05:30:00+09:00`, venue_count: 3, race_count: 36, window_start: null, window_end: null, window_days: 362,
  notes: { sectionCounts: { nigeCandidates: 12 } },
};

const SCREEN = `
  import { MemoryRouter } from "react-router-dom";
  import { deriveDigestView } from "../../src/hooks/useMorningDigest.js";
  import { useDigestResultLines } from "../../src/components/digest/useDigestResultLines.jsx";
  import { NigeSection, MakuriSection, NigashiSection } from "../../src/components/digest/DigestRateSections.jsx";
  function Sections({ digest, t }) {
    const view = deriveDigestView(digest);
    const { liveLists, resultLine, confirmedOf } = useDigestResultLines(view, true);
    const props = { ...liveLists, day: view.day, t, resultLine, confirmedOf };
    return <><NigeSection {...props} /><MakuriSection {...props} /><NigashiSection {...props} /></>;
  }
  export default (props) => <MemoryRouter><Sections {...props} /></MemoryRouter>;
`;
const fakes = {
  i18n: "export const useTranslation = () => ({ t: (k) => k, i18n: { language: 'ja', resolvedLanguage: 'ja' } }); export const initReactI18next = { type: '3rdParty', init() {} };",
  css: "",
  results: "export const useDigestResults = () => globalThis.__digestResults;",
};
const bundled = await build({
  stdin: { contents: SCREEN, loader: "jsx", resolveDir: fileURLToPath(new URL(".", import.meta.url)) },
  bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic", logLevel: "error",
  define: { "import.meta.env": JSON.stringify({ MODE: "test", DEV: false, PROD: false, BASE_URL: "/" }), "import.meta.glob": "emptyGlob" },
  banner: { js: "const emptyGlob = () => ({});" }, // 記事の一覧（Vite の glob）はこの節に要らない
  plugins: [{
    name: "fakes",
    setup(b) {
      b.onResolve({ filter: /^react-i18next$/ }, () => ({ path: "i18n", namespace: "fake" }));
      b.onResolve({ filter: /\.css$/ }, () => ({ path: "css", namespace: "fake" }));
      b.onResolve({ filter: /\/useDigestResults(\.js)?$/ }, () => ({ path: "results", namespace: "fake" }));
      b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ loader: "js", contents: fakes[a.path] }));
    },
  }],
});
const screen = { exports: {} };
new Function("require", "module", "exports", bundled.outputFiles[0].text)(createRequire(import.meta.url), screen, screen.exports);

const textOf = (el) => el?.textContent.trim() ?? null;
/** 節ごとの {題, 件数, カード}。「うち確定 N件」はボットが結果を取りに行かないので比べない */
const sectionsOf = (html, pick) =>
  [...new JSDOM(html).window.document.querySelectorAll("section")]
    .filter((s) => s.querySelector("h2")?.textContent.includes("選手"))
    .slice(0, 3)
    .map((s) => ({ title: textOf(s.querySelector("h2")), ...pick(s) }));

const humanSections = (digestResults) => {
  globalThis.__digestResults = digestResults;
  const sections = Object.groupBy(rows, (r) => r.section);
  const html = renderToStaticMarkup(createElement(screen.exports.default, { digest: { state: "generated", day, sections }, t }));
  return sectionsOf(html, (s) => ({
    count: textOf(s.querySelector(".digest-section__count")).replace(/（うち確定\d+件）/, ""),
    cards: [...s.querySelectorAll(":scope > .digest-grid .digest-card")].map((c) => ({
      race: textOf(c.querySelector(".digest-card__race")),
      deadline: textOf(c.querySelector(".digest-card__deadline")),
      href: c.querySelector("a").getAttribute("href"),
    })),
  }));
};
const botPage = async (readDayRaces, digestRows = rows) => {
  const res = await respondTodayPage({ method: "GET" }, {
    getDigest: async () => ({ day, rows: digestRows }), now: () => NOW, getT: async () => t, getSiteJsonLd: async () => [], readDayRaces,
  });
  assert.equal(res.status, 200);
  return res.body;
};
const botSections = (html) => sectionsOf(html, (s) => ({
  count: textOf(s.querySelector("h2 + span")),
  cards: [...s.querySelectorAll("li")].map((li) => ({
    race: textOf(li.querySelector("a")), deadline: textOf(li.querySelector("span")), href: li.querySelector("a").getAttribute("href"),
  })),
}));

const ready = {
  results: new Map(), error: null, loaded: true,
  cancelledRaceIds: new Set(live.filter((r) => r.cancelled).map((r) => r.race_id)),
  startTimes: new Map(live.map((r) => [r.race_id, `${r.start_time}:00`])),
};
const human = humanSections(ready);
const bot = botSections(await botPage(async () => live));
// 比べる前に、人の側が狙いの形で描けていること（空どうしの一致で通さない）
assert.deepEqual(human.map((s) => [s.count, s.cards.length]), [["上位8件 / 12件", 6], ["1件", 1], ["2件", 2]]);
assert.equal(human[1].cards[0].deadline, "締切 15:42", "人の画面は今の締切");
assert.deepEqual(bot, human, "締切のずれ・中止があっても、ボット向けは人の画面と同じ行・締切・件数・並び");

const quiet = console.error;
console.error = () => {};
const botMorning = botSections(await botPage(async () => { throw new Error("読めない"); }));
console.error = quiet;
assert.equal(botMorning[1].cards[0].deadline, "締切 15:30", "今の値が読めない時は朝の締切");
assert.deepEqual(botMorning, humanSections({ results: new Map(), cancelledRaceIds: new Set(), error: new Error("読めない"), loaded: true }), "読めない時も人の画面と同じ");

// 注意度の無い日の注目レースは朝の保存の行。これにも今の締切を当てる（人の画面の liveRow と同じ）
const withFeatured = await botPage(async () => live, [...rows, { ...row("featured", 1, [19, 12], "15:30:00", 3), reason: null }]);
assert.ok(withFeatured.split("<h2>今日の注目レース</h2>")[1].split("</section>")[0].includes("締切 15:42"), "朝の保存の注目レースも今の締切");

console.log("✅ verify-bot-today-live-list: すべて通過");
