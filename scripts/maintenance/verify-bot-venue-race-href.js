#!/usr/bin/env node
/**
 * ボット向けの会場ページのレースのリンク先が、人の会場ページのカードの「詳細を見る」と同じであることを守る（ADR 0089 の部分集合）。
 *
 * 2026-11-27 の #3622（イン崩れ注意度の公開）の後、人のカード（VenueRaceBlock）は注意度のあるレースを
 * /race/{id}?tab=aiPrediction に向け、ボット向け（botPageModel の buildVenueModel）は /race/{id} のままで、
 * 本番の bot-html-parity が 11/27 から毎夜赤になった。
 *
 * 見るもの（src の本文は読まず、import して呼んだ・描いた振る舞いで見る）:
 * 1. ボット向けのモデル: 注意度ありは ?tab=aiPrediction、注意度なし・中止確定は素の /race/{id}。en は接頭辞つき
 * 2. 人のカード（VenueRaceBlock を MemoryRouter の中に描く）の .predict-btn の href が、同じレースのモデルの href と一致する
 */
process.env.TZ = "UTC";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import i18next from "i18next";
import { renderJsx } from "../lib/renderJsx.js";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const FIXTURE = path.join(
  repoRoot,
  "scripts/lib/__fixtures__/races-today/races-today-2026-10-11.json",
);
const src = (rel) => new URL(`../../src/${rel}`, import.meta.url);

const { buildVenueModel } = await import(src("utils/botPageModel.js"));
const { transformTodayRaces } = await import(src("utils/todayRaces.js"));
const { getRaceId } = await import(src("utils/raceId.js"));

const ja = JSON.parse(
  readFileSync(path.join(repoRoot, "src/locales/ja/common.json"), "utf8"),
);
await i18next.init({ lng: "ja", resources: { ja: { common: ja } }, defaultNS: "common" });
const t = i18next.getFixedT("ja");

// 会場1の 1R に注意度、2R は注意度なし、3R は注意度があるが中止確定
const json = JSON.parse(readFileSync(FIXTURE, "utf8"));
const venue = json.data.find((v) => (v.place_cd ?? v.placeCd) === 1);
const [r1, r2, r3] = [1, 2, 3].map((n) => venue.races.find((r) => r.raceNo === n));
r1.inCaution = { level: "high", percentile: 0.9 };
r2.inCaution = null;
r3.inCaution = { level: "low", percentile: 0.1 };
r3.cancellationStatus = "confirmed";
r3.result = null;

const today = json.data[0].races[0].date;
const modelOf = (lang) => buildVenueModel(json, 1, { t, lang, today });
const hrefOf = (model, n) => model.races.find((r) => r.raceNumber === n)?.href;
const idOf = (n) => getRaceId({ rawData: venue.races.find((r) => r.raceNo === n) });

// 1. モデル
const jaModel = modelOf("ja");
assert.equal(hrefOf(jaModel, 1), `/race/${idOf(1)}?tab=aiPrediction`, "注意度ありは AI予想タブ");
assert.equal(hrefOf(jaModel, 2), `/race/${idOf(2)}`, "注意度なしは素の詳細");
assert.equal(hrefOf(jaModel, 3), `/race/${idOf(3)}`, "中止確定は注意度があっても素の詳細");
assert.equal(
  hrefOf(modelOf("en"), 1),
  `/en/race/${idOf(1)}?tab=aiPrediction`,
  "en は接頭辞の後にタブ",
);

// 2. 人のカードと同じ
const React = (await import("react")).default;
const routerUrl = new URL(import.meta.resolve("react-router-dom"));
// renderJsx の hook（.jsx の変換）は初めて描いたときに入るので、空の router を1回描いてから部品を import する
await (await renderJsx(routerUrl, { children: null }, { exportName: "MemoryRouter" })).unmount();
const { default: VenueRaceBlock } = await import(
  src("components/venue/VenueRaceBlock.jsx")
);
const transformed = transformTodayRaces(json).data.find((v) => v.placeCd === 1);
for (const n of [1, 2, 3]) {
  const raw = transformed.races.find((r) => r.raceNo === n);
  const id = getRaceId({ rawData: raw });
  const view = await renderJsx(
    routerUrl,
    {
      initialEntries: ["/venue/1"],
      children: React.createElement(VenueRaceBlock, {
        race: { id, raceNumber: raw.raceNo, startTime: raw.startTime, rawData: raw },
        raceHref: `/race/${id}`,
        nowHHMM: "23:59",
      }),
    },
    { exportName: "MemoryRouter" },
  );
  const human = view.container.querySelector(".predict-btn")?.getAttribute("href");
  assert.equal(human, hrefOf(jaModel, n), `${n}R: 人のカードの「詳細を見る」とボット向けが同じ`);
  await view.unmount();
}

console.log("verify-bot-venue-race-href: OK");
process.exit(0);
