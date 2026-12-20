#!/usr/bin/env node
/**
 * 選手の札の束（src/pure/racerLabels.js の並びと src/components/racer/RacerLabelBundle.jsx）の検査。DB 接続は不要。
 *
 * 守ること（オーナー 2026-12-19「イン屋を先に」）:
 *   - 札の順は F → L → イン屋 → 新人 → 地元（材料の渡し方に依らない）
 *   - 本数が0・無い、新人が1年目・2年目でない、のときは札を出さない
 *   - 札が3つ以上のときだけ「+N」（N＝先頭の2つの残り）が出て、押すと消えて全部が同じ束の中に残る
 *   - 札の根拠は札に書かない（札の字は F1・L1・訳のキー）
 */
import { VENUE_BRANCH, isLocalRacer, racerLabelList } from "../../src/pure/racerLabels.js";
import { STADIUM_NAMES } from "../../src/constants/index.js";
import { renderJsx } from "../lib/renderJsx.js";

let failed = 0;
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const kinds = (facts) => racerLabelList(facts).map((l) => l.kind).join(",");
check(
  "順は F → L → イン屋 → 新人 → 地元",
  kinds({ local: true, rookieYear: 2, inya: true, late: 1, flying: 2 }) === "flying,late,inya,rookie,local",
);
check("イン屋と新人だけならイン屋が先", kinds({ rookieYear: 1, inya: true }) === "inya,rookie");
check(
  "0本・無し・1年目2年目でない新人は出さない",
  kinds({ flying: 0, late: null, rookieYear: null, inya: false, local: false }) === "" && kinds({ rookieYear: 3 }) === "" && kinds() === "",
);
check("F・L の本数を持つ", racerLabelList({ flying: 2, late: 1 }).map((l) => l.n).join(",") === "2,1");

// 地元: 会場（24場）→ 支部の表。全会場が表にあり、選手の支部と同じ会場のときだけ地元
check("会場→支部の表は全24場を持つ", Object.keys(STADIUM_NAMES).every((c) => VENUE_BRANCH[c]) && Object.keys(VENUE_BRANCH).length === 24);
check("東京は江戸川・平和島・多摩川、福岡は若松・芦屋・福岡", [3, 4, 5].every((c) => VENUE_BRANCH[c] === "東京") && [20, 21, 22].every((c) => VENUE_BRANCH[c] === "福岡"));
check("地元は支部が会場の支部と同じときだけ（支部が無い・別の会場は出さない）", isLocalRacer("福岡", 20) && !isLocalRacer("福岡", 19) && !isLocalRacer(null, 20) && !isLocalRacer("福岡", 99));

// 部品: 訳の仕組み（i18next）の初期化の無い警告は試験の外の話なので黙らせる
const original = console.error;
console.error = () => {};
const url = new URL("../../src/components/racer/RacerLabelBundle.jsx", import.meta.url);
const render = async (labels) => (await renderJsx(url, { labels })).container;
const many = await render(racerLabelList({ flying: 1, inya: true, rookieYear: 1, local: true }));
const few = await render(racerLabelList({ inya: true, rookieYear: 1 }));
console.error = original;

const chipKinds = (c) => [...c.querySelectorAll(".rlb__chip")].map((e) => e.dataset.kind).join(",");
check("4つの札は並びのまま全部が DOM にある", chipKinds(many) === "flying,inya,rookie,local");
check("F の札の字は F1", many.querySelector('[data-kind="flying"]')?.textContent === "F1");
check("札が4つなら「+2」のボタンが出る", many.querySelector(".rlb__more")?.textContent === "+2");
check("札が2つ以下なら「+N」は出ない", few.querySelector(".rlb__more") === null);
check("札が無ければ何も出さない", (await render([])).querySelector(".rlb") === null);

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n選手の札の束: すべて OK");
