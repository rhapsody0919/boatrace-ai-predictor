/** 選手ニュースの記事の日付（published_at、無ければ掲載日 created_at）の「YYYY-MM-DD」。読めなければ null */
export function newsDateKey(item) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(item.published_at ?? item.created_at ?? "");
  return m ? m[1] : null;
}

/** 「2026年8月25日」。読めなければ null */
export function formatNewsDate(item) {
  const key = newsDateKey(item);
  if (!key) return null;
  const [y, m, d] = key.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

/**
 * 記事を出す日数の上限。掲載から90日を過ぎた記事は出さない。
 * 目安（根拠なし）、オーナー承認 2026-12-16
 */
export const NEWS_MAX_AGE_DAYS = 90;

const DAY_MS = 86400000;

/** 記事の日付から today（JST の「YYYY-MM-DD」）までの日数。日付が読めなければ null */
export function newsAgeDays(item, today) {
  const key = newsDateKey(item);
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  return Math.round((Date.parse(today) - Date.parse(key)) / DAY_MS);
}

/** 上限以内（90日目まで）の記事だけにする。日付が読めない記事は、古さが分からないので出さない */
export function filterFreshNews(news, today) {
  return (news ?? []).filter((item) => {
    const age = newsAgeDays(item, today);
    return age !== null && age <= NEWS_MAX_AGE_DAYS;
  });
}

/** 今日（JST）の「YYYY-MM-DD」。表示側が new Date() を渡す口 */
export function todayJstKey(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(now);
}
