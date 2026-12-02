/**
 * 新規コホートの再訪（D1・D7）の取得と集計の部品。google-detail-collect.js が毎朝使う（OD-01 の価値の指標、2026-12-02 オーナー承認）。
 *
 * 定義（決めた理由）: GA4 Data API の cohortSpec で、firstSessionDate の1日ずつを1つのコホートにし（granularity DAILY・endOffset 7）、
 *   cohortNthDay=1 と 7 の cohortActiveUsers ÷ cohortTotalUsers（そのコホートの人数）を D1・D7 とする。週の値は、その週（JST の月曜始まり）の
 *   日のコホートの人数と再訪の人数をそれぞれ足して割る。
 *   - newVsReturning×date は日ごとの合計で、ある日の returning が「どの日の新規だったか」を結べない。初回の日から N 日後の再訪には
 *     cohortSpec が要る（newVsReturning では作れない）
 *   - 週を1つのコホート（7日の dateRange）にしない: cohortNthDay は各人の初回の日でなくコホートの開始日から数えると読める例しか
 *     公式に無く、月曜に来た人と日曜に来た人の「D1」が別の日を指しうる。1日のコホートなら各人の初回の日から数えるのと同じ
 *   - 2026-12-02 に実 API で確かめた: 60コホートを1回の要求で取れる・cohortTotalUsers はコホート内で一定・cohortNthDay=0000 は
 *     active＝total・再訪が0人の日の行は返らない（0として扱う）・コホートの名は順に並ばない
 * 成熟: D1 はコホートの日＋1日、D7 は＋7日が lastDate（データの確定した最後の日）以内の日だけを数える。週の率はその週の成熟した日だけで
 *   分子と分母をそろえ、成熟した日の数（d1_days・d7_days）を添える。7日そろった週だけ complete
 * 日付は GA4 のプロパティの時間帯（Asia/Tokyo）。人は GA4 のユーザー（Cookie に同意した端末。visit_day の端末とは母数が違う）
 * 実数は repo に入れない。検証: scripts/maintenance/verify-cohort-retention.js
 */
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const add = (date, n) => iso(Date.parse(`${date}T00:00:00Z`) + n * DAY);

/** コホートの日（古い順）。最後は lastDate の前日（D1 が成熟した最後の日）、そこから cohortDays 日 */
export function cohortDates(lastDate, cohortDays) {
  if (!Number.isInteger(cohortDays) || cohortDays < 1) throw new Error("cohortDays は正の整数");
  const end = add(lastDate, -1);
  return Array.from({ length: cohortDays }, (_, i) => add(end, i - cohortDays + 1));
}

/** runReport の要求本体（dateRanges は付けない。cohortSpec と併用できない） */
export function cohortRequest(dates) {
  return {
    dimensions: [{ name: "cohort" }, { name: "cohortNthDay" }],
    metrics: [{ name: "cohortActiveUsers" }, { name: "cohortTotalUsers" }],
    cohortSpec: {
      cohorts: dates.map((d) => ({ name: d, dimension: "firstSessionDate", dateRange: { startDate: d, endDate: d } })),
      cohortsRange: { granularity: "DAILY", startOffset: 0, endOffset: 7 },
    },
    limit: 10000,
  };
}

/**
 * flattenGa4Rows の形の行（cohort・cohortNthDay・cohortActiveUsers・cohortTotalUsers）を日ごとに。
 * 返らなかった日・N 日目は0。成熟していない N 日目は null
 */
export function toCohortDays(rows, dates, lastDate) {
  const known = new Set(dates);
  const byDate = new Map(dates.map((d) => [d, { date: d, new_users: 0, d1_users: 0, d7_users: 0 }]));
  for (const r of rows) {
    if (!known.has(r.cohort)) throw new Error(`GA4 cohort: 頼んでいないコホート ${r.cohort}`);
    const day = byDate.get(r.cohort);
    const nth = Number(r.cohortNthDay);
    day.new_users = r.cohortTotalUsers;
    if (nth === 1) day.d1_users = r.cohortActiveUsers;
    if (nth === 7) day.d7_users = r.cohortActiveUsers;
  }
  return dates.map((d) => {
    const day = byDate.get(d);
    return {
      ...day,
      d1_users: add(d, 1) <= lastDate ? day.d1_users : null,
      d7_users: add(d, 7) <= lastDate ? day.d7_users : null,
    };
  });
}

/** JST の月曜始まりの週の頭（YYYY-MM-DD の暦日から） */
export function weekStart(date) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return add(date, -((dow + 6) % 7));
}

const rate = (num, den) => (den === 0 ? null : num / den);

function summarize(days, key) {
  const matured = days.filter((d) => d[`${key}_users`] !== null);
  const den = matured.reduce((n, d) => n + d.new_users, 0);
  const num = matured.reduce((n, d) => n + d[`${key}_users`], 0);
  return { [`${key}_days`]: matured.length, [`${key}_new_users`]: den, [`${key}_users`]: num, [`${key}_rate`]: rate(num, den) };
}

/** 日ごとの行を週に。週の7日がそろい、その指標が7日とも成熟した週だけ complete */
export function weeklyRetention(dayRows) {
  const weeks = new Map();
  for (const d of dayRows) {
    const w = weekStart(d.date);
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w).push(d);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([week, days]) => {
      const d1 = summarize(days, "d1");
      const d7 = summarize(days, "d7");
      return {
        week_start: week,
        days: days.length,
        new_users: days.reduce((n, d) => n + d.new_users, 0),
        ...d1,
        ...d7,
        d1_complete: d1.d1_days === 7,
        d7_complete: d7.d7_days === 7,
      };
    });
}
