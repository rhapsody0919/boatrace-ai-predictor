#!/usr/bin/env node
/**
 * グランプリの特集の title・description が検索の語（グランプリ 結果・日程）に合い、画面が出す範囲を超えない: 日ごとの題名だけが「1着の結果」を言い、特集の題名と description は「予想」と言わない。
 * 関数 getGrandPrixPageTitle・getGrandPrixPageDescription を呼んで見る（DB・ネット不要）。日ごとの題名の尾の形は verify-grandprix-title.js が見る。
 */
import { getGrandPrixPageDescription, getGrandPrixPageTitle } from "../../src/utils/pageMeta.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

const EDITION = { year: 2026, venueName: "大村", shortDates: "12/15〜20" };
const base = getGrandPrixPageTitle(EDITION, null).title;
const days = [1, 2, 3, 4, 5, 6].map((day) => getGrandPrixPageTitle(EDITION, { day }).title);
const description = getGrandPrixPageDescription(EDITION);

check("日ごとの題名は頭に「1着の結果と番組｜」を置く（検索の語「グランプリ 結果」、出す範囲は1着だけ）", days.every((t) => t.startsWith("1着の結果と番組｜競艇グランプリ2026 ")), days.join(" / "));
check("特集の題名は「結果」と言わない（開催前・開催後は今年の結果を出さない）", !base.includes("結果"), base);
check("特集の題名に日程の語と年がある", base.includes("日程") && base.includes("グランプリ2026"), base);
check("description に年・会場・日付・日程・番組・1着・過去の優勝戦の結果がある", ["グランプリ（SG）2026", "大村で12/15〜20", "日程", "番組", "1着（号艇・選手名）", "過去の優勝戦の結果"].every((w) => description.includes(w)), description);
check("description は今年の結果をまとめたと言わない", !description.includes("結果をまとめ") && !description.includes("2026の結果"), description);
check("title・description に「予想」・精度の語が無い（予想は出さない）", [base, ...days, description].every((t) => !/予想|的中|精度|回収率/.test(t)));
check("description の年・会場は開催の値から組む", getGrandPrixPageDescription({ year: 2027, venueName: "住之江", shortDates: "12/14〜19" }).includes("グランプリ（SG）2027の日程と番組の特集。住之江で12/14〜19の6日間"));

if (ng.length > 0) {
  console.error(`verify-grandprix-search-terms: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-grandprix-search-terms: OK");
