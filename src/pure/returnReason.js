/**
 * 初回の訪問者に次に来る理由を渡す案内「今節の続き」の純関数（docs/design/return-reason/spec.md）。
 *
 * 端末の中に3つ持つ（boatai-user: はキャッシュの全削除で消えない）:
 * - first-day: この端末で初めて来た日（JST の YYYY-MM-DD）か "legacy"（公開より前から来ている端末）。同意に依らず保存
 * - return-card: { v, arm, viewed, dismissed }。arm は出す条件を初めて満たしたときに乱数で1回決める（on は出す・off は出さない）
 * - return-effect: { v, start, arm, done }。Cookie に同意した端末だけ（gtag が無ければ呼び手が書かない）
 * 「出す条件」は on・off で同じこの1つの関数（ずれると組を比べられない）。時計と乱数は読まない（呼び手が渡す）
 */
export const FIRST_DAY_KEY = "boatai-user:first-day";
export const RETURN_CARD_KEY = "boatai-user:return-card";
export const RETURN_EFFECT_KEY = "boatai-user:return-effect";
/** 今の案（rc_cell の案の部分）。6選手の案は承認の範囲外 */
export const RETURN_VARIANT = "meet";
/** 再訪を数える最後の日（初回の日の翌日〜6日後） */
export const RETURN_EFFECT_LAST_DAY = 6;
export const LEGACY = "legacy";
/**
 * 受け付けの最後の日（JST の YYYY-MM-DD、含む）。過ぎたら新規の割り付けと return_effect_start を止め、既に入った端末の
 * return_effect だけ送る（分子と分母の期間をそろえる。data-scientist 2026-12-03）。公開 2026-12-06 から6週（42日）の最後の日
 */
export const RETURN_INTAKE_END = "2027-01-16";

const OWN_KEYS = [FIRST_DAY_KEY, RETURN_CARD_KEY, RETURN_EFFECT_KEY];
const LEGACY_KEYS = ["boatai:cookie-consent", "boatai:visited-before"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v) => typeof v === "string" && DATE_RE.test(v);
const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / 86400000;
const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

/**
 * 読み込みの最初に呼ぶ。first-day が無ければ書く値（今日か legacy）、あれば null。
 * 既存の印（同意の答え・トップの訪問の印・ほかの boatai-user: の保存）があれば legacy（公開の日に既存の端末を新規に見せない）
 * @param {string|null} raw first-day の今の値
 * @param {string[]} keys localStorage にある名前の全部
 * @param {string} today JST の YYYY-MM-DD
 */
export function firstDayToWrite(raw, keys, today) {
  if (raw != null) return null;
  const legacy = keys.some(
    (k) => LEGACY_KEYS.includes(k) || (k.startsWith("boatai-user:") && !OWN_KEYS.includes(k)),
  );
  return legacy ? LEGACY : today;
}

/** return-card の文字列 → 記録か null（無い・壊れた） */
export function parseReturnCard(raw) {
  if (raw == null) return null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (v === null || typeof v !== "object" || v.v !== 1) return null;
  if (v.arm !== "on" && v.arm !== "off") return null;
  if (typeof v.viewed !== "boolean" || typeof v.dismissed !== "boolean") return null;
  return v;
}

/** 乱数（0 以上 1 未満）で組を決めた新しい記録。半々（オーナー 2026-12-03） */
export function newReturnCard(random) {
  return { v: 1, arm: random < 0.5 ? "on" : "off", viewed: false, dismissed: false };
}

/**
 * 出す条件（on・off で同じ）。満たさなければ理由の文字列、満たせば null
 * @param {object} p
 * @param {string|null} p.firstDay first-day の値（読めなければ null）
 * @param {string} p.today JST の YYYY-MM-DD
 * @param {string} p.raceDate 見ているレースの日
 * @param {number} p.favoriteCount ☆の数（選手と会場の和）
 * @param {string|null} p.seriesStart 節の初日（race_series.start_date。取れなければ null）
 * @param {string|null} p.seriesEnd 節の終わりの日（race_series.end_date。取れなければ null）
 * @param {number|null} p.seriesDay そのレースの日目（公式の series_day）
 * @param {boolean|null} p.isFinalDay そのレースの最終日の印（公式の is_final_day）
 * @param {boolean} p.dismissed 閉じたか
 * @param {string|null} [p.intakeEnd] 受け付けの最後の日（既定は RETURN_INTAKE_END）
 */
export function returnCardBlocker({
  firstDay, today, raceDate, favoriteCount, seriesStart, seriesEnd, seriesDay, isFinalDay, dismissed,
  intakeEnd = RETURN_INTAKE_END,
}) {
  if (firstDay !== today) return "not_new";
  if (intakeEnd != null && today > intakeEnd) return "closed";
  if (raceDate !== today) return "not_today";
  if (favoriteCount !== 0) return "has_favorite";
  if (!isDate(seriesStart) || !isDate(seriesEnd)) return "no_series";
  if (isFinalDay === true || daysBetween(today, seriesEnd) < 1) return "final_day";
  // race_series は月間の予定で、順延しても日程が直らない（scheduleQueries.js の getSeriesOfDate）。
  // 公式の日目が予定の暦の日目と違えば順延があったので、優勝戦の日と「あと N 日」がずれる。出さない（ファン評価 2026-12-03）
  if (!Number.isInteger(seriesDay)) return "no_series_day";
  if (seriesDay !== daysBetween(seriesStart, today) + 1) return "postponed";
  if (dismissed) return "dismissed";
  return null;
}

/** 優勝戦の日までの日数（今日を含めない）と月・日・曜日の番号（0=日） */
export function finalDayInfo(today, seriesEnd) {
  const [y, m, d] = seriesEnd.split("-").map(Number);
  return {
    daysLeft: daysBetween(today, seriesEnd),
    month: m,
    day: d,
    weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
  };
}

/** return-effect の文字列 → 記録か null */
export function parseReturnEffect(raw) {
  if (raw == null) return null;
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (v === null || typeof v !== "object" || v.v !== 1) return null;
  if (!isDate(v.start) || (v.arm !== "on" && v.arm !== "off") || typeof v.done !== "boolean") return null;
  return v;
}

/** 出す条件を初めて満たした → { state, event }。記録があれば（壊れていても）何もしない */
export function startReturnEffect(raw, { today, arm }) {
  if (raw != null) return { state: null, event: null };
  return {
    state: { v: 1, start: today, arm, done: false },
    event: { name: "return_effect_start", params: { rc_cell: `${arm}_${RETURN_VARIANT}` } },
  };
}

/**
 * 読み込みの最初のページ表示 → { state, event }。翌日〜6日後の最初の1回だけ return_effect を送って閉じる。
 * 7日後以降は送らずに閉じる。fav は送る時点で☆が1つ以上あるか
 */
export function visitReturnEffect(raw, { today, favoriteCount }) {
  const s = parseReturnEffect(raw);
  if (!s || s.done) return { state: null, event: null };
  const d = daysBetween(s.start, today);
  if (d < 1) return { state: null, event: null };
  if (d > RETURN_EFFECT_LAST_DAY) return { state: { ...s, done: true }, event: null };
  const fav = favoriteCount > 0 ? "fav" : "nofav";
  return {
    state: { ...s, done: true },
    event: { name: "return_effect", params: { rc_cell: `${s.arm}_${RETURN_VARIANT}_${fav}_${d}` } },
  };
}
