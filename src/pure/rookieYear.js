/**
 * 選手ページの新人の札: 公式の登録期から「1年目・2年目」を決める（オーナー 2026-12-17「登録期で判定して『1年目・2年目』と出す」）。
 * 養成所は1年で、期は年に2回（偶数期は5月、奇数期は11月ごろデビュー）なので、最新の期とその1つ前を1年目、2〜3期前を2年目とみなす。
 * 外枠の警報の新人（最初の出走から730日、scripts/lib/rookieDaily.js）とは判定が違い、対象が少しずれる。
 */

/** 登録期の文字列（「43期」）を数にする。読めなければ null */
export function parseRegistrationPeriod(text) {
  const m = /^\s*(\d+)\s*期\s*$/.exec(String(text ?? ""));
  return m ? Number(m[1]) : null;
}

/** 全選手の登録期の最大値（最新の期）。読める期が1つも無ければ null */
export function latestRegistrationPeriod(periods) {
  const nums = periods.map(parseRegistrationPeriod).filter((n) => n !== null);
  return nums.length === 0 ? null : Math.max(...nums);
}

/**
 * @param {string|null|undefined} period その選手の登録期（「43期」）
 * @param {number|null} latest 最新の期
 * @returns {1|2|null} 1年目・2年目。どちらでもない・期が取れないときは null
 */
export function rookieYearOf(period, latest) {
  const n = parseRegistrationPeriod(period);
  if (n === null || latest === null) return null;
  const behind = latest - n;
  if (behind < 0) return null;
  if (behind <= 1) return 1;
  if (behind <= 3) return 2;
  return null;
}
