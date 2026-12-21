// RaceHistory の純な計算（月ごとのまとめ・月の集計）

// サマリーRPCの days を画面で使う形にそろえる
export function toDateInfos(summary) {
  return (summary.days || []).map((day) => ({
    date: day.date,
    totalRaces: day.totalRaces || 0,
    finishedRaces: day.finishedRaces || 0,
    turnRaces: day.turnRaces || 0,
    turnHitRate: day.turnHitRate,
  }));
}

// 月別にグループ化。キーは並べ替えられる「YYYY-MM」にする（見出しの「2026年10月」を文字列で並べると
// 「10月」が「9月」より後ろに来る）。各月は日付の新しい順
export function groupByMonth(dates) {
  const grouped = {};
  dates.forEach((dateInfo) => {
    const yearMonth = dateInfo.date.slice(0, 7);
    if (!grouped[yearMonth]) {
      grouped[yearMonth] = [];
    }
    grouped[yearMonth].push(dateInfo);
  });

  Object.keys(grouped).forEach((month) => {
    grouped[month].sort((a, b) => b.date.localeCompare(a.date));
  });
  return grouped;
}

// 最新月のキー（無ければ undefined）
export function latestMonthOf(grouped) {
  return Object.keys(grouped).sort().reverse()[0];
}

// 最初の画面に出す結果の日。昨日（JST）に結果のあるレースがあれば昨日、無ければ（取り込み前・全場休み）直近で結果のある日。
// 一覧（サマリー）が空・失敗のときは昨日のまま（そこで取れなければ画面が失敗か「開催なし」を出す）
export function pickResultDate(dateInfos, yesterday) {
  const done = dateInfos
    .filter((d) => d.finishedRaces > 0 && d.date <= yesterday)
    .sort((a, b) => b.date.localeCompare(a.date));
  const hit = done.find((d) => d.date === yesterday) ?? done[0];
  return hit
    ? { date: hit.date, isYesterday: hit.date === yesterday }
    : { date: yesterday, isYesterday: true };
}

// 開催した場（コード順）と、そのレース数。レースの一覧は getPredictions の races
export function venueChipsOf(races) {
  const byVenue = new Map();
  for (const race of races || []) {
    const code = Number(race.venueCode);
    if (!byVenue.has(code)) byVenue.set(code, { venueCode: code, venueName: race.venue });
  }
  return [...byVenue.values()].sort((a, b) => a.venueCode - b.venueCode);
}
