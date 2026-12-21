/**
 * 選手の満年齢（選手ページの PC の見出し、pc-zero 4/5）。生年月日と今日（どちらも "YYYY-MM-DD"、今日は JST）から数える。
 * 誕生日の当日に1つ増える。どちらかが無い・形が違うときは null
 * @param {string|null|undefined} birthDate
 * @param {string|null|undefined} today
 * @returns {number|null}
 */
export function racerAgeOn(birthDate, today) {
  const re = /^(\d{4})-(\d{2})-(\d{2})$/;
  const b = re.exec(birthDate ?? "");
  const t = re.exec(today ?? "");
  if (!b || !t) return null;
  const [by, bm, bd] = b.slice(1).map(Number);
  const [ty, tm, td] = t.slice(1).map(Number);
  const beforeBirthday = tm < bm || (tm === bm && td < bd);
  const age = ty - by - (beforeBirthday ? 1 : 0);
  return age >= 0 ? age : null;
}
