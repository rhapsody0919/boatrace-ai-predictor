// 「?」の一番上の意味の段（indicator-parts/plan.md §14、オーナー 2026-11-30）。
// 「?」のキー（termHints.*）→ 意味の辞書（locales の termMeanings.*、{ title, text }）の語。
// 同じ語の「?」はどの画面でも同じ意味の文を引く（画面ごとに書き分けない）。文の土台は思考アシストの GLOSSARY
// （src/data/thinkingAssistCopy.js）。語を足すときは hints-rule-proposal.md §5 の表の順に、意味40字まで
export const TERM_MEANING_OF = Object.freeze({
  avgSt: "avgSt",
  avgStOfficialPeriod: "avgSt",
  avgSt30: "avgSt",
});
