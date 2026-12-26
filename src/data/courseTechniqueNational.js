/**
 * コース別の決まり手の表の色の物差し（全国の同じコースの値）。null の間は、画面は全国の値と色を出さない。
 * 作り方（本番の読み取りが要るので、人か窓口が回す。このファイルごと上書きされる）:
 *   node --env-file=.env.local scripts/analysis/venue-summary-stats/count-venue-techniques.mjs \
 *     --to=YYYY-MM-DD --out=/tmp/venue-techniques.json --national-js=src/data/courseTechniqueNational.js
 * 形: { from, to, races, courses: { 1..6: { win, sashi, makuri, makurizashi } } }（回数。決まりは scripts/lib/pure/courseTechniqueNational.js）
 */
export const COURSE_TECHNIQUE_NATIONAL = null;
