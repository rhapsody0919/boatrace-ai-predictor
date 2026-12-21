/**
 * /my の効きの記録（docs/design/my-dashboard/spec.md §6 の my_effect_start・my_effect）の純関数。
 *
 * 端末の中に1つだけ記録を持つ: 初めて /my を開いた日 i（JST）・その前6日（i-6〜i-1）に来た日数・
 * i の時の入口・i〜i+6 に部品を足したか・i+1〜i+6 に来た日。i+7〜i+13 の最初の来訪で1回だけ送る。
 * 後の日は visit-days（直近7日しか持たない）に頼らず自分で持つ（i+7 の来訪が遅れても消えない）。
 * 時計は読まない（today は呼び手が渡す JST の YYYY-MM-DD）。人の識別子・選手や会場の ID は持たない
 */
import { nextVisitDays } from "./visitDays.js";

export const MY_EFFECT_KEY = "boatai-user:my-effect";
export const MY_EFFECT_WINDOW_DAYS = 7;
/** i+13 を過ぎても戻らなければ送らずに閉じる（目安、根拠なし。期限が無いと組の母数が読む日で動く。measurement-planner 2026-12-01） */
export const MY_EFFECT_SEND_LAST_DAY = 13;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;
const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
const isDate = (v) => typeof v === "string" && DATE_RE.test(v);
const isCount = (v) => Number.isInteger(v) && v >= 0 && v < MY_EFFECT_WINDOW_DAYS;

/** 保存の文字列 → 記録か null（無い・壊れた）。壊れた記録は無い物として扱い、上書きしない */
export function parseMyEffect(raw) {
  if (raw == null) return null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (v === null || typeof v !== "object" || v.v !== 1) return null;
  if (!isDate(v.start) || !isCount(v.before) || typeof v.entry !== "string") return null;
  if (typeof v.added !== "boolean" || typeof v.done !== "boolean") return null;
  if (!Array.isArray(v.after) || !v.after.every(isDate)) return null;
  return v;
}

/**
 * /my を開いた → { state, event }。記録が無ければ日 i を始め、my_effect_start を送る。
 * 前の日数は visit-days の i-6〜i-1（今日は数えない）。既に記録がある・壊れていれば何もしない
 */
export function openMyEffect(raw, { today, visitDaysRaw, entry }) {
  if (raw != null) return { state: null, event: null };
  const { days } = nextVisitDays(visitDaysRaw, new Date(`${today}T12:00:00+09:00`));
  const before = days.filter((d) => d < today).length;
  const state = { v: 1, start: today, before, entry, added: false, after: [], done: false };
  return { state, event: { name: "my_effect_start", params: { my_entry: entry, my_effect_cell: `start_${before}` } } };
}

/** 部品を足した → { state, event: null }。i〜i+6 の間で、まだ added でない時だけ記録を変える */
export function addMyEffect(raw, today) {
  const none = { state: null, event: null };
  const s = parseMyEffect(raw);
  if (!s || s.done || s.added) return none;
  const d = daysBetween(s.start, today);
  if (d < 0 || d >= MY_EFFECT_WINDOW_DAYS) return none;
  return { state: { ...s, added: true }, event: null };
}

/**
 * その読み込みの最初のページ表示 → { state, event }。
 * i+1〜i+6 なら来た日を足す。i+7〜i+13 の最初の来訪で my_effect を1回送り、done にする。
 * i+14 以降は送らずに done にする（読む側は「起点 ≤ 読む日−14」の組だけを使う）
 */
export function visitMyEffect(raw, today) {
  const s = parseMyEffect(raw);
  if (!s || s.done) return { state: null, event: null };
  const d = daysBetween(s.start, today);
  if (d >= 1 && d < MY_EFFECT_WINDOW_DAYS) {
    if (s.after.includes(today)) return { state: null, event: null };
    return { state: { ...s, after: [...s.after, today].sort() }, event: null };
  }
  if (d < MY_EFFECT_WINDOW_DAYS) return { state: null, event: null };
  if (d > MY_EFFECT_SEND_LAST_DAY) return { state: { ...s, done: true }, event: null };
  const after = s.after.filter((x) => {
    const n = daysBetween(s.start, x);
    return n >= 1 && n < MY_EFFECT_WINDOW_DAYS;
  }).length;
  const cell = `${s.added ? "added" : "opened"}_${s.before}_${after}`;
  return { state: { ...s, done: true }, event: { name: "my_effect", params: { my_effect_cell: cell, my_entry: s.entry } } };
}

/**
 * GA4 のユーザー範囲の my_user（spec §6 の (b)）。none: 記録が無い・壊れた／opened: /my を開いた／
 * added: i〜i+6 の窓の中で部品を足した（my_effect_cell の group と同じ定義。窓の後に足しても opened のまま）。
 * done の後も記録は残るので、値は付き続ける
 */
export function myUserOf(raw) {
  const s = parseMyEffect(raw);
  if (!s) return "none";
  return s.added ? "added" : "opened";
}
