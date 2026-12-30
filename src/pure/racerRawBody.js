/**
 * 選手ページの生の HTML の本文。取得の間に合わない読み手に、名前・級・公式成績を残すための短い形で、
 * React の最初の描画が置き換える（画面の class は写さない）。値と丸めは画面の関数・表示と同じ。副作用なし
 */
import { buildPeriodRows, buildRacerSummary, periodNameOf } from "./racerOfficialPeriodStats.js";

const PERIOD_LIMIT = 4;

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const rate = (v) => (v === null || v === undefined ? "-" : v.toFixed(2));
// 画面の期別成績の表と同じく、小数1桁で切り捨てる
const pct = (v) => (v === null || v === undefined ? "-" : `${(Math.floor(v * 10 + 1e-9) / 10).toFixed(1)}%`);

// 今の期の成績の文。今日の期の行が無い・出走0なら「出走なし」（画面の要約の枠と同じ）
function currentSentence(summary, today) {
  if (summary) {
    const facts = [
      `勝率 ${rate(summary.winRate)}`,
      `2連対率 ${pct(summary.top2Rate)}`,
      `平均ST ${rate(summary.avgSt)}`,
      summary.fCount === null ? null : `F ${summary.fCount}`,
    ].filter(Boolean);
    return `${summary.rangeJa}の成績（${summary.starts}走、公式の呼び名「${summary.label}」）: ${facts.join("・")}`;
  }
  const name = today ? periodNameOf(today) : null;
  return name ? `${name.rangeJa}（公式の呼び名「${name.label}」）は出走なし` : null;
}

function periodTable(rows) {
  if (rows.length === 0) return "";
  const body = rows.map((r) => {
    const head = `<th scope="row">${escapeHtml(r.label)}（${escapeHtml(r.range)}）</th>`;
    if (r.starts === 0) return `<tr>${head}<td colspan="4">出走なし</td></tr>`;
    const cells = [rate(r.winRate), pct(r.top2Rate), r.starts, rate(r.avgSt)];
    return `<tr>${head}${cells.map((v) => `<td>${escapeHtml(v)}</td>`).join("")}</tr>`;
  });
  const columns = ["期（集計期間）", "勝率", "2連対率", "出走", "平均ST"];
  const header = columns.map((c) => `<th scope="col">${c}</th>`).join("");
  return `<table><thead><tr>${header}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}

/**
 * @param {{profile: {name: string, branch?: string|null}, grade: string|null, periodRows: object[]}} material
 * @param {string} racerId 登録番号
 * @param {string|null} today JST の今日（公式が今日使っている期を選ぶ）。null は出走のある最新の期
 */
export function racerRawBodyHtml({ profile, grade, periodRows }, racerId, today = null) {
  const summary = buildRacerSummary(periodRows, today);
  const facts = [
    `登録番号 ${racerId}`,
    profile.branch ? `${profile.branch}支部` : null,
    grade ?? summary?.grade ?? null,
  ].filter(Boolean);
  const sentence = currentSentence(summary, today);
  return [
    `<div data-raw-body="racer:${escapeHtml(racerId)}">`,
    `<h1 translate="no">${escapeHtml(profile.name.replace(/\s+/g, ""))}</h1>`,
    `<p translate="no">${escapeHtml(facts.join("・"))}</p>`,
    sentence ? `<p>${escapeHtml(sentence)}</p>` : "",
    periodTable(buildPeriodRows(periodRows).slice(0, PERIOD_LIMIT)),
    "</div>",
  ].join("");
}
